import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const latest = JSON.parse(
  await fs.readFile(
    ".local/performance/mobile-native-profile/latest.json",
    "utf8",
  ),
);
const report = JSON.parse(await fs.readFile(latest.report, "utf8"));
assert.equal(report.package, "com.deviceservicehub.app.profile");
assert.match(report.pid, /^\d+$/);
const processor = path.resolve(
  ".local/tools/perfetto/trace_processor_shell-v59.1.exe",
);
assert.equal(
  createHash("sha256")
    .update(await fs.readFile(processor))
    .digest("hex"),
  "3acc5aca1c764541033a82ba3bb0a47524b5c3c0aa194eea8d9a7b0cdb346bdc",
  "Use the verified official Perfetto v59.1 prebuilt",
);
let queryIndex = 0;
async function rows(sql) {
  const file = path.join(report.directory, `query-${++queryIndex}.sql`);
  await fs.writeFile(
    file,
    `SELECT json_group_array(json_object(${sql.fields})) AS result FROM (${sql.query});`,
  );
  const result = execFileSync(
    processor,
    [
      "query",
      "--format",
      "csv",
      "--no-agent",
      "--quiet",
      "-f",
      file,
      report.tracePath,
    ],
    {
      encoding: "utf8",
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const line = result.trim().split(/\r?\n/).at(-1);
  assert.ok(line.startsWith('"') && line.endsWith('"'));
  // Perfetto CSV wraps strings; keep JSON escaping within the payload intact.
  return JSON.parse(line.slice(1, -1));
}
const scope = `upid IN (SELECT upid FROM process WHERE pid = ${Number(report.pid)})`;
const quality = await rows({
  fields: "'name',name,'value',value,'severity',severity",
  query:
    "SELECT name,value,severity FROM stats WHERE value != 0 AND (severity IN ('error','data_loss') OR name GLOB '*heapprofd*' OR name GLOB '*heap_profile*')",
});
const counts = (
  await rows({
    fields: "'rows',n,'dumps',dumps,'firstTs',first_ts,'lastTs',last_ts",
    query: `SELECT COUNT(*) n, COUNT(DISTINCT ts) dumps, MIN(ts) first_ts, MAX(ts) last_ts FROM heap_profile_allocation WHERE ${scope}`,
  })
)[0];
const badQuality = quality.filter((stat) =>
  ["error", "data_loss"].includes(stat.severity),
);
assert.deepEqual(
  badQuality,
  [],
  "Do not claim a complete profile when heap data was lost",
);
assert.ok(
  counts.rows > 0 && counts.dumps >= 2,
  "Require real target-process allocations and multiple native heap dumps",
);
const stages = [];
for (const stage of report.stages) {
  const values = (
    await rows({
      fields:
        "'snapshotTs',ts,'sampledRetainedBytes',bytes,'sampledRetainedCount',n",
      query: `SELECT MAX(ts) ts, SUM(size) bytes, SUM(count) n FROM heap_profile_allocation WHERE ${scope} AND ts <= ${stage.bootTimeNs}`,
    })
  )[0];
  assert.ok(
    values.snapshotTs > 0,
    "Stage clocks must align with Android trace timestamps",
  );
  stages.push({ ...stage, ...values });
}
const warm = stages.find((stage) => stage.phase === "warm-start").snapshotTs;
const idle = stages.find((stage) => stage.phase === "idle-60s").snapshotTs;
const end = counts.lastTs;
async function sites(from, to, direction) {
  return rows({
    fields:
      "'callsiteId',callsite_id,'estimatedNetBytes',bytes,'estimatedNetCount',n",
    query: `SELECT callsite_id,SUM(size) bytes,SUM(count) n FROM heap_profile_allocation WHERE ${scope} AND ts > ${from} AND ts <= ${to} GROUP BY callsite_id HAVING bytes ${direction === "growth" ? ">" : "<"} 0 ORDER BY bytes ${direction === "growth" ? "DESC" : "ASC"} LIMIT 15`,
  });
}
const growth = await sites(warm, idle, "growth");
const releases = await sites(idle, end, "release");
const ids = [
  ...new Set(
    [...growth, ...releases]
      .map((site) => site.callsiteId)
      .filter(Number.isInteger),
  ),
];
const frames = ids.length
  ? await rows({
      fields:
        "'callsiteId',origin,'depth',depth,'frameId',frame_id,'name',name,'module',module,'buildId',build_id,'relativePc',pc",
      query: `WITH RECURSIVE chain(origin,id,frame_id,parent_id,depth) AS (
    SELECT id,id,frame_id,parent_id,0 FROM stack_profile_callsite WHERE id IN (${ids.join(",")})
    UNION ALL SELECT chain.origin,c.id,c.frame_id,c.parent_id,chain.depth+1
      FROM chain JOIN stack_profile_callsite c ON c.id=chain.parent_id WHERE chain.depth<80
  ) SELECT chain.origin,chain.depth,chain.frame_id,f.name,m.name module,m.build_id,printf('0x%x',f.rel_pc) pc
    FROM chain JOIN stack_profile_frame f ON f.id=chain.frame_id LEFT JOIN stack_profile_mapping m ON m.id=f.mapping ORDER BY chain.origin,chain.depth`,
    })
  : [];
const attach = (sites) =>
  sites.map((site) => ({
    ...site,
    frames: frames.filter((frame) => frame.callsiteId === site.callsiteId),
  }));
const analysis = {
  measuredAt: report.measuredAt,
  package: report.package,
  apkSha256: report.apkSha256,
  counts,
  quality,
  stages,
  growth: attach(growth),
  releasesAfterPressure: attach(releases),
  limitations:
    "Sampling-weighted malloc/free estimates, not precise live-byte counts or a Hermes object retention graph. Positive interval growth is not by itself a leak. Stage boundaries use the last available native dump before the Android boot-time marker (15s dump granularity). Continuous dump rows are allocation/free deltas; stage totals sum preceding rows. mmap-backed memory may not be explained by malloc samples. Instrumented results are separate from the normal release baseline.",
};
await fs.writeFile(
  path.join(report.directory, "analysis.json"),
  JSON.stringify(analysis, null, 2),
);
console.log(
  JSON.stringify(
    {
      counts,
      quality,
      stages,
      growth: growth.slice(0, 5),
      analysis: path.join(report.directory, "analysis.json"),
    },
    null,
    2,
  ),
);
