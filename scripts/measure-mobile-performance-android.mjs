import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { openLocalAndroid } from "./lib/android-local.mjs";
import { openAndroidUi } from "./lib/android-ui.mjs";
import { openLocalApi } from "./lib/local-api.mjs";

const local = openLocalApi(),
  android = openLocalAndroid();
const ui = openAndroidUi(android),
  pkg = "com.deviceservicehub.app";
const plateau = process.argv.includes("--plateau");
const memoryOnly = plateau || process.argv.includes("--memory-only");
const output = plateau
  ? ".local/performance/mobile-android-plateau"
  : memoryOnly
    ? ".local/performance/mobile-android-memory"
    : ".local/performance/mobile-android";
const started = performance.now();
const build = JSON.parse(
  await fs.readFile(".local/artifacts/android/build-info-local.json", "utf8"),
);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await local.waitForApi();
android.connect();
await fs.mkdir(output, { recursive: true });
assert.equal(build.metroRequired, false);
assert.equal(build.apiUrl, "http://127.0.0.1:3001/api");
assert.equal(
  createHash("sha256")
    .update(await fs.readFile(build.apk))
    .digest("hex"),
  build.sha256,
);
const installed = android
  .run(["shell", "pm", "path", pkg])
  .trim()
  .split(/\r?\n/)[0]
  ?.replace(/^package:/, "");
assert.ok(installed?.endsWith("base.apk"));
assert.equal(
  android.run(["shell", "sha256sum", installed]).split(/\s/)[0],
  build.sha256,
  "Install the current local APK with open:mobile:apk:local before measuring",
);
assert.equal(
  /DEBUGGABLE/.test(android.run(["shell", "dumpsys", "package", pkg])),
  false,
  "Measure the standalone release APK, not a debug build",
);
android.run(["reverse", "tcp:3001", "tcp:3001"]);

function open(route) {
  return android.run([
    "shell",
    "am",
    "start",
    "-W",
    "-a",
    "android.intent.action.VIEW",
    "-d",
    "deviceservicehub:///" + route,
    "-p",
    pkg,
  ]);
}
function pid() {
  return android.run(["shell", "pidof", pkg]).trim();
}
async function observeContent(start, text) {
  let lastMissingProbeStartMs = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    const probeStart = Math.round(performance.now() - start);
    const xml = android.hierarchy();
    assert.equal(
      /text="(?:Console Error|Render Error|Uncaught Error)"/.test(xml),
      false,
    );
    if (xml.includes(text))
      return {
        contentObservedUpperBoundMs: Math.round(performance.now() - start),
        lastMissingProbeStartMs,
      };
    lastMissingProbeStartMs = probeStart;
    await pause(250);
  }
  throw new Error(
    "Native content did not appear within the observation window",
  );
}
async function memorySample(cycle, phase = "navigation") {
  const raw = android.run(["shell", "dumpsys", "meminfo", pkg]);
  await fs.writeFile(
    `${output}/memory-${cycle}${phase === "navigation" ? "" : "-" + phase}.txt`,
    raw,
  );
  const read = (pattern) => {
    const match = raw.match(pattern);
    return match ? Number(match[1]) : null;
  };
  const value = {
    cycle,
    phase,
    elapsedMs: Math.round(performance.now() - started),
    pid: pid(),
    totalPssKiB: read(/TOTAL PSS:\s*(\d+)/),
    totalRssKiB: read(/TOTAL RSS:\s*(\d+)/),
    javaHeapPssKiB: read(/Java Heap:\s*(\d+)/),
    nativeHeapPssKiB: read(/Native Heap:\s*(\d+)/),
    codePssKiB: read(/Code:\s*(\d+)/),
    privateOtherPssKiB: read(/Private Other:\s*(\d+)/),
    views: read(/Views:\s*(\d+)/),
    activities: read(/Activities:\s*(\d+)/),
    viewRoots: read(/ViewRootImpl:\s*(\d+)/),
    localBinders: read(/Local Binders:\s*(\d+)/),
  };
  assert.ok(
    value.totalPssKiB > 0,
    "Android must expose process memory for this package",
  );
  return value;
}

const report = {
  measuredAt: new Date().toISOString(),
  mode: plateau
    ? "three-batch-memory-and-idle"
    : memoryOnly
      ? "memory-and-idle"
      : "baseline",
  environment: {
    android: android
      .run(["shell", "getprop", "ro.build.version.release"])
      .trim(),
    model: android.run(["shell", "getprop", "ro.product.model"]).trim(),
    abi: android.run(["shell", "getprop", "ro.product.cpu.abi"]).trim(),
    display: android.run(["shell", "wm", "size"]).trim(),
    apkSha256: build.sha256,
    apkBytes: (await fs.stat(build.apk)).size,
    architectures: build.architectures,
    builtAt: build.builtAt,
    limitations:
      "Local standalone release APK on emulator, no Metro. am TotalTime is activity launch, not RN content-ready. UIAutomator observation upper bounds include ADB/dump overhead. Process memory is PSS/RSS, not Hermes JS heap; no forced GC or leak proof. gfxinfo counts Android window frames, not JS FPS, INP or real-device performance.",
  },
  launch: [],
  scroll: null,
  memory: [],
};

try {
  if (memoryOnly) {
    android.run(["shell", "am", "force-stop", pkg]);
    await pause(500);
  }
  open("devices");
  await pause(1000);
  let xml = android.hierarchy();
  if (xml.includes("登录设备服务")) {
    await ui.login("reporter.a", process.env.SEED_ACCOUNT_PASSWORD, "AC-001");
    xml = android.hierarchy();
  }
  assert.ok(
    xml.includes("张明") && xml.includes("AC-001"),
    "Use the local reporter.a account before measuring; other user sessions are not replaced",
  );

  if (!memoryOnly) {
    for (let run = 1; run <= 3; run++) {
      android.run(["shell", "am", "force-stop", pkg]);
      await pause(500);
      const start = performance.now();
      const activity = open("devices");
      const observation = await observeContent(start, "AC-001");
      report.launch.push({
        run,
        activityTotalMs:
          Number(activity.match(/TotalTime:\s*(\d+)/)?.[1]) || null,
        activityWaitMs:
          Number(activity.match(/WaitTime:\s*(\d+)/)?.[1]) || null,
        ...observation,
      });
      console.log(`Standalone cold process launch ${run}/3 observed.`);
    }

    open("orders");
    await ui.waitFor("本人订单");
    await ui.reveal("查看订单详情");
    const beforeScroll = android.hierarchy();
    let changedAfterSixSwipes = false;
    const size = android.run(["shell", "wm", "size"]).match(/(\d+)x(\d+)/);
    assert.ok(size);
    const width = Number(size[1]),
      height = Number(size[2]);
    android.run(["shell", "dumpsys", "gfxinfo", pkg, "reset"]);
    const scrollStart = performance.now();
    for (let swipe = 0; swipe < 12; swipe++) {
      const down = swipe >= 6;
      android.run([
        "shell",
        "input",
        "swipe",
        String(Math.round(width / 2)),
        String(Math.round(height * (down ? 0.3 : 0.8))),
        String(Math.round(width / 2)),
        String(Math.round(height * (down ? 0.8 : 0.3))),
        "350",
      ]);
      await pause(150);
      if (swipe === 5)
        changedAfterSixSwipes = android.hierarchy() !== beforeScroll;
    }
    const scrollDurationMs = Math.round(performance.now() - scrollStart);
    const frames = android.run([
      "shell",
      "dumpsys",
      "gfxinfo",
      pkg,
      "framestats",
    ]);
    await fs.writeFile(`${output}/scroll-frames.txt`, frames);
    const totalFrames = Number(
      frames.match(/Total frames rendered:\s*(\d+)/)?.[1],
    );
    report.scroll = {
      swipes: 12,
      changedAfterSixSwipes,
      durationMs: scrollDurationMs,
      totalFrames:
        Number.isFinite(totalFrames) && totalFrames > 0 ? totalFrames : null,
      jankyFrames:
        totalFrames > 0
          ? Number(frames.match(/Janky frames:\s*(\d+)/)?.[1])
          : null,
      p50Ms: frames.match(/50th percentile:\s*(\d+)ms/)?.[1] ?? null,
      p90Ms: frames.match(/90th percentile:\s*(\d+)ms/)?.[1] ?? null,
      supported: totalFrames > 0,
    };
    android.capture("mobile-performance-orders.png", true);
  }

  open("devices");
  await ui.waitFor("AC-001");
  const originalPid = pid();
  async function idleSample(cycle, phase, seconds) {
    for (let remaining = seconds; remaining > 0; remaining -= 30)
      await pause(Math.min(remaining, 30) * 1000);
    assert.equal(
      pid(),
      originalPid,
      "Idle observations must preserve the app process",
    );
    report.memory.push(await memorySample(cycle, phase));
    await fs.writeFile(
      `${output}/progress.json`,
      JSON.stringify(report, null, 2),
    );
    console.log(`Idle memory observation: ${phase}.`);
  }
  if (memoryOnly) {
    report.memory.push(await memorySample(0, "control-start"));
    await idleSample(0, "control-idle-30s", 30);
    await idleSample(0, "control-idle-60s", 30);
  }
  const cycles = plateau ? 60 : memoryOnly ? 30 : 10;
  for (let cycle = 0; cycle <= cycles; cycle++) {
    if (cycle) {
      await ui.tap("查看设备详情");
      const detail = await ui.waitFor('text="设备详情"');
      assert.ok(detail.includes("AC-001"));
      android.run(["shell", "input", "keyevent", "4"]);
      const list = await ui.waitFor('text="我的设备"');
      assert.ok(list.includes("查看设备详情"));
      assert.equal(
        pid(),
        originalPid,
        "Memory navigation must stay in the same app process",
      );
    }
    if ([0, 1, 5, 10, 20, 30, 40, 50, 60].includes(cycle)) {
      await pause(1000);
      report.memory.push(await memorySample(cycle));
      await fs.writeFile(
        `${output}/progress.json`,
        JSON.stringify(report, null, 2),
      );
      console.log(`Native memory cycle ${cycle}/${cycles} sampled.`);
    }
    if (plateau && cycle > 0 && cycle % 20 === 0) {
      await idleSample(cycle, "batch-idle-30s", 30);
      await idleSample(cycle, "batch-idle-60s", 30);
    }
  }
  if (memoryOnly) {
    await idleSample(cycles, "after-idle-30s", 30);
    await idleSample(cycles, "after-idle-60s", 30);
    await idleSample(cycles, "after-idle-120s", 60);
    assert.match(originalPid, /^\d+$/);
    const gcEvents = android
      .run(["logcat", "-d", "--pid=" + originalPid, "-v", "brief"])
      .split(/\r?\n/)
      .filter((line) => / GC freed \d+/.test(line))
      .map((line) => line.slice(line.indexOf("GC freed")));
    await fs.writeFile(
      `${output}/gc-events.json`,
      JSON.stringify({ count: gcEvents.length, events: gcEvents }, null, 2),
    );
    // ART collection events do not expose Hermes retained objects or prove leak freedom.
  }
  android.capture(
    memoryOnly ? "mobile-memory-devices.png" : "mobile-performance-devices.png",
    true,
  );
  await fs.writeFile(
    `${output}/baseline.json`,
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  android.run(["reverse", "tcp:3001", "tcp:3001"]);
}
