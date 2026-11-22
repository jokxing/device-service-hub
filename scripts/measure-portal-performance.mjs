import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { openLocalApi } from "./lib/local-api.mjs";
import { openLocalBrowser } from "./lib/browser.mjs";

const local = openLocalApi();
await local.waitForApi();
const label = process.argv[2] ?? "baseline";
const probeInteractions = process.argv.includes("--interactions");
const buildId = (
  await fs.readFile("apps/portal/.next/BUILD_ID", "utf8")
).trim();
assert.match(label, /^[a-z0-9-]+$/);
const origin = "http://127.0.0.1:3000";
const { context, page, errors } = await openLocalBrowser(
  "portal-performance-profile",
);
const session = await context.newCDPSession(page);
const samples = [];
const memory = [];
let signedIn = false;

async function logout() {
  if (!signedIn) return;
  const response = await context.request.post(origin + "/api/auth/logout", {
    headers: { Origin: origin },
  });
  assert.equal(response.status(), 204, "Measurement session must be revoked");
  signedIn = false;
}

try {
  await context.clearCookies();
  await session.send("Network.enable");
  await session.send("Network.setCacheDisabled", { cacheDisabled: true });
  await session.send("Performance.enable");
  await page.addInitScript(
    ({ probeInteractions }) => {
      globalThis.__portalContentReadyMs = null;
      globalThis.__portalInteraction = {
        firstAttemptMs: null,
        feedbackMs: null,
        attempts: 0,
      };
      globalThis.__portalLongTasks = [];
      const visible = (element) =>
        element && element.getBoundingClientRect().height > 0;
      const ready = () => {
        const login = location.pathname === "/login";
        const heading = [...document.querySelectorAll("h1")].some(
          (e) =>
            visible(e) &&
            e.textContent.replace(/\.$/, "").trim() ===
              (login ? "设备服务门户" : "我的设备"),
        );
        return (
          heading &&
          (login
            ? visible(
                document.querySelector('input[autocomplete="username"]'),
              ) &&
              visible(
                document.querySelector(
                  'input[autocomplete="current-password"]',
                ),
              ) &&
              [...document.querySelectorAll('button[type="submit"]')].some(
                (e) => visible(e) && !e.disabled,
              )
            : visible(
                document.querySelector('[aria-label="授权设备列表"] article a'),
              ))
        );
      };
      const observer = new MutationObserver(() => {
        if (globalThis.__portalContentReadyMs !== null || !ready()) return;
        globalThis.__portalContentReadyMs = -1;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (ready()) {
              globalThis.__portalContentReadyMs = Math.round(performance.now());
              observer.disconnect();
            } else globalThis.__portalContentReadyMs = null;
          }),
        );
      });
      observer.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
      });
      if (probeInteractions) {
        // Empty login probes must never fall through to native form navigation.
        document.addEventListener(
          "submit",
          (event) => event.preventDefault(),
          true,
        );
        const probe = setInterval(() => {
          const result = globalThis.__portalInteraction;
          const login = location.pathname === "/login";
          const acknowledged = login
            ? document.querySelector(".ant-form-item-explain-error")
            : document.querySelector(
                '[aria-label="打开门户导航"][aria-expanded="true"]',
              ) &&
              visible(
                document.querySelector(
                  '.ant-drawer-body nav[aria-label="门户导航"] a',
                ),
              );
          if (acknowledged) {
            result.feedbackMs = Math.round(performance.now());
            clearInterval(probe);
            return;
          }
          if (globalThis.__portalContentReadyMs <= 0) return;
          const target = document.querySelector(
            login ? 'button[type="submit"]' : '[aria-label="打开门户导航"]',
          );
          if (!target || target.disabled) return;
          result.firstAttemptMs ??= Math.round(performance.now());
          result.attempts++;
          target.click();
        }, 100);
        addEventListener("pagehide", () => clearInterval(probe), {
          once: true,
        });
      }
      new PerformanceObserver((list) => {
        globalThis.__portalLongTasks.push(
          ...list.getEntries().map((e) => e.duration),
        );
      }).observe({ type: "longtask", buffered: true });
    },
    { probeInteractions },
  );

  for (const mode of ["local", "simulated-mobile"]) {
    await logout();
    await context.clearCookies();
    await session.send("Emulation.setCPUThrottlingRate", {
      rate: mode === "local" ? 1 : 4,
    });
    await session.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: mode === "local" ? 0 : 150,
      downloadThroughput: mode === "local" ? -1 : 200000,
      uploadThroughput: mode === "local" ? -1 : 93750,
    });
    for (const route of ["/login", "/devices"]) {
      if (route === "/devices") {
        const response = await context.request.post(
          origin + "/api/auth/login",
          {
            headers: { Origin: origin },
            data: {
              username: "reporter.a",
              password: process.env.SEED_ACCOUNT_PASSWORD,
            },
          },
        );
        assert.equal(
          response.status(),
          200,
          "Local reporter login must succeed",
        );
        signedIn = true;
        const cookie = (await context.cookies(origin)).find(
          (c) => c.name === "dsh_portal_session",
        );
        assert.ok(cookie?.httpOnly && cookie.sameSite === "Strict");
      }
      for (let run = 1; run <= 3; run++) {
        const response = await page.goto(origin + route, {
          waitUntil: "networkidle",
          timeout: 60000,
        });
        assert.equal(response.status(), 200);
        assert.ok(response.headers()["cache-control"]?.includes("no-store"));
        await page.waitForFunction(() => globalThis.__portalContentReadyMs > 0);
        if (probeInteractions)
          await page.waitForFunction(
            () => globalThis.__portalInteraction.feedbackMs > 0,
          );
        const metrics = await page.evaluate((probeInteractions) => {
          const navigation = performance.getEntriesByType("navigation")[0];
          const resources = performance
            .getEntriesByType("resource")
            .filter((e) => /\.(js|css)$/.test(new URL(e.name).pathname))
            .map((e) => ({
              file: new URL(e.name).pathname,
              startMs: Math.round(e.startTime),
              responseEndMs: Math.round(e.responseEnd),
              bytes: e.encodedBodySize,
            }));
          return {
            contentReadyMs: globalThis.__portalContentReadyMs,
            ...(probeInteractions
              ? { interaction: globalThis.__portalInteraction }
              : {}),
            ttfbMs: Math.round(navigation.responseStart),
            documentBytes: navigation.encodedBodySize,
            jsBytes: resources
              .filter((r) => r.file.endsWith(".js"))
              .reduce((n, r) => n + r.bytes, 0),
            cssBytes: resources
              .filter((r) => r.file.endsWith(".css"))
              .reduce((n, r) => n + r.bytes, 0),
            paint: performance
              .getEntriesByType("paint")
              .map((e) => ({ name: e.name, ms: Math.round(e.startTime) })),
            longTaskMs: Math.round(
              globalThis.__portalLongTasks.reduce((a, b) => a + b, 0),
            ),
            resources,
          };
        }, probeInteractions);
        samples.push({ mode, route, run, ...metrics });
        // DOM content can be server-rendered before hydration. Check events separately;
        // this is a functional check after sampling, not a hydration-time measurement.
        if (!probeInteractions && route === "/login" && run === 3) {
          await page.getByRole("button", { name: /^登\s*录$/ }).click();
          await page.locator(".ant-form-item-explain-error").first().waitFor();
        }
        if (probeInteractions && route === "/devices") {
          await page.keyboard.press("Escape");
          await page.waitForFunction(
            () =>
              document
                .querySelector('[aria-label="打开门户导航"]')
                ?.getAttribute("aria-expanded") === "false",
          );
        }
      }
    }
  }
  await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await page.evaluate(() => {
    globalThis.__portalSameDocument = true;
  });
  for (let cycle = 0; cycle <= 10; cycle++) {
    if (cycle) {
      for (const [route, title] of [
        ["/tickets", "我的报修"],
        ["/orders", "我的订单"],
        ["/devices", "我的设备"],
      ]) {
        await page
          .getByRole("navigation", { name: "门户导航", exact: true })
          .locator(`a[href="${route}"]`)
          .click();
        await page.waitForURL(origin + route);
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        await page.waitForLoadState("networkidle");
        assert.equal(
          await page.evaluate(() => globalThis.__portalSameDocument),
          true,
          "Memory cycles must use client navigation rather than document reloads",
        );
      }
    }
    if ([0, 1, 5, 10].includes(cycle)) {
      await session.send("HeapProfiler.collectGarbage");
      const { metrics } = await session.send("Performance.getMetrics");
      memory.push({
        cycle,
        heapBytes: metrics.find((m) => m.name === "JSHeapUsedSize")?.value,
        nodes: metrics.find((m) => m.name === "Nodes")?.value,
        listeners: metrics.find((m) => m.name === "JSEventListeners")?.value,
      });
    }
  }
  await page.screenshot({
    path: `.local/performance/portal-devices-${label}.png`,
  });
  assert.deepEqual(
    errors,
    [],
    "Measurement must not contain browser runtime errors",
  );
  await fs.mkdir(".local/performance", { recursive: true });
  const report = {
    measuredAt: new Date().toISOString(),
    buildId,
    interactionProbe: probeInteractions
      ? "100ms synthetic click polling after content-ready; empty login validation or visible device menu links plus aria-expanded acknowledgement. Event replay/early hydration may be triggered. Feedback includes polling delay, not TTI/INP or universal hydration completion."
      : null,
    environment:
      "Next production start 3000, Windows Edge headless 1440x1100, cache disabled; 3 cold document navigations per page/condition. Simulated mobile = CPU4x latency150ms down200000B/s up93750B/s. Content-ready is visible server-rendered DOM + two animation frames, not hydration or INP. Interaction mode probes during loading; otherwise login validation follows sampling. Authenticated local reporter only; personal pages assert no-store. Memory = 10 client navigation cycles tickets/orders/devices with forced GC, not leak proof. No business records created.",
    samples,
    memory,
    errors,
  };
  await fs.writeFile(
    `.local/performance/portal-${label}.json`,
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        samples: samples.map(({ resources, ...sample }) => sample),
        memory,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  try {
    await logout();
  } finally {
    await context.clearCookies();
    await context.close();
  }
}
