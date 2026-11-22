import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { openMobileProfile } from "./lib/mobile-profile.mjs";

const continuation = process.argv.includes("--continue");
const heapCounters = process.argv.includes("--heap-counters");
const cycles = Number(
  process.argv.find((arg) => arg.startsWith("--cycles="))?.split("=")[1] ?? 20,
);
assert.ok(Number.isInteger(cycles) && cycles >= 20 && cycles <= 100);
const previous = continuation
  ? JSON.parse(
      await fs.readFile(
        ".local/performance/mobile-memory-maps/latest.json",
        "utf8",
      ),
    )
  : undefined;
const previousReport = previous
  ? JSON.parse(await fs.readFile(previous.report, "utf8"))
  : undefined;
const { android, ui, pkg, build, baselineHash, installedHash, launchDevices } =
  await openMobileProfile({ requireMaps: true, install: !continuation });
const tag = randomUUID();
const directory = path.join(".local/performance/mobile-memory-maps", tag);
await fs.mkdir(directory, { recursive: true });
console.log("Map sample directory: " + directory);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
if (!continuation) await launchDevices();
else {
  assert.equal(previousReport.apkSha256, build.sha256);
  const activities = android.run([
    "shell",
    "dumpsys",
    "activity",
    "activities",
  ]);
  assert.ok(
    activities
      .split(/\r?\n/)
      .some(
        (line) =>
          /mResumedActivity|topResumedActivity/.test(line) &&
          line.includes(pkg + "/"),
      ),
    "Continuation requires the analysis app to remain in the foreground",
  );
  await ui.waitFor('text="我的设备"');
}
const originalPid = android.run(["shell", "pidof", pkg]).trim();
if (continuation) assert.equal(originalPid, previousReport.pid);
const stages = [];
const component = pkg + "/com.deviceservicehub.diagnostics.MemoryMapReceiver";
async function capture(phase, cycle) {
  assert.equal(android.run(["shell", "pidof", pkg]).trim(), originalPid);
  let jsHeap;
  if (heapCounters) {
    const hierarchy = await ui.waitFor("JSHEAP");
    const match = hierarchy.match(/JSHEAP total=(\d+) used=(\d+)/);
    assert.ok(
      match,
      "Expected numeric Hermes counters in the analysis package",
    );
    jsHeap = {
      totalBytes: Number(match[1]),
      allocatedBytes: Number(match[2]),
      scheduledUpdateIntervalMs: 5000,
    };
  }
  const sample = tag + "-" + phase;
  const result = android.run([
    "shell",
    "am",
    "broadcast",
    "-n",
    component,
    "--es",
    "sample",
    sample,
  ]);
  const data = result.match(/data="(.*)"/m)?.[1];
  assert.ok(data, "The profile receiver must return map metadata");
  const maps = JSON.parse(data);
  assert.equal(maps.schemaVersion, 1);
  assert.equal(
    maps.reader,
    "linear-v1",
    "Install the calibrated map reader build",
  );
  assert.equal(maps.package, pkg);
  assert.equal(String(maps.pid), originalPid);
  assert.equal(maps.sample, sample);
  for (const field of [
    "nativeAllocatedBytesBeforeRead",
    "nativeAllocatedBytesAfterRead",
    "readDurationMs",
  ])
    assert.ok(Number.isFinite(maps[field]) && maps[field] >= 0);
  assert.ok(maps.rows.length > 0);
  for (const row of maps.rows) {
    assert.equal(typeof row.name, "string");
    for (const field of [
      "Size",
      "Rss",
      "Pss",
      "Private_Clean",
      "Private_Dirty",
    ])
      assert.ok(Number.isFinite(row[field]) && row[field] >= 0);
  }
  await fs.writeFile(
    path.join(directory, phase + ".json"),
    JSON.stringify(maps, null, 2),
  );
  const meminfo = android.run(["shell", "dumpsys", "meminfo", pkg]);
  await fs.writeFile(path.join(directory, phase + ".txt"), meminfo);
  const read = (pattern) => Number(meminfo.match(pattern)?.[1]);
  stages.push({
    phase,
    cycle,
    ...(jsHeap ? { jsHeap } : {}),
    bootTimeMs: maps.bootTimeMs,
    readDurationMs: maps.readDurationMs,
    totalPssKiB: read(/TOTAL PSS:\s*(\d+)/),
    privateOtherPssKiB: read(/Private Other:\s*(\d+)/),
    unknownPssKiB: read(/^\s*Unknown\s+(\d+)/m),
    views: read(/Views:\s*(\d+)/),
    nativeAllocatedBytesBeforeRead: maps.nativeAllocatedBytesBeforeRead,
    nativeAllocatedBytesAfterRead: maps.nativeAllocatedBytesAfterRead,
    nativeReaderAllocationDeltaBytes:
      maps.nativeAllocatedBytesAfterRead - maps.nativeAllocatedBytesBeforeRead,
    mapPssKiB: maps.rows.reduce((sum, row) => sum + row.Pss, 0),
  });
  console.log(
    `Self-map metadata: ${phase}, cycle ${cycle}/${cycles}, read ${maps.readDurationMs}ms.`,
  );
  await fs.writeFile(
    path.join(directory, "progress.json"),
    JSON.stringify(stages, null, 2),
  );
}
async function roundTrip() {
  await ui.tap("查看设备详情");
  assert.ok((await ui.waitFor('text="设备详情"')).includes("AC-001"));
  android.run(["shell", "input", "keyevent", "4"]);
  assert.ok((await ui.waitFor('text="我的设备"')).includes("查看设备详情"));
  assert.equal(android.run(["shell", "pidof", pkg]).trim(), originalPid);
}
// Receiver validation does not write to arbitrary paths or expose raw mappings.
const rejected = android.run([
  "shell",
  "am",
  "broadcast",
  "-n",
  component,
  "--es",
  "sample",
  "../invalid",
]);
assert.equal(rejected.includes("schemaVersion"), false);
if (!continuation) {
  await roundTrip();
  await pause(30000);
}
for (let read = 1; read <= 5; read++) {
  await capture("reader-control-" + read, 0);
  await pause(1000);
}
await pause(5000);
await capture("warm-start", 0);
for (let cycle = 1; cycle <= cycles; cycle++) {
  await roundTrip();
  if (cycle % 5 === 0) await capture("cycle-" + cycle, cycle);
}
await pause(30000);
await capture("idle-30s", cycles);
await pause(30000);
await capture("idle-60s", cycles);
android.run(["shell", "am", "send-trim-memory", pkg, "RUNNING_CRITICAL"]);
await pause(30000);
await capture("pressure-30s", cycles);
assert.equal(installedHash("com.deviceservicehub.app"), baselineHash);
const report = {
  measuredAt: new Date().toISOString(),
  package: pkg,
  pid: originalPid,
  apkSha256: build.sha256,
  baselineApkSha256: baselineHash,
  directory,
  stages,
  cycles,
  heapCounters,
  continuedFrom: previous?.report ?? null,
  conditions: `Profile-only DUMP-protected receiver streams /proc/self/smaps and exports grouped metadata without addresses or memory contents; file paths use basenames. No heapprofd session started. ${continuation ? "Continues the prior series in the same foreground process after its explicit pressure phase; no reinstall or restart." : "One warm round before the baseline."} Five no-navigation reader controls precede the baseline. ${cycles} measured read-only round trips, natural idle 60s, then explicit pressure diagnostic. Reader is linear-v1, with before/after native allocation counters. Receiver allocations and non-atomic smaps/meminfo reads affect observations; not a normal release performance comparison or JS object-retention proof.`,
};
await fs.writeFile(
  path.join(directory, "report.json"),
  JSON.stringify(report, null, 2),
);
await fs.writeFile(
  ".local/performance/mobile-memory-maps/latest.json",
  JSON.stringify({ report: path.join(directory, "report.json") }, null, 2),
);
android.capture("mobile-memory-maps.png", true);
console.log(
  JSON.stringify(
    { report: path.join(directory, "report.json"), stages },
    null,
    2,
  ),
);
