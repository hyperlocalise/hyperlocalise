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
import { and, asc, eq, isNotNull, sql, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import type { VisualWorkflowExecutionQueue } from "@/lib/workflow/types";

import { awaitsSourceReviewSql } from "./source-review";

/**
 * Automations that start on an upload wait while the project reviews its source text first
 * (`source-review.ts`). An upload whose file has strings waiting is put on hold, and the sweep, which
 * runs every minute, starts its automations once the whole file is approved.
 */
const logger = createLogger("held-source-uploads");

const versions = schema.repositorySourceFileVersions;
const files = schema.repositorySourceFiles;
const keys = schema.projectTranslationKeys;

/** Batches a sweep releases: every file of a batch starts its one run, however many they are. */
const RELEASE_BATCH_LIMIT = 50;

/** SQL for whether the file of a row of `repository_source_file_versions` has strings waiting. */
export function versionFileAwaitsSourceReviewSql(): SQL<boolean> {
  // The projects lookup first: without the setting no string is read.
  return sql<boolean>`(exists (
      select 1 from projects hrp where hrp.id = ${versions.projectId} and hrp.source_review_required)
    and exists (
      select 1 from ${keys}
      where ${keys.repositorySourceFileId} = ${versions.repositorySourceFileId} and ${awaitsSourceReviewSql()}))`;
}

/** Puts an upload on hold when its file has strings waiting for review. Returns whether it did. */
export async function holdSourceUploadForReview(input: {
  organizationId: string;
  sourceFileVersionId: string;
  targetAutomationId?: string;
}): Promise<boolean> {
  const held = await db
    .update(versions)
    .set({
      sourceReviewHold: input.targetAutomationId
        ? { targetAutomationId: input.targetAutomationId }
        : {},
    })
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.id, input.sourceFileVersionId),
        versionFileAwaitsSourceReviewSql(),
      ),
    )
    .returning({ id: versions.id });
  return held.length > 0;
}

export type HeldSourceUploadSweepResult = { released: number; failed: number };

/**
 * Starts the automations of held uploads whose file no longer waits, or whose project no longer asks
 * for the review. The runs are keyed on the upload, so a sweep that died halfway starts nothing
 * twice. An upload that a newer one of its file replaced is let go: the newer one stands for it.
 */
export async function sweepHeldSourceUploads(input?: {
  /** For tests, which share a database: only this organization's uploads. */
  organizationId?: string;
  /** Batches to release, not files. */
  limit?: number;
  queue?: VisualWorkflowExecutionQueue;
}): Promise<HeldSourceUploadSweepResult> {
  const isReady = and(
    isNotNull(versions.sourceReviewHold),
    sql`not ${versionFileAwaitsSourceReviewSql()}`,
    input?.organizationId ? eq(versions.organizationId, input.organizationId) : undefined,
  );
  // Files stored by one sync or upload start one run together, as they do without a hold.
  const batchId = sql<string>`coalesce(${versions.workflowRunId}, ${versions.id}::text)`;
  const targetAutomationId = sql<string>`coalesce(${versions.sourceReviewHold}->>'targetAutomationId', '')`;
  const oldest = db.$with("oldest_batches").as(
    db
      .select({
        projectId: versions.projectId,
        batchId: batchId.as("batch_id"),
        targetAutomationId: targetAutomationId.as("target_automation_id"),
      })
      .from(versions)
      .where(isReady)
      .groupBy(versions.projectId, batchId, targetAutomationId)
      .orderBy(sql`min(${versions.createdAt})`, batchId)
      .limit(input?.limit ?? RELEASE_BATCH_LIMIT),
  );
  const ready = await db
    .with(oldest)
    .select({
      id: versions.id,
      organizationId: versions.organizationId,
      projectId: versions.projectId,
      sourceFileId: versions.repositorySourceFileId,
      sourcePath: versions.sourcePath,
      sourceHash: versions.sourceHash,
      workflowRunId: versions.workflowRunId,
      hold: versions.sourceReviewHold,
      replaced: sql<boolean>`coalesce(${files.reconciledSourceFileVersionId} <> ${versions.id}, false)`,
    })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .innerJoin(
      oldest,
      and(
        eq(oldest.projectId, versions.projectId),
        eq(oldest.batchId, batchId),
        eq(oldest.targetAutomationId, targetAutomationId),
      ),
    )
    .where(isReady)
    .orderBy(asc(versions.createdAt), asc(versions.id));

  const result: HeldSourceUploadSweepResult = { released: 0, failed: 0 };
  const batches = new Map<string, typeof ready>();
  for (const version of ready) {
    const batch = JSON.stringify([
      version.projectId,
      version.workflowRunId ?? version.id,
      version.hold?.targetAutomationId ?? null,
    ]);
    batches.set(batch, [...(batches.get(batch) ?? []), version]);
  }
  for (const batch of batches.values()) {
    try {
      await releaseHeldSourceUploads(batch, input?.queue);
      result.released += batch.length;
    } catch (error) {
      result.failed += 1;
      logger.error(
        { projectId: batch[0]?.projectId, err: error },
        "could not start the automations of an upload whose source text was approved",
      );
    }
  }
  return result;
}

type HeldVersion = {
  id: string;
  organizationId: string;
  projectId: string;
  sourceFileId: string;
  sourcePath: string;
  sourceHash: string | null;
  workflowRunId: string | null;
  hold: { targetAutomationId?: string } | null;
  replaced: boolean;
};

async function releaseHeldSourceUploads(
  batch: HeldVersion[],
  queue: VisualWorkflowExecutionQueue | undefined,
) {
  const { startSourceUploadAutomations } = await import("@/lib/projects/files/source-file-ingest");
  const { dispatchVisualWorkflowsForSourceBatch, markSourceVersionBatchDispatched } =
    await import("@/lib/visual-workflows/dispatch/source-batch");

  const current = batch.filter((version) => !version.replaced);
  for (const version of batch) {
    if (version.replaced) {
      await markSourceVersionBatchDispatched({
        organizationId: version.organizationId,
        sourceFileVersionId: version.id,
      });
      continue;
    }
    await startSourceUploadAutomations(
      {
        organizationId: version.organizationId,
        projectId: version.projectId,
        sourceFileId: version.sourceFileId,
        sourceFileVersionId: version.id,
        sourcePath: version.sourcePath,
        sourceHash: version.sourceHash,
        targetAutomationId: version.hold?.targetAutomationId,
      },
      { queue },
    );
  }
  const [first] = current;
  if (first && !first.hold?.targetAutomationId) {
    await dispatchVisualWorkflowsForSourceBatch({
      organizationId: first.organizationId,
      projectId: first.projectId,
      batchId: first.workflowRunId ?? first.id,
      onlyVersionIds: current.map((version) => version.id),
      releasesHold: true,
      queue,
    });
  }
  // Last, so an upload whose automations did not all start is tried again.
  for (const version of batch) {
    await db
      .update(versions)
      .set({ sourceReviewHold: null })
      .where(and(eq(versions.organizationId, version.organizationId), eq(versions.id, version.id)));
  }
}
