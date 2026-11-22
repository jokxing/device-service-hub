import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { openMobileProfile } from "./lib/mobile-profile.mjs";

const { android, ui, pkg, build, baselineHash, installedHash, launchDevices } =
  await openMobileProfile();
const tag = "dsh-native-" + randomUUID();
const directory = path.join(".local/performance/mobile-native-profile", tag);
await fs.mkdir(directory, { recursive: true });
const configPath = path.join(directory, "config.pbtxt");
const remoteConfig = "/data/local/tmp/" + tag + ".pbtxt";
const remoteTrace = "/data/misc/perfetto-traces/" + tag + ".pftrace";
const config = `buffers { size_kb: 32768 fill_policy: RING_BUFFER }
data_sources { config { name: "android.heapprofd" heapprofd_config {
  sampling_interval_bytes: 16384
  process_cmdline: "${pkg}"
  shmem_size_bytes: 33554432
  block_client: true
  continuous_dump_config { dump_phase_ms: 0 dump_interval_ms: 15000 }
} } }
duration_ms: 600000
flush_timeout_ms: 10000
`;
await fs.writeFile(configPath, config);
android.run(["push", configPath, remoteConfig]);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stages = [];
let tracePid;
let originalPid;
let stopped = false;
let tracePulled = false;
const pid = () => android.run(["shell", "pidof", pkg]).trim();
async function sample(phase, cycle) {
  assert.equal(pid(), originalPid);
  const bootSeconds = Number(
    android.run(["shell", "cat", "/proc/uptime"]).split(/\s/)[0],
  );
  await fs.writeFile(
    path.join(directory, phase + ".txt"),
    android.run(["shell", "dumpsys", "meminfo", pkg]),
  );
  stages.push({ phase, cycle, bootTimeNs: Math.round(bootSeconds * 1e9) });
  console.log(`Native allocation profile: ${phase}, cycle ${cycle}/20.`);
}
async function roundTrip() {
  await ui.tap("查看设备详情");
  assert.ok((await ui.waitFor('text="设备详情"')).includes("AC-001"));
  android.run(["shell", "input", "keyevent", "4"]);
  assert.ok((await ui.waitFor('text="我的设备"')).includes("查看设备详情"));
  assert.equal(pid(), originalPid);
}
try {
  await launchDevices();
  originalPid = pid();
  await roundTrip();
  // Avoid cold-start allocation bursts. A separate priming round activates
  // heapprofd before the measured warm baseline; neither is a measured cycle.
  tracePid = android
    .run([
      "shell",
      "perfetto",
      "--txt",
      "-c",
      remoteConfig,
      "-o",
      remoteTrace,
      "--background-wait",
    ])
    .trim();
  assert.match(tracePid, /^\d+$/, "Perfetto must return this session's PID");
  await roundTrip();
  await pause(15000);
  await sample("warm-start", 0);
  for (let cycle = 1; cycle <= 20; cycle++) {
    await roundTrip();
    if (cycle % 5 === 0) await sample("cycle-" + cycle, cycle);
  }
  await pause(30000);
  await sample("idle-30s", 20);
  await pause(30000);
  await sample("idle-60s", 20);
  // Separate diagnostic phase; never include pressure-induced collection in
  // normal lifecycle or release-baseline memory claims.
  android.run(["shell", "am", "send-trim-memory", pkg, "RUNNING_CRITICAL"]);
  await pause(30000);
  await sample("pressure-30s", 20);
  android.run(["shell", "kill", "-TERM", tracePid]);
  stopped = true;
  await pause(2000);
  const tracePath = path.join(directory, "native.pftrace");
  android.run(["pull", remoteTrace, tracePath]);
  assert.ok(
    (await fs.stat(tracePath)).size > 4096,
    "A non-empty trace is required; allocation rows need independent analysis",
  );
  tracePulled = true;
  assert.equal(
    installedHash("com.deviceservicehub.app"),
    baselineHash,
    "The baseline APK must remain unchanged",
  );
  const report = {
    measuredAt: new Date().toISOString(),
    package: pkg,
    apkSha256: build.sha256,
    baselineApkSha256: baselineHash,
    tracePath,
    directory,
    stages,
    pid: originalPid,
    conditions:
      "Isolated profileable release APK, no Metro, local API. One pre-attach warm round and one post-attach priming round, then warm baseline and twenty measured read-only device round trips. Runtime heapprofd malloc sampling every 16384 bytes, 32MiB shared buffer, block_client enabled, dumps every 15s; idle 60s then separate explicit memory-pressure phase. Instrumented timings/PSS are not release performance gains. malloc samples do not account for every mmap or expose a Hermes object retention graph.",
  };
  await fs.writeFile(
    path.join(directory, "report.json"),
    JSON.stringify(report, null, 2),
  );
  await fs.writeFile(
    ".local/performance/mobile-native-profile/latest.json",
    JSON.stringify({ report: path.join(directory, "report.json") }, null, 2),
  );
  android.capture("mobile-native-profile.png", true);
  console.log(
    JSON.stringify({
      report: path.join(directory, "report.json"),
      traceBytes: (await fs.stat(tracePath)).size,
    }),
  );
} finally {
  if (tracePid && /^\d+$/.test(tracePid) && !stopped) {
    try {
      android.run(["shell", "kill", "-TERM", tracePid]);
    } catch {
      /* This bounded session may already have ended; do not stop other traces. */
    }
  }
  android.run(["shell", "rm", "-f", remoteConfig]);
  if (tracePulled) android.run(["shell", "rm", "-f", remoteTrace]);
}
