import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { openLocalBrowser } from "./lib/browser.mjs";
const { context, page, errors } = await openLocalBrowser(
  "web-performance-profile",
);
const session = await context.newCDPSession(page);
await session.send("Network.enable");
await session.send("Network.setCacheDisabled", { cacheDisabled: true });
await session.send("Performance.enable");
await page.addInitScript(() => {
  globalThis.__longTasks = [];
  globalThis.__contentReadyMs = null;
  // Observe inside the document, before navigation/networkidle waits add latency.
  const ready = () => {
    const visible = (element) =>
      element && element.getBoundingClientRect().height > 0;
    const heading = [...document.querySelectorAll("h1")].some(
      (e) =>
        visible(e) &&
        e.textContent.includes(
          location.pathname === "/login" ? "登录设备服务" : "工单工作台",
        ),
    );
    const content =
      location.pathname === "/login"
        ? visible(document.querySelector('input[autocomplete="username"]')) &&
          visible(
            document.querySelector('input[autocomplete="current-password"]'),
          ) &&
          [...document.querySelectorAll('button[type="submit"]')].some(
            (e) => visible(e) && !e.disabled,
          )
        : document.querySelectorAll("tbody tr[data-row-key]").length >= 1 &&
          [...document.querySelectorAll("tbody button, tbody a")].some(visible);
    return heading && content;
  };
  const observer = new MutationObserver(() => {
    if (!ready() || globalThis.__contentReadyMs !== null) return;
    globalThis.__contentReadyMs = -1;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (ready())
          globalThis.__contentReadyMs = Math.round(performance.now());
        else globalThis.__contentReadyMs = null;
      }),
    );
  });
  observer.observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
  });
  new PerformanceObserver((list) =>
    globalThis.__longTasks.push(...list.getEntries().map((e) => e.duration)),
  ).observe({ type: "longtask", buffered: true });
});
const samples = [];
try {
  for (const mode of ["local", "simulated-mobile"]) {
    await session.send("Emulation.setCPUThrottlingRate", {
      rate: mode === "local" ? 1 : 4,
    });
    await session.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: mode === "local" ? 0 : 150,
      downloadThroughput: mode === "local" ? -1 : 200000,
      uploadThroughput: mode === "local" ? -1 : 93750,
    });
    for (const route of ["/login", "/tickets"])
      for (let run = 1; run <= 3; run++) {
        await page.goto("http://127.0.0.1:4193" + route, {
          waitUntil: "networkidle",
          timeout: 60000,
        });
        await page
          .getByRole("heading", {
            name: route === "/login" ? "登录设备服务" : /工单工作台/,
            exact: true,
          })
          .waitFor();
        await page.waitForFunction(() => globalThis.__contentReadyMs > 0);
        const metrics = await page.evaluate(() => ({
          contentReadyMs: globalThis.__contentReadyMs,
          resources: performance
            .getEntriesByType("resource")
            .filter((e) => ["script", "link"].includes(e.initiatorType))
            .map((e) => ({
              file: new URL(e.name).pathname,
              startMs: Math.round(e.startTime),
              responseEndMs: Math.round(e.responseEnd),
              bytes: e.encodedBodySize,
              initiator: e.initiatorType,
            })),
          paint: performance
            .getEntriesByType("paint")
            .map((e) => ({ name: e.name, ms: Math.round(e.startTime) })),
          jsBytes: performance
            .getEntriesByType("resource")
            .filter((e) => e.initiatorType === "script")
            .reduce((n, e) => n + e.encodedBodySize, 0),
          longTasks: globalThis.__longTasks.length,
          longTaskMs: Math.round(
            globalThis.__longTasks.reduce((a, b) => a + b, 0),
          ),
        }));
        samples.push({ mode, route, run, ...metrics });
      }
  }
  await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  const memory = [];
  for (let cycle = 0; cycle <= 10; cycle++) {
    if (cycle)
      for (const route of ["/devices", "/records", "/tickets"]) {
        await page
          .locator('a[href="' + route + '"]')
          .first()
          .click();
        await page.waitForURL("**" + route);
        await page.waitForTimeout(100);
      }
    if ([0, 1, 5, 10].includes(cycle)) {
      await session.send("HeapProfiler.collectGarbage");
      const m = (await session.send("Performance.getMetrics")).metrics;
      memory.push({
        cycle,
        heapBytes: m.find((x) => x.name === "JSHeapUsedSize")?.value,
        nodes: m.find((x) => x.name === "Nodes")?.value,
        listeners: m.find((x) => x.name === "JSEventListeners")?.value,
      });
    }
  }
  const report = {
    measuredAt: new Date().toISOString(),
    environment:
      "Windows Edge headless, production Vite preview 4193, cache disabled, 1440x1100; simulated mobile = CPU 4x, latency150ms, download200000B/s. Content ready = visible login form with enabled submit, or demo heading + populated table with action, followed by two animation frames. Not authenticated API data-ready or full interactivity. Memory uses forced GC, ten demo SPA cycles; not a leak proof.",
    samples,
    memory,
    errors,
  };
  assert.deepEqual(errors, [], "Performance run contains browser errors");
  await fs.mkdir(".local/performance", { recursive: true });
  await fs.writeFile(
    ".local/performance/web-" + (process.argv[2] ?? "current-ready") + ".json",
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
  await context.close();
}
