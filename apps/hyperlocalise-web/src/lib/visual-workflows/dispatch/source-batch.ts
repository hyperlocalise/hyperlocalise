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
import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import {
  BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE,
  GITLAB_CONTENT_SYNC_UPLOAD_SURFACE,
} from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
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
 * Starts one run per workflow for the files of a batch that have been read and that no run was
 * started for yet. The versions are locked while their runs start, so callers running at the same
 * time (the sync that finished, the sweep) each get their own versions and no file starts two runs.
 * Files that arrive under the same id later start another run, holding only those.
 *
 * A version whose read failed is not claimed: it is named in `failedFiles`, and starts a run
 * of its own once a retry reads it.
 */
export async function dispatchVisualWorkflowsForSourceBatch(input: {
  organizationId: string;
  projectId: string;
  /** The versions' `workflow_run_id`, or the id of a version stored without one. */
  batchId: string;
  /** Only this version of the batch: a late retry of one file, not the files stored with it. */
  onlyVersionId?: string;
  queue?: VisualWorkflowExecutionQueue;
  now?: Date;
}): Promise<VisualWorkflowDispatchResult[]> {
  // The versions are locked, the runs started, and only then are the versions marked: a process
  // that dies in between leaves them unmarked and the sweep starts their runs. Starting a run is
  // keyed on the batch and its first version, so doing it again for the same files starts nothing
  // twice. Other callers skip the locked rows, so no file is taken by two of them.
  return db.transaction(async (tx) => {
    const claimed = await tx
      .select({
        id: versions.id,
        ingestState: versions.ingestState,
        workflowRunId: versions.workflowRunId,
      })
      .from(versions)
      .where(
        and(
          batchVersionsCondition(input),
          input.onlyVersionId ? eq(versions.id, input.onlyVersionId) : undefined,
          isNull(versions.automationBatchDispatchedAt),
          inArray(versions.ingestState, ["ingested", "skipped"]),
        ),
      )
      .for("update", { skipLocked: true });
    if (claimed.length === 0) {
      return [];
    }
    const markDispatched = () =>
      tx
        .update(versions)
        .set({ automationBatchDispatchedAt: input.now ?? new Date() })
        .where(
          inArray(
            versions.id,
            claimed.map((row) => row.id),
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
    const failed = await db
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

    const firstVersionId = claimed.map((row) => row.id).sort()[0]!;
    const results: VisualWorkflowDispatchResult[] = [];
    let failedWorkflows = 0;
    for (const { workflow, trigger } of workflows) {
      const payload = buildSourceBatchTriggerPayload({
        projectId: input.projectId,
        batchId: input.batchId,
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
              definitionVersion: workflow.definitionVersion,
              batchId: input.batchId,
              firstVersionId,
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
            firstVersionId,
            error: "workflow_dispatch_failed",
          },
          "visual workflow source batch dispatch failed",
        );
      }
    }
    if (failedWorkflows > 0) {
      // Leaves the versions unmarked, so the sweep tries again; the workflows whose run did
      // start are not started twice (same key).
      throw new SourceBatchDispatchIncompleteError(failedWorkflows);
    }
    await markDispatched();
    return results;
  });
}

/** Some workflows of a batch could not be started; the batch stays waiting for the sweep. */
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
    onlyVersionId: input.sourceFileVersionId,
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
 * versions is still being read.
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

  const batches = await db
    .select({
      organizationId: versions.organizationId,
      projectId: versions.projectId,
      batchId: sql<string>`${versions.workflowRunId}`,
    })
    .from(versions)
    .where(
      and(
        isNotNull(versions.workflowRunId),
        gt(versions.createdAt, new Date(now.getTime() - SWEEP_LOOKBACK_MS)),
        input?.organizationId ? eq(versions.organizationId, input.organizationId) : undefined,
      ),
    )
    .groupBy(versions.organizationId, versions.projectId, versions.workflowRunId)
    .having(
      sql`bool_or(${versions.automationBatchDispatchedAt} is null and ${versions.ingestState} in ('ingested', 'skipped'))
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
  for (const batch of batches) {
    try {
      const runs = await dispatchVisualWorkflowsForSourceBatch({
        organizationId: batch.organizationId,
        projectId: batch.projectId,
        batchId: batch.batchId,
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
    versions: await loadSourceBatchVersions({
      organizationId: input.organizationId,
      versionIds: rows.map((row) => row.id),
      batchRunId: rows[0]?.workflowRunId ?? null,
    }),
    project: await readSourceUploadProjectFields(input),
    trigger: input.trigger,
  });
}
