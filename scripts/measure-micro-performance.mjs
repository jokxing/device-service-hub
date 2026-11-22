import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { createHash } from "node:crypto";
import { openLocalApi } from "./lib/local-api.mjs";
import { openLocalBrowser } from "./lib/browser.mjs";

const local = openLocalApi();
await local.waitForApi();
const origin = "http://127.0.0.1:4174";
const memoryOnly = process.argv.includes("--memory-only");
const outputLabel =
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ??
  (memoryOnly ? "memory-control" : "baseline");
assert.match(outputLabel, /^[a-z0-9-]+$/);
const assertCleanup = process.argv.includes("--assert-cleanup");
const cycleCount = Number(
  process.argv.find((arg) => arg.startsWith("--cycles="))?.split("=")[1] ?? 20,
);
const idleMs = Number(
  process.argv.find((arg) => arg.startsWith("--idle-ms="))?.split("=")[1] ?? 0,
);
assert.ok(
  Number.isInteger(cycleCount) && cycleCount >= 20 && cycleCount <= 200,
);
assert.ok(Number.isInteger(idleMs) && idleMs >= 0 && idleMs <= 60000);
assert.ok(
  !assertCleanup || memoryOnly,
  "Cleanup assertions require the observer-free control",
);
const { context, page, errors } = await openLocalBrowser(
  "micro-performance-profile",
);
const cdp = await context.newCDPSession(page);
const cold = [],
  transitions = [],
  memory = [],
  heapSnapshots = [],
  foreignOrigins = new Set();
let signedIn = false;
page.on("request", (request) => {
  if (new URL(request.url()).origin !== origin)
    foreignOrigins.add(new URL(request.url()).origin);
});
page.setDefaultTimeout(60000);
try {
  await context.clearCookies();
  const response = await context.request.post(origin + "/api/auth/login", {
    headers: { Origin: origin },
    data: { username: "admin", password: process.env.SEED_ACCOUNT_PASSWORD },
  });
  assert.equal(response.status(), 200);
  signedIn = true;
  const cookie = (await context.cookies(origin + "/api")).find(
    (c) => c.name === "dsh_session",
  );
  assert.ok(cookie?.httpOnly && cookie.sameSite === "Strict");
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Performance.enable");
  if (!memoryOnly)
    await page.addInitScript(() => {
      globalThis.__microMeasurement = null;
      globalThis.__microLongTasks = [];
      let cleanup = () => {};
      const rootList = () => [
        document,
        ...[...document.querySelectorAll("*")].flatMap((e) =>
          e.shadowRoot ? [e.shadowRoot] : [],
        ),
      ];
      const visible = (e) => e && e.getBoundingClientRect().height > 0;
      function begin(target, start) {
        cleanup();
        globalThis.__microMeasurement = null;
        globalThis.__microLongTasks = [];
        const observers = [],
          observed = new WeakSet();
        let pending = false;
        const ready = () =>
          rootList().some((root) => {
            if (target === "overview")
              return [...root.querySelectorAll("h1")].some(
                (e) =>
                  visible(e) && e.textContent.includes("设备服务，有序协同"),
              );
            if (target === "react")
              return (
                !!root.querySelector(
                  "[data-device-service-root] tbody tr[data-row-key]",
                ) &&
                [...root.querySelectorAll("h1")].some(
                  (e) => visible(e) && e.textContent.includes("工单分派"),
                )
              );
            return visible(
              root.querySelector(
                '[data-devices-root] [aria-label="授权设备列表"] li a',
              ),
            );
          });
        const scan = () => {
          if (pending) return;
          for (const root of rootList())
            if (!observed.has(root)) {
              observed.add(root);
              const observer = new MutationObserver(scan);
              observer.observe(root, {
                childList: true,
                subtree: true,
                attributes: true,
              });
              observers.push(observer);
            }
          if (!ready()) return;
          pending = true;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (ready()) {
                globalThis.__microMeasurement = {
                  target,
                  contentReadyMs: Math.round(performance.now() - start),
                };
                cleanup();
              } else pending = false;
            }),
          );
        };
        const timer = setInterval(scan, 100);
        cleanup = () => {
          clearInterval(timer);
          observers.forEach((o) => o.disconnect());
          observers.length = 0;
        };
        scan();
      }
      document.addEventListener(
        "click",
        (event) => {
          const link = event
            .composedPath()
            .find(
              (e) =>
                e instanceof HTMLAnchorElement &&
                e.closest('nav[aria-label="协同台导航"]'),
            );
          if (!link) return;
          performance.clearResourceTimings();
          const path = new URL(link.href).pathname;
          begin(
            path.startsWith("/tickets")
              ? "react"
              : path.startsWith("/devices")
                ? "vue"
                : "overview",
            performance.now(),
          );
        },
        true,
      );
      new PerformanceObserver((list) =>
        globalThis.__microLongTasks.push(
          ...list.getEntries().map((e) => e.duration),
        ),
      ).observe({ type: "longtask", buffered: true });
      begin(
        location.pathname.startsWith("/tickets")
          ? "react"
          : location.pathname.startsWith("/devices")
            ? "vue"
            : "overview",
        0,
      );
    });
  async function metrics(target) {
    if (memoryOnly) {
      if (target === "react")
        await page
          .locator("[data-device-service-root] tbody tr[data-row-key]")
          .first()
          .waitFor();
      else if (target === "vue")
        await page
          .locator('[data-devices-root] [aria-label="授权设备列表"] li a')
          .first()
          .waitFor();
      else
        await page
          .getByRole("heading", { name: "设备服务，有序协同", exact: true })
          .waitFor();
      await page.waitForLoadState("networkidle");
      await page
        .locator(
          target === "react"
            ? "[data-devices-root]"
            : "[data-device-service-root]",
        )
        .waitFor({ state: "detached" });
      if (target === "overview")
        await page
          .locator("[data-devices-root]")
          .waitFor({ state: "detached" });
      return { target };
    }
    await page.waitForFunction(
      (target) => globalThis.__microMeasurement?.target === target,
      target,
    );
    await page.waitForLoadState("networkidle");
    const result = await page.evaluate(() => {
      const resources = performance
        .getEntriesByType("resource")
        .filter(
          (r) =>
            /\.(?:js|css)$/.test(new URL(r.name).pathname) ||
            new URL(r.name).pathname.startsWith("/micro-assets/"),
        )
        .map((r) => ({
          path: new URL(r.name).pathname,
          startMs: Math.round(r.startTime),
          responseEndMs: Math.round(r.responseEnd),
          bytes: r.encodedBodySize,
        }));
      return {
        ...globalThis.__microMeasurement,
        jsBytes: resources
          .filter((r) => r.path.endsWith(".js"))
          .reduce((n, r) => n + r.bytes, 0),
        longTaskMs: Math.round(
          globalThis.__microLongTasks.reduce((a, b) => a + b, 0),
        ),
        resources,
      };
    });
    assert.equal(
      await page.locator("[data-device-service-root]").count(),
      target === "react" ? 1 : 0,
    );
    assert.equal(
      await page.locator("[data-devices-root]").count(),
      target === "vue" ? 1 : 0,
    );
    return result;
  }
  const nav = page.getByRole("navigation", { name: "协同台导航", exact: true });
  const names = { react: "工单后台", vue: "设备台账", overview: "工作台总览" };
  async function navigate(target) {
    await nav.getByRole("link", { name: names[target], exact: true }).click();
    return metrics(target);
  }
  if (!memoryOnly)
    for (const mode of ["local", "simulated-mobile"]) {
      await cdp.send("Emulation.setCPUThrottlingRate", {
        rate: mode === "local" ? 1 : 4,
      });
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: mode === "local" ? 0 : 150,
        downloadThroughput: mode === "local" ? -1 : 200000,
        uploadThroughput: mode === "local" ? -1 : 93750,
      });
      for (const [target, path] of [
        ["react", "/tickets/service/admin/tickets"],
        ["vue", "/devices"],
      ]) {
        for (let run = 1; run <= 3; run++) {
          await page.goto(origin + path, {
            waitUntil: "domcontentloaded",
            timeout: 60000,
          });
          cold.push({ mode, run, ...(await metrics(target)) });
          console.log(`Cold ${mode} ${target} ${run}/3 measured.`);
        }
      }
      for (let run = 1; run <= 3; run++) {
        await page.goto(origin, {
          waitUntil: "domcontentloaded",
          timeout: 60000,
        });
        await metrics("overview");
        for (const [step, target] of [
          ["first-react", "react"],
          ["first-vue", "vue"],
          ["return-react", "react"],
          ["return-vue", "vue"],
        ])
          transitions.push({ mode, run, step, ...(await navigate(target)) });
        console.log(`Switch sequence ${mode} ${run}/3 measured.`);
      }
    }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  if (memoryOnly) {
    await page.goto(origin, { waitUntil: "networkidle" });
    await navigate("react");
    await navigate("vue");
  }
  await navigate("overview");
  await page.evaluate(() => {
    globalThis.__microSameDocument = true;
  });
  for (let cycle = 0; cycle <= cycleCount; cycle++) {
    if (cycle) {
      await navigate("react");
      await navigate("vue");
      await navigate("overview");
    }
    assert.equal(
      await page.evaluate(() => globalThis.__microSameDocument),
      true,
    );
    if ([0, 1, 5, 10, 20, 50, cycleCount].includes(cycle)) {
      // Final idle distinguishes short-lived timers from long-lived retention.
      if (cycle === cycleCount && idleMs) {
        console.log(`Waiting ${idleMs}ms at overview before final GC.`);
        await new Promise((resolve) => setTimeout(resolve, idleMs));
      }
      await cdp.send("HeapProfiler.collectGarbage");
      const { metrics: values } = await cdp.send("Performance.getMetrics");
      memory.push({
        cycle,
        heapBytes: values.find((m) => m.name === "JSHeapUsedSize")?.value,
        nodes: values.find((m) => m.name === "Nodes")?.value,
        listeners: values.find((m) => m.name === "JSEventListeners")?.value,
      });
      if (memoryOnly && [0, cycleCount].includes(cycle)) {
        await fs.mkdir(".local/performance", { recursive: true });
        const snapshotPath = `.local/performance/micro-${outputLabel}-${cycle}.heapsnapshot`;
        const stream = createWriteStream(snapshotPath);
        let writeError;
        stream.on("error", (error) => {
          writeError = error;
        });
        const capture = ({ chunk }) => stream.write(chunk);
        cdp.on("HeapProfiler.addHeapSnapshotChunk", capture);
        try {
          await cdp.send("HeapProfiler.takeHeapSnapshot", {
            reportProgress: false,
          });
        } finally {
          cdp.off("HeapProfiler.addHeapSnapshotChunk", capture);
        }
        await new Promise((resolve, reject) =>
          stream.end(() => (writeError ? reject(writeError) : resolve())),
        );
        const snapshot = JSON.parse(await fs.readFile(snapshotPath, "utf8"));
        const fields = snapshot.snapshot.meta.node_fields;
        const width = fields.length,
          nameField = fields.indexOf("name"),
          typeField = fields.indexOf("type"),
          detachedField = fields.indexOf("detachedness");
        const nodeTypes = snapshot.snapshot.meta.node_types[typeField];
        let detachedReactRoots = 0;
        let detachedDivs = 0;
        let parcelRecords = 0;
        let codeSelfBytes = 0;
        let edgeOffset = 0;
        const edgeFields = snapshot.snapshot.meta.edge_fields;
        const edgeWidth = edgeFields.length;
        const edgeTypes = snapshot.snapshot.meta.edge_types[0];
        for (let offset = 0; offset < snapshot.nodes.length; offset += width) {
          if (nodeTypes[snapshot.nodes[offset + typeField]] === "code")
            codeSelfBytes +=
              snapshot.nodes[offset + fields.indexOf("self_size")];
          let hasProps = false;
          let hasUnmount = false;
          for (
            let edge = 0;
            edge < snapshot.nodes[offset + fields.indexOf("edge_count")];
            edge++, edgeOffset += edgeWidth
          ) {
            if (edgeTypes[snapshot.edges[edgeOffset]] !== "property") continue;
            const name = snapshot.strings[snapshot.edges[edgeOffset + 1]];
            if (name === "customProps") hasProps = true;
            if (name === "unmountThisParcel") hasUnmount = true;
          }
          if (hasProps && hasUnmount) parcelRecords++;
          if (
            nodeTypes[snapshot.nodes[offset + typeField]] === "native" &&
            snapshot.nodes[offset + detachedField] === 2
          ) {
            const name = snapshot.strings[snapshot.nodes[offset + nameField]];
            if (name.includes("data-device-service-root")) detachedReactRoots++;
            if (name === "<div>") detachedDivs++;
          }
        }
        heapSnapshots.push({
          cycle,
          detachedReactRoots,
          detachedDivs,
          parcelRecords,
          codeSelfBytes,
        });
      }
      console.log(
        `Both children unmounted, memory cycle ${cycle}/${cycleCount} sampled.`,
      );
    }
  }
  await navigate("react");
  await page.screenshot({ path: ".local/performance/micro-react.png" });
  await navigate("vue");
  await page.screenshot({ path: ".local/performance/micro-vue.png" });
  await navigate("overview");
  assert.deepEqual(errors, []);
  assert.equal(
    foreignOrigins.size,
    0,
    "Unified requests must remain on the same origin",
  );
  if (assertCleanup) {
    assert.ok(
      heapSnapshots[1].detachedReactRoots <=
        heapSnapshots[0].detachedReactRoots,
      "Unmount cycles must not accumulate detached React roots in the heap",
    );
    assert.ok(
      heapSnapshots[1].detachedDivs <= heapSnapshots[0].detachedDivs,
      "Unmount cycles must not accumulate detached parcel divs",
    );
    assert.equal(
      heapSnapshots[1].parcelRecords,
      heapSnapshots[0].parcelRecords,
      "Root parcel records must remain bounded across remounts",
    );
    assert.ok(
      memory.at(-1).listeners <=
        memory.find((sample) => sample.cycle === 1).listeners,
      "Event listeners must not accumulate after warm-up",
    );
  }
  const artifacts = [];
  for (const file of [
    "apps/shell/dist/unified/index.html",
    "apps/web/dist/micro/tickets.umd.js",
    "apps/devices/dist/micro/devices.umd.js",
  ]) {
    const body = await fs.readFile(file);
    artifacts.push({
      file,
      bytes: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
    });
  }
  const report = {
    measuredAt: new Date().toISOString(),
    memoryOnlyControl: memoryOnly,
    cycleCount,
    finalIdleMs: idleMs,
    conditions: memoryOnly
      ? `Observer-free control on local production 4174, Edge headless 1440x1100, CPU1x/unthrottled network, HTTP cache disabled. No injected DOM observers, timers or click listeners. Warm both children, then ${cycleCount} React/Vue/overview cycles in same document, final idle ${idleMs}ms, forced GC at overview with roots detached. Heap snapshots at cycle0/${cycleCount} stored only in ignored .local; may contain private application data. Only local admin session writes, no business writes.`
      : "Unified local production artifacts on 4174, Edge headless 1440x1100; HTTP cache disabled, 3 samples. Simulated mobile CPU4x latency150ms down200000B/s up93750B/s. Local static server no compression/no-store. Content-ready = actual admin table or authorized Vue device link in Shadow DOM plus two animation frames, not a loading placeholder or universal interactivity/INP. Switches start at captured host-nav click, repeat visits may reuse qiankun in-document caches. Memory forced GC at overview after both children unmount; no heap retaining-path proof in this report. Only local admin session writes, no business writes.",
    artifacts,
    cold,
    transitions,
    memory,
    heapSnapshots,
    errors,
  };
  await fs.mkdir(".local/performance", { recursive: true });
  await fs.writeFile(
    `.local/performance/micro-${outputLabel}.json`,
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        cold: cold.map(({ resources, ...r }) => r),
        transitions: transitions.map(({ resources, ...r }) => r),
        memory,
        heapSnapshots,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  try {
    if (signedIn) {
      const response = await context.request.post(origin + "/api/auth/logout", {
        headers: { Origin: origin },
      });
      assert.equal(response.status(), 204);
    }
  } finally {
    await context.clearCookies();
    await context.close();
  }
}
