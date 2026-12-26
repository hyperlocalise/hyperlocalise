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
import { and, eq, inArray, or } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import type {
  SourceFileIngestEventData,
  SourceFileIngestQueue,
  VisualWorkflowExecutionQueue,
} from "@/lib/workflow/types";

const logger = createLogger("source-file-ingest");

export type { SourceFileIngestEventData };

export type SourceFileIngestState =
  (typeof schema.repositorySourceFileVersions.$inferSelect)["ingestState"];

export { entriesFromHlOutput } from "./hl-entries";

export async function markSourceFileIngestState(input: {
  sourceFileVersionId: string;
  organizationId: string;
  ingestState: SourceFileIngestState;
  ingestError?: string | null;
  ingestWorkflowRunId?: string | null;
  ingestedAt?: Date | null;
  fromIngestingWorkflowRunId?: string;
}) {
  const whereConditions = [
    eq(schema.repositorySourceFileVersions.id, input.sourceFileVersionId),
    eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
  ];

  if (input.fromIngestingWorkflowRunId) {
    whereConditions.push(
      eq(schema.repositorySourceFileVersions.ingestState, "ingesting"),
      eq(schema.repositorySourceFileVersions.ingestWorkflowRunId, input.fromIngestingWorkflowRunId),
    );
  }

  const [updated] = await db
    .update(schema.repositorySourceFileVersions)
    .set({
      ingestState: input.ingestState,
      ingestError: input.ingestError ?? null,
      ingestWorkflowRunId: input.ingestWorkflowRunId ?? null,
      ingestedAt: input.ingestedAt ?? null,
    })
    .where(and(...whereConditions))
    .returning({ id: schema.repositorySourceFileVersions.id });

  if (input.fromIngestingWorkflowRunId && !updated) {
    throw new Error(
      `failed to mark source file version ${input.sourceFileVersionId} as ${input.ingestState}; not owned by workflow ${input.fromIngestingWorkflowRunId}`,
    );
  }

  return updated ?? null;
}

export async function claimSourceFileIngest(input: {
  sourceFileVersionId: string;
  organizationId: string;
  workflowRunId: string;
}) {
  const [updated] = await db
    .update(schema.repositorySourceFileVersions)
    .set({
      ingestState: "ingesting",
      ingestWorkflowRunId: input.workflowRunId,
      ingestError: null,
      ingestedAt: null,
    })
    .where(
      and(
        eq(schema.repositorySourceFileVersions.id, input.sourceFileVersionId),
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        or(
          inArray(schema.repositorySourceFileVersions.ingestState, ["pending", "failed"]),
          and(
            eq(schema.repositorySourceFileVersions.ingestState, "ingesting"),
            eq(schema.repositorySourceFileVersions.ingestWorkflowRunId, input.workflowRunId),
          ),
        ),
      ),
    )
    .returning({
      id: schema.repositorySourceFileVersions.id,
      sourceHash: schema.repositorySourceFileVersions.sourceHash,
      sourcePath: schema.repositorySourceFileVersions.sourcePath,
      projectId: schema.repositorySourceFileVersions.projectId,
      storedFileId: schema.repositorySourceFileVersions.storedFileId,
      repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
    });

  return updated ?? null;
}

type SourceUploadAutomationsInput = {
  organizationId: string;
  projectId: string;
  sourceFileId: string;
  sourceFileVersionId: string;
  sourcePath: string;
  sourceHash?: string | null;
  targetAutomationId?: string;
};

/**
 * Starts what an upload starts, once its file is read. In a project that reviews source text first,
 * they wait until the file is approved (`held-source-uploads.ts`).
 */
export async function dispatchSourceUploadAutomations(input: SourceUploadAutomationsInput) {
  const { holdSourceUploadForReview } =
    await import("@/lib/projects/source-review/held-source-uploads");
  if (await holdSourceUploadForReview(input)) {
    return;
  }
  await startSourceUploadAutomations(input);
  if (input.targetAutomationId) {
    return;
  }

  // Workflows that run once per sync or upload: a version stored on its own starts them now,
  // one stored with others waits for its batch.
  const { dispatchSourceBatchForIngestedVersion } =
    await import("@/lib/visual-workflows/dispatch/source-batch");
  await dispatchSourceBatchForIngestedVersion({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceFileVersionId: input.sourceFileVersionId,
  });
}

/** Starts the automations and workflows that run for each uploaded file. */
export async function startSourceUploadAutomations(
  input: SourceUploadAutomationsInput,
  options: { queue?: VisualWorkflowExecutionQueue } = {},
) {
  const {
    dispatchWorkspaceAutomationForSourceUpload,
    dispatchWorkspaceAutomationsForSourceUpload,
  } = await import("@/lib/agents/workspace-automation-dispatcher");

  if (input.targetAutomationId) {
    await dispatchWorkspaceAutomationForSourceUpload({
      organizationId: input.organizationId,
      automationId: input.targetAutomationId,
      projectId: input.projectId,
      sourceFileId: input.sourceFileId,
      sourceFileVersionId: input.sourceFileVersionId,
      sourcePath: input.sourcePath,
      sourceHash: input.sourceHash,
    });
    // Meant for that automation alone, so no workflow is told, now or by the batch sweep.
    const { markSourceVersionBatchDispatched } =
      await import("@/lib/visual-workflows/dispatch/source-batch");
    await markSourceVersionBatchDispatched({
      organizationId: input.organizationId,
      sourceFileVersionId: input.sourceFileVersionId,
    });
    return;
  }

  await dispatchWorkspaceAutomationsForSourceUpload({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceFileId: input.sourceFileId,
    sourceFileVersionId: input.sourceFileVersionId,
    sourcePath: input.sourcePath,
    sourceHash: input.sourceHash,
  });

  const { dispatchVisualWorkflowsForSourceUpload } =
    await import("@/lib/visual-workflows/visual-workflow-dispatcher");
  await dispatchVisualWorkflowsForSourceUpload({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceFileId: input.sourceFileId,
    sourceFileVersionId: input.sourceFileVersionId,
    sourcePath: input.sourcePath,
    queue: options.queue,
  });
}

export async function enqueueSourceFileIngestAfterUpload(
  input: SourceFileIngestEventData & {
    sourceHash?: string | null;
    queue?: SourceFileIngestQueue;
  },
) {
  // Every upload must reconcile the current snapshot, including historical hashes.
  // A previously ingested hash does not prove that these keys are still current.
  const { createSourceFileIngestQueue } = await import("@/workflows/adapters");
  const queue = input.queue ?? createSourceFileIngestQueue();
  const { ids } = await queue.enqueue({
    sourceFileVersionId: input.sourceFileVersionId,
    organizationId: input.organizationId,
    projectId: input.projectId,
    storedFileId: input.storedFileId,
    sourcePath: input.sourcePath,
    targetAutomationId: input.targetAutomationId,
    ...(input.reingest ? { reingest: true } : {}),
  });

  logger.info(
    {
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourceFileVersionId: input.sourceFileVersionId,
      workflowRunIds: ids,
    },
    "source file ingest workflow enqueued",
  );

  return { enqueued: true as const, workflowRunIds: ids };
}
