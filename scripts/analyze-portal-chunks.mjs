import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

const label = process.argv[2] ?? "interaction";
assert.match(label, /^[a-z0-9-]+$/);
const measurement = JSON.parse(
  await fs.readFile(`.local/performance/portal-${label}.json`, "utf8"),
);
assert.equal(
  measurement.buildId,
  (await fs.readFile("apps/portal/.next/BUILD_ID", "utf8")).trim(),
  "Chunk attribution must use the measured production build",
);
const pages = [];
for (const [route, manifestPath] of [
  ["/login", "login/page_client-reference-manifest.js"],
  ["/devices", "(service)/devices/page_client-reference-manifest.js"],
]) {
  // Only read the project's own generated manifest; never fetch or evaluate URLs.
  const sandbox = {};
  vm.runInNewContext(
    await fs.readFile(`apps/portal/.next/server/app/${manifestPath}`, "utf8"),
    sandbox,
    { timeout: 1000 },
  );
  const manifests = Object.values(sandbox.__RSC_MANIFEST);
  assert.equal(manifests.length, 1);
  const modules = Object.entries(manifests[0].clientModules);
  const sample = measurement.samples.find(
    (s) => s.route === route && s.mode === "simulated-mobile" && s.run === 2,
  );
  assert.ok(sample);
  const chunks = [];
  for (const resource of sample.resources.filter((r) =>
    r.file.endsWith(".js"),
  )) {
    const file = "apps/portal/.next/" + resource.file.replace(/^\/_next\//, "");
    const source = await fs.readFile(file);
    const portalEntries = modules
      .filter(
        ([name, entry]) =>
          name.includes("apps/portal/src/") &&
          entry.chunks.includes(resource.file),
      )
      .map(([name]) => name.slice(name.indexOf("apps/portal/src/")));
    const frameworkReferenceCount = modules.filter(
      ([name, entry]) =>
        name.includes("node_modules/next/") &&
        entry.chunks.includes(resource.file),
    ).length;
    chunks.push({
      file: resource.file,
      encodedBytes: resource.bytes,
      buildBytes: source.length,
      portalEntries,
      frameworkReferenceCount,
    });
  }
  chunks.sort((a, b) => b.encodedBytes - a.encodedBytes);
  pages.push({
    route,
    totalEncodedJsBytes: chunks.reduce((n, r) => n + r.encodedBytes, 0),
    chunks,
  });
}
const report = {
  measuredAt: new Date().toISOString(),
  limits:
    "Client-reference manifests show chunk associations, not exclusive ownership or transitive per-package byte attribution. Count each downloaded chunk once. Unassociated chunks may include bootstrap/runtime/shared dependencies; do not automatically call them unused. Build bytes are uncompressed; encodedBytes are observed transfer-body bytes. Analyze against the same build as the measurement.",
  pages,
};
await fs.writeFile(
  `.local/performance/portal-chunks-${label}.json`,
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
