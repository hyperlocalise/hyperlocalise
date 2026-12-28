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
import { randomUUID } from "node:crypto";

import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, not, or, sql } from "drizzle-orm";

import {
  BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE,
  CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE,
  GITLAB_CONTENT_SYNC_UPLOAD_SURFACE,
} from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { versionFileAwaitsSourceReviewSql } from "@/lib/projects/source-review/held-source-uploads";
import type { VisualWorkflowExecutionQueue } from "@/lib/workflow/types";

import type { VisualWorkflowSourceUploadTriggerConfig } from "../schema/types";
import {
  dispatchVisualWorkflowRun,
  listAllActiveVisualWorkflows,
  type VisualWorkflowDispatchResult,
} from "../visual-workflow-dispatcher";
import { buildVisualWorkflowSourceBatchIdempotencyKey } from "./idempotency";
import {
  buildSourceBatchTriggerPayload,
  loadSourceBatchVersions,
  readSourceUploadProjectFields,
  sourceUploadTriggerStartsPerBatch,
  type SourceUploadTriggerPayload,
} from "./source-upload-payload";
import { getVisualWorkflowTriggerNode } from "./trigger-matching";

const logger = createLogger("visual-workflow-source-batch");

const versions = schema.repositorySourceFileVersions;

/**
 * The upload surfaces of repository syncs. A sync says itself when it is done, so the sweep only
 * takes its batches once it has clearly died.
 */
const SYNC_UPLOAD_SURFACES = [
  "content_sync",
  GITLAB_CONTENT_SYNC_UPLOAD_SURFACE,
  BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE,
  CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE,
];

/** An upload with a caller's id is taken as over when nothing new came for this long. */
export const UPLOAD_BATCH_QUIET_MS = 60_000;
/** A sync that stored nothing for this long is taken as dead, and its files are sent on. */
export const SYNC_BATCH_ABANDONED_MS = 15 * 60_000;
/** A version still unread this long after its upload no longer holds its batch back. */
const STALLED_INGEST_MS = 60 * 60_000;
/**
 * The sweep leaves older versions alone. It keeps every tick's read small, and keeps the files
 * stored before batches existed from ever starting a run.
 */
const SWEEP_LOOKBACK_MS = 24 * 60 * 60_000;
const SWEEP_BATCH_LIMIT = 50;
const FAILED_FILES_LIMIT = 200;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The versions of one batch: those stored under the `workflow_run_id`, or, for a version stored
 * without one, that version alone (its id is the batch id).
 */
function batchVersionsCondition(input: {
  organizationId: string;
  projectId: string;
  batchId: string;
}) {
  return and(
    eq(versions.organizationId, input.organizationId),
    eq(versions.projectId, input.projectId),
    UUID_PATTERN.test(input.batchId)
      ? or(
          eq(versions.workflowRunId, input.batchId),
          and(isNull(versions.workflowRunId), eq(versions.id, input.batchId)),
        )
      : eq(versions.workflowRunId, input.batchId),
  );
}

type BatchWorkflowTrigger = {
  workflow: Awaited<ReturnType<typeof listAllActiveVisualWorkflows>>[number];
  trigger: VisualWorkflowSourceUploadTriggerConfig;
};

async function listBatchWorkflows(input: {
  organizationId: string;
  projectId: string;
}): Promise<BatchWorkflowTrigger[]> {
  const matching: BatchWorkflowTrigger[] = [];
  for (const workflow of await listAllActiveVisualWorkflows(input.organizationId)) {
    const trigger = getVisualWorkflowTriggerNode(workflow.definition)?.config;
    if (
      trigger?.kind === "trigger.source_upload" &&
      sourceUploadTriggerStartsPerBatch(trigger) &&
      (!trigger.projectId || trigger.projectId === input.projectId)
    ) {
      matching.push({ workflow, trigger });
    }
  }
  return matching;
}

/**
 * How long a claim holds its versions. A claim whose runs did not all start (or whose caller died)
 * is taken again once this has passed, with the same key per workflow, so this is also the backoff
 * between tries of a batch that keeps failing.
 */
export const SOURCE_BATCH_CLAIM_LEASE_MS = 5 * 60_000;

/** The time before which a claim's lease has run out, as the database clock sees it. */
const claimLeaseCutoff = () =>
  sql`now() - make_interval(secs => ${SOURCE_BATCH_CLAIM_LEASE_MS / 1000})`;

/**
 * Takes the versions of a batch that have been read and that no run was started for yet, in a
 * short transaction. A claim whose lease ran out is taken again whole (the oldest such claim
 * first), so a retry starts its runs under the same keys. Otherwise the versions no claim holds
 * get a new claim. Versions under a live claim are left to it. Returns the claim id, or null when
 * there is nothing to take.
 */
async function claimSourceBatchVersions(input: {
  organizationId: string;
  projectId: string;
  batchId: string;
  onlyVersionIds?: string[];
  releasesHold?: boolean;
}): Promise<string | null> {
  return db.transaction(async (tx) => {
    // Callers that claim the same batch at once take turns. With row locks alone, each one
    // skipped the rows another had locked so far, so one sync was split across several runs.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${[
        "source-batch-claim",
        input.organizationId,
        input.projectId,
        input.batchId,
      ].join(":")}, 0))`,
    );
    const candidates = await tx
      .select({
        id: versions.id,
        claimId: versions.automationBatchClaimId,
        claimedAt: versions.automationBatchClaimedAt,
        leaseExpired: sql<boolean>`coalesce(${versions.automationBatchClaimedAt} < ${claimLeaseCutoff()}, false)`,
      })
      .from(versions)
      .where(
        and(
          batchVersionsCondition(input),
          input.onlyVersionIds ? inArray(versions.id, input.onlyVersionIds) : undefined,
          input.releasesHold ? undefined : isNull(versions.sourceReviewHold),
          // Also before the ingest puts it on hold, which it does after marking it read.
          not(versionFileAwaitsSourceReviewSql()),
          isNull(versions.automationBatchDispatchedAt),
          inArray(versions.ingestState, ["ingested", "skipped"]),
        ),
      )
      .for("update", { skipLocked: true });

    const expired = candidates
      .filter((row) => row.claimId && row.leaseExpired)
      .sort((left, right) => (left.claimedAt?.getTime() ?? 0) - (right.claimedAt?.getTime() ?? 0));
    const expiredClaimId = expired[0]?.claimId;
    if (expiredClaimId) {
      // Every version of the claim, not only the ones locked here: the claim is retried whole.
      const retaken = await tx
        .update(versions)
        .set({ automationBatchClaimedAt: sql`now()` })
        .where(
          and(
            eq(versions.organizationId, input.organizationId),
            eq(versions.automationBatchClaimId, expiredClaimId),
            isNull(versions.automationBatchDispatchedAt),
            lt(versions.automationBatchClaimedAt, claimLeaseCutoff()),
          ),
        )
        .returning({ id: versions.id });
      return retaken.length > 0 ? expiredClaimId : null;
    }

    const unclaimed = candidates.filter((row) => !row.claimId).map((row) => row.id);
    if (unclaimed.length === 0) {
      return null;
    }
    const claimId = randomUUID();
    await tx
      .update(versions)
      .set({ automationBatchClaimId: claimId, automationBatchClaimedAt: sql`now()` })
      .where(inArray(versions.id, unclaimed));
    return claimId;
  });
}

/**
 * Starts one run per workflow for the files of a batch that have been read and that no run was
 * started for yet. The files are claimed first, in a short transaction, and the runs are started
 * after it, holding no row lock: callers running at the same time (the sync that finished, the
 * sweep) each get their own claim and no file starts two runs. Files that arrive under the same
 * id later go into a new claim and start another run, holding only those.
 *
 * Each run is keyed on the workflow, the batch and the claim. When some runs could not start, or
 * the caller died, the claim stays unmarked until its lease runs out; the next caller then takes
 * the same claim again, and the runs that did start are not started twice.
 *
 * A version whose read failed is not claimed: it is named in `failedFiles`, and starts a run
 * of its own once a retry reads it.
 */
export async function dispatchVisualWorkflowsForSourceBatch(input: {
  organizationId: string;
  projectId: string;
  /** The versions' `workflow_run_id`, or the id of a version stored without one. */
  batchId: string;
  /**
   * Only these versions of the batch: a late retry of one file, or files whose source text was
   * approved later, not the files stored with them.
   */
  onlyVersionIds?: string[];
  /** Takes versions on hold for source review; only the sweep that ends the hold does. */
  releasesHold?: boolean;
  queue?: VisualWorkflowExecutionQueue;
  now?: Date;
}): Promise<VisualWorkflowDispatchResult[]> {
  // The claim is committed before any run starts, and its versions are marked only once every
  // run has started: a process that dies in between leaves the claim to run out, and the next
  // caller takes it again under the same keys.
  const claimId = await claimSourceBatchVersions(input);
  if (!claimId) {
    return [];
  }
  const claimed = await db
    .select({
      id: versions.id,
      ingestState: versions.ingestState,
      workflowRunId: versions.workflowRunId,
    })
    .from(versions)
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.automationBatchClaimId, claimId),
      ),
    );
  const markDispatched = () =>
    db
      .update(versions)
      .set({ automationBatchDispatchedAt: input.now ?? new Date() })
      .where(
        and(
          eq(versions.organizationId, input.organizationId),
          eq(versions.automationBatchClaimId, claimId),
          isNull(versions.automationBatchDispatchedAt),
        ),
      );

  // A skipped version was replaced by a newer one of its file before it was read; it is marked
  // so it stops counting as waiting, and the newer one stands for the file.
  const readIds = claimed.filter((row) => row.ingestState === "ingested").map((row) => row.id);
  if (readIds.length === 0) {
    await markDispatched();
    return [];
  }

  const workflows = await listBatchWorkflows(input);
  if (workflows.length === 0) {
    await markDispatched();
    return [];
  }
  // A run for some files of a batch is about those alone: the batch's failures were named in the
  // batch's own run.
  const failed = input.onlyVersionIds
    ? []
    : await db
        .select({ id: versions.id })
        .from(versions)
        .where(and(batchVersionsCondition(input), eq(versions.ingestState, "failed")))
        .limit(FAILED_FILES_LIMIT);
  const batchVersions = await loadSourceBatchVersions({
    organizationId: input.organizationId,
    versionIds: [...readIds, ...failed.map((row) => row.id)],
    batchRunId: claimed[0]?.workflowRunId ?? null,
  });
  const project = await readSourceUploadProjectFields(input);

  const results: VisualWorkflowDispatchResult[] = [];
  let failedWorkflows = 0;
  for (const { workflow, trigger } of workflows) {
    const payload = buildSourceBatchTriggerPayload({
      projectId: input.projectId,
      batchId: input.batchId,
      claimId,
      versions: batchVersions,
      project,
      trigger,
    });
    if (payload.count === 0) {
      continue;
    }
    try {
      results.push(
        await dispatchVisualWorkflowRun({
          workflow,
          triggerSource: "source_upload",
          idempotencyKey: buildVisualWorkflowSourceBatchIdempotencyKey({
            visualWorkflowId: workflow.id,
            batchId: input.batchId,
            claimId,
          }),
          inputSnapshot: payload,
          queue: input.queue,
        }),
      );
    } catch {
      failedWorkflows += 1;
      logger.error(
        {
          visualWorkflowId: workflow.id,
          projectId: input.projectId,
          claimId,
          error: "workflow_dispatch_failed",
        },
        "visual workflow source batch dispatch failed",
      );
    }
  }
  if (failedWorkflows > 0) {
    // Leaves the claim unmarked: once its lease runs out the claim is taken again, and the
    // workflows whose run did start are not started twice (same key).
    throw new SourceBatchDispatchIncompleteError(failedWorkflows);
  }
  await markDispatched();
  return results;
}

/**
 * Some workflows of a batch could not be started; the claim stays waiting for the sweep, which
 * retakes it once its lease runs out (`sweepSourceUploadBatches`).
 */
export class SourceBatchDispatchIncompleteError extends Error {
  constructor(readonly failedWorkflows: number) {
    super("source_batch_dispatch_incomplete");
  }
}

/**
 * Called when one version has been read. A version stored without a `workflow_run_id` is a batch
 * of itself and starts its runs now. One stored with an id waits for the rest of its batch: its
 * sync starts the runs when it has finished, and the sweep does for every other upload.
 *
 * A version read long after it was stored is a retry of a file whose first read failed. Its batch
 * is over, so it starts a run of its own, under the batch's id.
 */
export async function dispatchSourceBatchForIngestedVersion(input: {
  organizationId: string;
  projectId: string;
  sourceFileVersionId: string;
  queue?: VisualWorkflowExecutionQueue;
  now?: Date;
}): Promise<VisualWorkflowDispatchResult[]> {
  const [version] = await db
    .select({ workflowRunId: versions.workflowRunId, createdAt: versions.createdAt })
    .from(versions)
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.id, input.sourceFileVersionId),
      ),
    )
    .limit(1);
  if (!version) {
    return [];
  }
  if (!version.workflowRunId) {
    return dispatchVisualWorkflowsForSourceBatch({
      organizationId: input.organizationId,
      projectId: input.projectId,
      batchId: input.sourceFileVersionId,
      queue: input.queue,
    });
  }
  const now = input.now ?? new Date();
  if (now.getTime() - version.createdAt.getTime() < SWEEP_LOOKBACK_MS) {
    return [];
  }
  return dispatchVisualWorkflowsForSourceBatch({
    organizationId: input.organizationId,
    projectId: input.projectId,
    batchId: version.workflowRunId,
    onlyVersionIds: [input.sourceFileVersionId],
    queue: input.queue,
    now,
  });
}

const SYNC_INGEST_POLL_MS = 1_000;

/**
 * For a repository sync to call once it has stored its files: waits until every version the run
 * stored has been read (or the wait runs out), then starts the workflows that run once per sync.
 * Never throws: whatever this does not start, the sweep starts later.
 */
export async function dispatchSourceBatchWhenSyncStored(input: {
  organizationId: string;
  projectId: string;
  /** The sync's run id, which it stored on every version. */
  runId: string;
  /** How long to wait for the reads; 0 when the sync has already waited itself. */
  waitTimeoutMs: number;
  queue?: VisualWorkflowExecutionQueue;
}): Promise<void> {
  try {
    const deadline = Date.now() + input.waitTimeoutMs;
    while (Date.now() < deadline) {
      const [unread] = await db
        .select({ id: versions.id })
        .from(versions)
        .where(
          and(
            eq(versions.organizationId, input.organizationId),
            eq(versions.projectId, input.projectId),
            eq(versions.workflowRunId, input.runId),
            inArray(versions.ingestState, ["pending", "ingesting"]),
          ),
        )
        .limit(1);
      if (!unread) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, SYNC_INGEST_POLL_MS));
    }
    await dispatchVisualWorkflowsForSourceBatch({
      organizationId: input.organizationId,
      projectId: input.projectId,
      batchId: input.runId,
      queue: input.queue,
    });
  } catch (error) {
    logger.error(
      { projectId: input.projectId, err: error },
      "source batch dispatch after a sync failed; the sweep will retry",
    );
  }
}

/**
 * Marks a version as told to batch workflows without starting any, for an upload that is meant
 * for one automation only.
 */
export async function markSourceVersionBatchDispatched(input: {
  organizationId: string;
  sourceFileVersionId: string;
}): Promise<void> {
  await db
    .update(versions)
    .set({ automationBatchDispatchedAt: new Date() })
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.id, input.sourceFileVersionId),
        isNull(versions.automationBatchDispatchedAt),
      ),
    );
}

export type SourceUploadBatchSweepResult = { batches: number; runs: number; failed: number };

/**
 * Starts the runs of batches nothing else will: uploads that carry a caller's id (there is no
 * signal that such an upload is over, so it is taken as over once it has been quiet for a
 * minute), and syncs that died before they could start theirs. A batch waits while any of its
 * versions is still being read. It also retakes the claims of single uploads and late retries
 * whose runs did not all start, once their lease has run out.
 */
export async function sweepSourceUploadBatches(input?: {
  now?: Date;
  /** For tests, which share a database: only this organization's batches. */
  organizationId?: string;
  limit?: number;
  queue?: VisualWorkflowExecutionQueue;
}): Promise<SourceUploadBatchSweepResult> {
  const now = input?.now ?? new Date();
  const quietBefore = new Date(now.getTime() - UPLOAD_BATCH_QUIET_MS);
  const abandonedBefore = new Date(now.getTime() - SYNC_BATCH_ABANDONED_MS);
  const stalledBefore = new Date(now.getTime() - STALLED_INGEST_MS);
  const surfaces = sql.join(
    SYNC_UPLOAD_SURFACES.map((surface) => sql`${surface}`),
    sql`, `,
  );

  const lookbackAfter = new Date(now.getTime() - SWEEP_LOOKBACK_MS);
  // A claim in its lease is being dispatched, or is backing off after a failure: its batch is
  // not waiting until the lease runs out, so a batch that keeps failing does not hold the others
  // back.
  const leaseExpiredBefore = new Date(now.getTime() - SOURCE_BATCH_CLAIM_LEASE_MS);
  // One on hold for source review waits for its own sweep (`held-source-uploads.ts`).
  const waiting = sql`(${versions.automationBatchDispatchedAt} is null
    and ${versions.sourceReviewHold} is null
    and ${versions.ingestState} in ('ingested', 'skipped')
    and (${versions.automationBatchClaimId} is null
      or ${versions.automationBatchClaimedAt} < ${leaseExpiredBefore}::timestamptz))`;
  const scope = and(
    isNotNull(versions.workflowRunId),
    gt(versions.createdAt, lookbackAfter),
    input?.organizationId ? eq(versions.organizationId, input.organizationId) : undefined,
  );
  // Only batches with a waiting version are read whole; the partial index on undispatched batch
  // versions serves this, so a tick does not read every batch of the last day.
  const waitingBatchIds = db
    .selectDistinct({ id: versions.workflowRunId })
    .from(versions)
    .where(and(scope, isNull(versions.automationBatchDispatchedAt), waiting));

  const batches = await db
    .select({
      organizationId: versions.organizationId,
      projectId: versions.projectId,
      batchId: sql<string>`${versions.workflowRunId}`,
    })
    .from(versions)
    .where(and(scope, inArray(versions.workflowRunId, waitingBatchIds)))
    .groupBy(versions.organizationId, versions.projectId, versions.workflowRunId)
    .having(
      sql`bool_or(${waiting})
        and not bool_or(${versions.ingestState} in ('pending', 'ingesting') and ${versions.createdAt} > ${stalledBefore})
        and max(${versions.createdAt}) < (
          case when bool_or(${versions.uploadSurface} in (${surfaces}))
            then ${abandonedBefore}::timestamptz
            else ${quietBefore}::timestamptz
          end)`,
    )
    .orderBy(sql`max(${versions.createdAt})`)
    .limit(input?.limit ?? SWEEP_BATCH_LIMIT);

  const result: SourceUploadBatchSweepResult = { batches: 0, runs: 0, failed: 0 };
  const dispatchOne = async (batch: {
    organizationId: string;
    projectId: string;
    batchId: string;
    onlyVersionIds?: string[];
  }) => {
    try {
      const runs = await dispatchVisualWorkflowsForSourceBatch({
        ...batch,
        queue: input?.queue,
        now,
      });
      result.batches += 1;
      result.runs += runs.length;
    } catch (error) {
      result.failed += 1;
      logger.error(
        { projectId: batch.projectId, err: error },
        "source upload batch sweep could not start a batch",
      );
    }
  };
  for (const batch of batches) {
    await dispatchOne(batch);
  }

  // Claims the batches above never read: a version stored on its own (its batch is itself, with
  // no `workflow_run_id`), and a late retry of one file of a batch older than the lookback. Such
  // a claim is taken by the ingest step; if some of its runs did not start, nothing else comes
  // back to it once its lease runs out. Each is retried alone, under its claim's keys.
  const stranded = await db
    .select({
      organizationId: versions.organizationId,
      projectId: versions.projectId,
      versionId: sql<string>`(array_agg(${versions.id} order by ${versions.createdAt}))[1]`,
      workflowRunId: sql<
        string | null
      >`(array_agg(${versions.workflowRunId} order by ${versions.createdAt}))[1]`,
    })
    .from(versions)
    .where(
      and(
        isNull(versions.automationBatchDispatchedAt),
        isNull(versions.sourceReviewHold),
        isNotNull(versions.automationBatchClaimId),
        lt(versions.automationBatchClaimedAt, leaseExpiredBefore),
        inArray(versions.ingestState, ["ingested", "skipped"]),
        or(isNull(versions.workflowRunId), lte(versions.createdAt, lookbackAfter)),
        input?.organizationId ? eq(versions.organizationId, input.organizationId) : undefined,
      ),
    )
    .groupBy(versions.organizationId, versions.projectId, versions.automationBatchClaimId)
    .orderBy(sql`min(${versions.automationBatchClaimedAt})`)
    .limit(input?.limit ?? SWEEP_BATCH_LIMIT);
  for (const claim of stranded) {
    await dispatchOne({
      organizationId: claim.organizationId,
      projectId: claim.projectId,
      batchId: claim.workflowRunId ?? claim.versionId,
      onlyVersionIds: [claim.versionId],
    });
  }
  return result;
}

export type SourceUploadBatchSummary = {
  id: string;
  source: string | null;
  commit: string | null;
  branch: string;
  createdAt: string;
  fileCount: number;
};

const RECENT_BATCH_LIMIT = 20;
// Batches older than this are not offered, so the list does not read every version ever stored.
const RECENT_BATCH_LOOKBACK_MS = 90 * 24 * 60 * 60_000;

/** The project's most recent syncs and uploads, newest first. */
export async function listRecentSourceUploadBatches(input: {
  organizationId: string;
  projectId: string;
}): Promise<SourceUploadBatchSummary[]> {
  const batchId = sql<string>`coalesce(${versions.workflowRunId}, ${versions.id}::text)`;
  const newest = sql<Date>`max(${versions.createdAt})`;
  const rows = await db
    .select({
      id: batchId,
      source: sql<
        string | null
      >`(array_agg(${versions.uploadSurface} order by ${versions.createdAt} desc))[1]`,
      commit: sql<
        string | null
      >`(array_agg(${versions.commitSha} order by ${versions.createdAt} desc) filter (where ${versions.commitSha} is not null))[1]`,
      branch: sql<string>`min(${schema.repositorySourceFiles.branchName})`,
      createdAt: newest.mapWith(versions.createdAt),
      fileCount: sql<number>`count(distinct ${versions.repositorySourceFileId})::int`,
    })
    .from(versions)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, versions.repositorySourceFileId),
    )
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.projectId, input.projectId),
        gt(versions.createdAt, new Date(Date.now() - RECENT_BATCH_LOOKBACK_MS)),
      ),
    )
    .groupBy(batchId)
    .orderBy(desc(newest))
    .limit(RECENT_BATCH_LIMIT);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

/**
 * What a run for this batch would be started with, for trying a workflow against a past sync.
 * Every file of the batch that was read is included, whether or not a run was started for it.
 * With a trigger, its settings leave out the files they would leave out of a real run.
 * Null when the project has no such batch.
 */
export async function readSourceBatchTriggerData(input: {
  organizationId: string;
  projectId: string;
  batchId: string;
  trigger?: VisualWorkflowSourceUploadTriggerConfig;
}): Promise<SourceUploadTriggerPayload | null> {
  const rows = await db
    .select({ id: versions.id, workflowRunId: versions.workflowRunId })
    .from(versions)
    .where(batchVersionsCondition(input));
  if (rows.length === 0) {
    return null;
  }
  return buildSourceBatchTriggerPayload({
    projectId: input.projectId,
    batchId: input.batchId,
    claimId: null,
    versions: await loadSourceBatchVersions({
      organizationId: input.organizationId,
      versionIds: rows.map((row) => row.id),
      batchRunId: rows[0]?.workflowRunId ?? null,
    }),
    project: await readSourceUploadProjectFields(input),
    trigger: input.trigger,
  });
}
