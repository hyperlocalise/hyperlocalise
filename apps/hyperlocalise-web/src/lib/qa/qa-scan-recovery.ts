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
import { and, eq, lt, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type {
  TranslationQaScanProgress,
  TranslationQaSummary,
} from "@/lib/database/schema/translation-qa";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import type { TranslationQaScanQueue } from "@/lib/workflow/types";

import type { QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import {
  FINALIZE_STATEMENT_TIMEOUT_MS,
  resolveSupersededTranslationQaFindings,
} from "./qa-scan-finalize";
import { uncheckedKeysOf } from "./qa-scan-progress";
import { failTranslationQaRun, STALE_RUNNING_SCAN_MS } from "./run-project-qa-scan";

const logger = createLogger("translation-qa-scan-recovery");

/** Times the sweep restarts a stuck scan before it gives up and fails it. */
export const MAX_QA_SCAN_RESUMES = 3;
/** Stuck runs one sweep looks at. */
const STALE_RUNS_PER_SWEEP = 50;
/** Published runs whose older findings one sweep tries to close again. */
const PENDING_RESOLVES_PER_SWEEP = 10;
/** Failed runs whose findings one sweep deletes, and rows deleted per run. */
const PURGED_RUNS_PER_SWEEP = 20;
const PURGED_FINDINGS_PER_RUN = 5_000;
/** A failed run keeps its findings this long, for diagnosis, before the sweep deletes them. */
const FAILED_RUN_FINDINGS_RETENTION_MS = 10 * 60 * 1000;

/**
 * Restarts scans whose workflow stopped making progress, from where they got to. Each restart
 * rotates the run's lease, so a workflow that was only slow, not dead, stops writing at its
 * next commit. After `MAX_QA_SCAN_RESUMES` restarts the run fails as `qa_scan_stale`.
 */
export async function resumeStaleTranslationQaRuns(input: {
  queue: TranslationQaScanQueue;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - STALE_RUNNING_SCAN_MS);
  const stale = await db
    .select({
      runId: schema.translationQaRuns.id,
      organizationId: schema.translationQaRuns.organizationId,
      projectId: schema.translationQaRuns.projectId,
      resumeCount: schema.translationQaRuns.resumeCount,
    })
    .from(schema.translationQaRuns)
    .where(
      and(
        eq(schema.translationQaRuns.status, "running"),
        lt(schema.translationQaRuns.updatedAt, cutoff),
      ),
    )
    .limit(STALE_RUNS_PER_SWEEP);

  let resumed = 0;
  let failed = 0;
  for (const run of stale) {
    if (run.resumeCount >= MAX_QA_SCAN_RESUMES) {
      await failTranslationQaRun({
        runId: run.runId,
        errorCode: "qa_scan_stale",
        errorMessage: "Scan did not finish after being resumed.",
      });
      logger.error(
        { runId: run.runId, projectId: run.projectId, resumeCount: run.resumeCount },
        "translation qa scan failed after resumes",
      );
      failed += 1;
      continue;
    }
    const leaseId = crypto.randomUUID();
    const [claimed] = await db
      .update(schema.translationQaRuns)
      .set({ leaseId, resumeCount: run.resumeCount + 1, updatedAt: now })
      .where(
        and(
          eq(schema.translationQaRuns.id, run.runId),
          eq(schema.translationQaRuns.status, "running"),
          lt(schema.translationQaRuns.updatedAt, cutoff),
        ),
      )
      .returning({ id: schema.translationQaRuns.id });
    if (!claimed) continue;
    try {
      await input.queue.enqueue({
        runId: run.runId,
        organizationId: run.organizationId,
        projectId: run.projectId,
        leaseId,
      });
      resumed += 1;
      logger.warn(
        { runId: run.runId, projectId: run.projectId, resumeCount: run.resumeCount + 1 },
        "translation qa scan resumed",
      );
    } catch (error) {
      // The run looks alive again until the next cutoff, when the sweep tries once more.
      logger.error(
        { runId: run.runId, projectId: run.projectId, err: serializeErrorForLog(error) },
        "translation qa scan could not be resumed",
      );
    }
  }
  return { resumed, failed };
}

/**
 * Closes older findings for published runs whose publish timed out doing it. A later
 * project-wide scan has already closed them, so for those the flag is just cleared.
 */
export async function retryPendingTranslationQaResolves() {
  const pending = await db.execute<{
    id: string;
    organization_id: string;
    project_id: string;
    completed_at: Date;
    check_policy: QaCheckPolicy | null;
    summary: TranslationQaSummary;
    progress: TranslationQaScanProgress | null;
  }>(sql`select id, organization_id, project_id, completed_at, check_policy, summary, progress
    from translation_qa_runs r
    where r.status = 'succeeded' and r.summary->>'resolvePending' = 'true'
    order by r.completed_at
    limit ${PENDING_RESOLVES_PER_SWEEP}`);

  let resolved = 0;
  for (const run of pending.rows) {
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql.raw(`set local statement_timeout = ${FINALIZE_STATEMENT_TIMEOUT_MS}`));
        const superseded = await tx.execute(sql`select 1 from translation_qa_runs newer
          where newer.project_id = ${run.project_id} and newer.status = 'succeeded'
          and newer.summary->'scope' is null and newer.completed_at > ${run.completed_at}
          limit 1`);
        if (superseded.rows.length === 0) {
          await resolveSupersededTranslationQaFindings(tx, {
            runId: run.id,
            organizationId: run.organization_id,
            projectId: run.project_id,
            completedAt: new Date(run.completed_at),
            checkPolicy: run.check_policy,
            summary: run.summary,
            uncheckedKeys: uncheckedKeysOf(run.progress),
          });
        }
        await tx.execute(sql`update translation_qa_runs
          set summary = summary - 'resolvePending' where id = ${run.id}`);
      });
      resolved += 1;
    } catch (error) {
      logger.warn(
        { runId: run.id, projectId: run.project_id, err: serializeErrorForLog(error) },
        "translation qa scan older findings still not closed",
      );
    }
  }
  return { resolved };
}

/**
 * Deletes findings of failed and stopped runs. They are never shown, and leaving them would let
 * a later scan carry or count them.
 */
export async function purgeFailedTranslationQaRunFindings(input?: { now?: Date }) {
  const now = input?.now ?? new Date();
  const cutoff = new Date(now.getTime() - FAILED_RUN_FINDINGS_RETENTION_MS);
  const runs = await db.execute<{ id: string }>(sql`select r.id from translation_qa_runs r
    where r.status = 'failed' and r.completed_at < ${cutoff}
    and exists (select 1 from translation_qa_findings f where f.run_id = r.id)
    order by r.completed_at
    limit ${PURGED_RUNS_PER_SWEEP}`);
  let deleted = 0;
  for (const run of runs.rows) {
    const result = await db.execute(sql`delete from translation_qa_findings
      where id in (select id from translation_qa_findings where run_id = ${run.id}
        limit ${PURGED_FINDINGS_PER_RUN})`);
    deleted += result.rowCount ?? 0;
  }
  return { deleted };
}

/** One recovery sweep. Each part runs even when another fails. */
export async function runTranslationQaRecovery(input: { queue: TranslationQaScanQueue }) {
  const results: Record<string, unknown> = {};
  const parts: Array<[string, () => Promise<unknown>]> = [
    ["stale", () => resumeStaleTranslationQaRuns({ queue: input.queue })],
    ["resolves", () => retryPendingTranslationQaResolves()],
    ["purge", () => purgeFailedTranslationQaRunFindings()],
  ];
  for (const [name, part] of parts) {
    try {
      results[name] = await part();
    } catch (error) {
      logger.error(
        { part: name, err: serializeErrorForLog(error) },
        "translation qa recovery part failed",
      );
      results[name] = { error: true };
    }
  }
  return results;
}
