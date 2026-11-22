import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";

const config = JSON.parse(
  await fs.readFile(".local/android-build/memory-profile-symbols.json", "utf8"),
);
const latest = JSON.parse(
  await fs.readFile(
    ".local/performance/mobile-native-profile/latest.json",
    "utf8",
  ),
);
const report = JSON.parse(await fs.readFile(latest.report, "utf8"));
const analysis = JSON.parse(
  await fs.readFile(path.join(report.directory, "analysis.json"), "utf8"),
);
const frames = [...analysis.growth, ...analysis.releasesAfterPressure].flatMap(
  (site) => site.frames,
);
const verifiedLibraries = [];
for (const [module, file] of Object.entries(config.libraries)) {
  const selected = frames.filter(
    (frame) => frame.module?.split(/[!/\\]/).at(-1) === module,
  );
  if (!selected.length) continue;
  const notes = execFileSync(config.readelf, ["-n", file], {
    encoding: "utf8",
    windowsHide: true,
  });
  const buildId = notes.match(/Build ID:\s*([a-f0-9]+)/i)?.[1].toLowerCase();
  assert.ok(buildId, "The symbol library must expose an ELF Build ID");
  assert.ok(
    selected.every((frame) => frame.buildId?.toLowerCase() === buildId),
    "Do not symbolize addresses using a different library build",
  );
  const addresses = [...new Set(selected.map((frame) => frame.relativePc))];
  assert.ok(addresses.every((address) => /^0x[0-9a-f]+$/i.test(address)));
  const output = execFileSync(
    config.symbolizer,
    ["--obj=" + file, "--demangle", "--no-inlines"],
    {
      input: addresses.join("\n") + "\n",
      encoding: "utf8",
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  const blocks = output.trim().split(/\r?\n\r?\n/);
  assert.equal(
    blocks.length,
    addresses.length,
    "Symbolizer must return one result per address",
  );
  const names = new Map(
    addresses.map((address, index) => [
      address,
      blocks[index].split(/\r?\n/)[0],
    ]),
  );
  let resolved = 0;
  for (const frame of selected) {
    const name = names.get(frame.relativePc);
    if (name && name !== "??") {
      frame.resolvedName = name;
      resolved++;
    }
  }
  verifiedLibraries.push({
    module,
    buildId,
    uniqueAddresses: addresses.length,
    resolvedFrameOccurrences: resolved,
  });
}
const result = { ...analysis, verifiedLibraries };
await fs.writeFile(
  path.join(report.directory, "symbolized.json"),
  JSON.stringify(result, null, 2),
);
console.log(
  JSON.stringify(
    {
      verifiedLibraries,
      growth: result.growth.slice(0, 8).map((site) => ({
        bytes: site.estimatedNetBytes,
        frames: site.frames
          .filter((frame) => frame.resolvedName || frame.name)
          .slice(0, 8)
          .map((frame) => ({
            module: frame.module?.split(/[!/\\]/).at(-1),
            name: frame.resolvedName ?? frame.name,
          })),
      })),
      output: path.join(report.directory, "symbolized.json"),
    },
    null,
    2,
  ),
);
