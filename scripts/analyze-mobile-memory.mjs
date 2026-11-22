import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

// Analyze saved samples without another device interaction or application GC.
const directory =
  process.argv[2] ?? ".local/performance/mobile-android-plateau";
const report = JSON.parse(
  await fs.readFile(path.join(directory, "baseline.json"), "utf8"),
);
assert.ok(report.memory.length > 0);
assert.equal(
  new Set(report.memory.map((sample) => sample.pid)).size,
  1,
  "Compare observations from one uninterrupted process",
);

function row(raw, label) {
  const match = raw.match(new RegExp(`^\\s*${label}\\s+([\\d ]+)$`, "m"));
  assert.ok(match, `Missing Android memory row: ${label}`);
  return match[1].trim().split(/\s+/).map(Number);
}

const samples = [];
for (const sample of report.memory) {
  const suffix = sample.phase === "navigation" ? "" : "-" + sample.phase;
  const raw = await fs.readFile(
    path.join(directory, `memory-${sample.cycle}${suffix}.txt`),
    "utf8",
  );
  const native = row(raw, "Native Heap");
  const unknown = row(raw, "Unknown");
  assert.equal(native.length, 8);
  samples.push({
    ...sample,
    nativeHeapSizeKiB: native[5],
    nativeHeapAllocatedKiB: native[6],
    nativeHeapFreeKiB: native[7],
    unknownPssKiB: unknown[0],
    unknownPrivateDirtyKiB: unknown[1],
  });
}
const settled = samples.filter((sample) =>
  ["control-idle-60s", "batch-idle-60s", "after-idle-120s"].includes(
    sample.phase,
  ),
);
assert.ok(settled.length >= 2);
const fields = [
  "totalPssKiB",
  "javaHeapPssKiB",
  "nativeHeapPssKiB",
  "privateOtherPssKiB",
  "unknownPssKiB",
  "nativeHeapAllocatedKiB",
  "views",
  "localBinders",
];
const stages = settled.map((sample, index) => ({
  ...sample,
  deltaFromPreviousSettled: index
    ? Object.fromEntries(
        fields.map((field) => [
          field,
          sample[field] - settled[index - 1][field],
        ]),
      )
    : null,
}));
const summary = {
  measuredAt: report.measuredAt,
  mode: report.mode,
  apkSha256: report.environment.apkSha256,
  stages,
  limitations:
    "Android PSS and malloc accounting do not expose Hermes retained objects. Unknown/Private Other is not a JS heap or a leak attribution. Settled samples follow timed idle, not forced GC. No absolute memory budget or leak-free assertion is inferred from a single run.",
};
await fs.writeFile(
  path.join(directory, "analysis.json"),
  JSON.stringify(summary, null, 2),
);
console.log(JSON.stringify(summary, null, 2));
