import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const latest = JSON.parse(
  await fs.readFile(
    ".local/performance/mobile-memory-maps/latest.json",
    "utf8",
  ),
);
const report = JSON.parse(await fs.readFile(latest.report, "utf8"));
const snapshots = new Map();
for (const stage of report.stages) {
  const data = JSON.parse(
    await fs.readFile(
      path.join(report.directory, stage.phase + ".json"),
      "utf8",
    ),
  );
  assert.equal(data.schemaVersion, 1);
  assert.equal(String(data.pid), report.pid);
  assert.equal(data.package, "com.deviceservicehub.app.profile");
  snapshots.set(stage.phase, new Map(data.rows.map((row) => [row.name, row])));
}
const warm = snapshots.get("warm-start");
const idle = snapshots.get("idle-60s");
const pressure = snapshots.get("pressure-30s");
assert.ok(warm && idle && pressure);
const names = new Set([...warm.keys(), ...idle.keys(), ...pressure.keys()]);
const groups = [...names]
  .map((name) => ({
    name,
    warmPssKiB: warm.get(name)?.Pss ?? 0,
    idlePssKiB: idle.get(name)?.Pss ?? 0,
    pressurePssKiB: pressure.get(name)?.Pss ?? 0,
    idleSizeKiB: idle.get(name)?.Size ?? 0,
    idleMappings: idle.get(name)?.mappings ?? 0,
    deltaPssKiB: (idle.get(name)?.Pss ?? 0) - (warm.get(name)?.Pss ?? 0),
    pressureDeltaPssKiB:
      (pressure.get(name)?.Pss ?? 0) - (idle.get(name)?.Pss ?? 0),
  }))
  .sort((left, right) => right.deltaPssKiB - left.deltaPssKiB);
const analysis = {
  measuredAt: report.measuredAt,
  package: report.package,
  apkSha256: report.apkSha256,
  stages: report.stages,
  readerControls: report.stages.filter((stage) =>
    stage.phase.startsWith("reader-control-"),
  ),
  groups,
  limitations:
    "Self-smaps mapping labels are kernel/runtime names, not JS object classes. Virtual Size, RSS and PSS are different quantities. smaps and dumpsys reads are not atomic; PSS includes shared-page accounting that can vary with other processes. Receiver allocations affect Java/native memory. Correlated group growth is not an object retention path or proof of a leak. No raw addresses or memory contents are collected.",
};
await fs.writeFile(
  path.join(report.directory, "analysis.json"),
  JSON.stringify(analysis, null, 2),
);
console.log(
  JSON.stringify(
    {
      stages: report.stages,
      largestGrowth: groups.slice(0, 16),
      output: path.join(report.directory, "analysis.json"),
    },
    null,
    2,
  ),
);
