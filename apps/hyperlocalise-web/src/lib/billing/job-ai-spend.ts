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
import { and, eq, sql } from "drizzle-orm";

import { usageFeatureIds } from "@/lib/billing/autumn-ids";
import { db, schema } from "@/lib/database/client";

export type JobAiSpend = {
  /** The AI credit the job was charged so far. */
  usedUsd: number;
  /** What it was estimated to use when it was made, if anything was said then. */
  estimatedUsd: number | null;
  /** False while a charge is not priced yet, so more is coming. */
  settled: boolean;
};

/**
 * What a job used of the workspace's AI credit. Null without such a job, or when nothing was
 * charged, as for one on the workspace's own key.
 */
export async function readJobAiSpend(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
}): Promise<JobAiSpend | null> {
  const { jobs, usageEvents, usageOutbox } = schema;
  const [job] = await db
    .select({ estimated: jobs.estimatedAiCostUsd })
    .from(jobs)
    .where(
      and(
        eq(jobs.organizationId, input.organizationId),
        eq(jobs.projectId, input.projectId),
        eq(jobs.id, input.jobId),
      ),
    )
    .limit(1);
  if (!job) return null;

  const [[models], [engines]] = await Promise.all([
    db
      .select({
        used: sql<string>`coalesce(sum(${usageEvents.amountUsd}) filter (
          where ${usageEvents.status} = 'tracking_succeeded'), 0)::text`,
        charges: sql<number>`count(*)::int`,
        pending: sql<number>`(count(*) filter (
          where ${usageEvents.status} <> 'tracking_succeeded'
            or ${usageEvents.amountUsd} is null))::int`,
      })
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.organizationId, input.organizationId),
          eq(usageEvents.jobId, input.jobId),
          eq(usageEvents.featureId, usageFeatureIds.aiTokens),
          eq(usageEvents.credentialSource, "gateway"),
          sql`${usageEvents.status} not in ('rejected', 'tracking_failed')`,
          // The billing service charges these, and the query below adds them up.
          sql`not exists (select 1 from ${usageOutbox} where ${usageOutbox.operationKey}
            in (${usageEvents.operationKey}, ${usageEvents.operationKey} || ':call:0'))`,
        ),
      ),
    // Lara always, and models with the new billing on, are charged by the billing service, which
    // prices each record later.
    db
      .select({
        used: sql<string>`coalesce(sum(${usageOutbox.amountUsd}), 0)::text`,
        charges: sql<number>`count(*)::int`,
        pending: sql<number>`(count(*) filter (where ${usageOutbox.amountUsd} is null))::int`,
      })
      .from(usageOutbox)
      .where(
        and(
          eq(usageOutbox.organizationId, input.organizationId),
          sql`starts_with(${usageOutbox.operationKey}, ${`job:${input.jobId}:`})`,
          sql`${usageOutbox.payload} ->> 'credentialSource' is distinct from 'CREDENTIAL_SOURCE_BYOK'`,
        ),
      ),
  ]);
  if (!models || !engines || models.charges + engines.charges === 0) return null;
  return {
    usedUsd: Number(models.used) + Number(engines.used),
    estimatedUsd: job.estimated === null ? null : Number(job.estimated),
    settled: models.pending + engines.pending === 0,
  };
}
