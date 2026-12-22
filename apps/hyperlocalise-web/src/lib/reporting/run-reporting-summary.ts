/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/**
 * Rebuilds Reports' daily summary, or times refreshing it, for local use and speed checks:
 *
 *   vp run reporting:summary rebuild [--organization <id>]
 *   vp run reporting:summary time --organization <id>
 *
 * `rebuild` counts every string again for the chosen workspace, or for every workspace with
 * records. `time` counts 1, 100 and 2,000 strings of the busiest project again, three times each,
 * and prints the medians; what it changes for that is undone.
 */
import { sql } from "drizzle-orm";

import { db } from "@/lib/database/client";

import { reportingStart } from "./reporting-start";
import {
  ensureSummaryBuilt,
  markSummaryStrings,
  refreshPendingSummary,
  refreshStrings,
} from "./summary";

function option(name: string) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function seconds<T>(run: () => Promise<T>): Promise<[T, number]> {
  const started = performance.now();
  const result = await run();
  return [result, Math.round(performance.now() - started) / 1000];
}

async function rebuild(organizationId: string | undefined) {
  const scope = organizationId ? sql`where organization_id = ${organizationId}` : sql``;
  // Workspaces with records from before the start was kept per workspace have no row yet.
  const workspaces = await db.execute<{ organizationId: string }>(
    sql`select distinct organization_id as "organizationId" from reporting_analyses ${scope}`,
  );
  for (const workspace of workspaces.rows) await reportingStart(workspace.organizationId);
  await db.execute(sql`update reporting_workspaces set summary_version = null ${scope}`);
  const organizationIds = organizationId ? [organizationId] : undefined;
  const [queued, queueSeconds] = await seconds(() => ensureSummaryBuilt({ organizationIds }));
  const [refreshed, refreshSeconds] = await seconds(() =>
    refreshPendingSummary({ organizationIds }),
  );
  console.log(
    JSON.stringify({ workspaces: queued, queueSeconds, ...refreshed, refreshSeconds }, null, 2),
  );
}

async function time(organizationId: string) {
  const [busiest] = (
    await db.execute<{ projectId: string; analyses: number }>(sql`
      select project_id as "projectId", count(*)::integer as analyses from reporting_analyses
      where organization_id = ${organizationId} and project_id is not null
      group by project_id order by count(*) desc limit 1
    `)
  ).rows;
  if (!busiest) throw new Error("the workspace has no records");
  // Work waiting from before is not part of what is timed.
  await refreshPendingSummary({ organizationIds: [organizationId] });
  const refreshSeconds: Record<string, number | undefined> = {};
  for (const strings of [1, 100, 2_000]) {
    const segments = (
      await db.execute<{ segmentId: string }>(sql`
        select segment_id as "segmentId" from reporting_analyses
        where organization_id = ${organizationId} and project_id = ${busiest.projectId}
        group by segment_id order by md5(segment_id) limit ${strings}
      `)
    ).rows.map((row) => row.segmentId);
    const runs: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      const undone = new Error("undo the timed changes");
      await db
        .transaction(async (tx) => {
          // A change to every string, so the refresh has something to write.
          await tx.execute(sql`
            update reporting_analyses set billable = not billable
            where organization_id = ${organizationId} and project_id = ${busiest.projectId}
              and segment_id = any(${sql.param(segments)}::text[])
          `);
          await markSummaryStrings(tx, organizationId, busiest.projectId, segments);
          const [, taken] = await seconds(() =>
            refreshStrings({ organizationId, projectId: busiest.projectId }, tx),
          );
          runs.push(taken);
          throw undone;
        })
        .catch((error: unknown) => {
          if (error !== undone) throw error;
        });
    }
    refreshSeconds[`${segments.length} strings`] = runs.sort((left, right) => left - right)[1];
  }
  console.log(JSON.stringify({ busiest, refreshSeconds }, null, 2));
}

async function main() {
  const command = process.argv[2];
  const organizationId = option("--organization");
  if (command === "rebuild") await rebuild(organizationId);
  else if (command === "time" && organizationId) await time(organizationId);
  else {
    console.error("usage: rebuild [--organization <id>] | time --organization <id>");
    process.exitCode = 1;
  }
  await db.$client.end();
}

await main();
