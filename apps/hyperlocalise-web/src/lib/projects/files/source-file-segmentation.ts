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
import { and, desc, eq, isNull } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { RepositorySourceFileSegmentationSettings } from "@/lib/projects/files/source-file-segmentation-schema";
import { normalizeSourcePath } from "@/lib/file-storage/records";
import { sourcePathSupportsSrxSegmentation } from "@/lib/i18n/srx/format-supports";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";

export {
  normalizeSegmentationSettings,
  repositorySourceFileSegmentationSettingsSchema,
  resolveSandboxSrxCliSpec,
  type RepositorySourceFileSegmentationSettingsInput,
} from "@/lib/projects/files/source-file-segmentation-schema";
import {
  normalizeSegmentationSettings,
  repositorySourceFileSegmentationSettingsSchema,
  type RepositorySourceFileSegmentationSettingsInput,
} from "@/lib/projects/files/source-file-segmentation-schema";

export async function getRepositorySourceFileSegmentation(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}) {
  const sourcePath = normalizeSourcePath(input.sourcePath);
  const [row] = await db
    .select({
      id: schema.repositorySourceFiles.id,
      segmentationSettings: schema.repositorySourceFiles.segmentationSettings,
    })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
        eq(schema.repositorySourceFiles.branchName, resolvedProjectBranchName(input.branchName)),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  return {
    repositorySourceFileId: row.id,
    sourcePath,
    supportsSegmentation: sourcePathSupportsSrxSegmentation(sourcePath),
    segmentation: normalizeSegmentationSettings(row.segmentationSettings),
  };
}

export async function updateRepositorySourceFileSegmentation(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  settings: RepositorySourceFileSegmentationSettingsInput;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}) {
  const parsed = repositorySourceFileSegmentationSettingsSchema.parse(input.settings);
  const sourcePath = normalizeSourcePath(input.sourcePath);

  if (parsed.enabled && !sourcePathSupportsSrxSegmentation(sourcePath)) {
    return { ok: false as const, error: "unsupported_format" as const };
  }

  const normalized: RepositorySourceFileSegmentationSettings = {
    enabled: parsed.enabled,
    template: parsed.template,
    customSrxXml:
      parsed.enabled && parsed.template === "custom" ? (parsed.customSrxXml?.trim() ?? null) : null,
  };

  const [file] = await db
    .select({
      id: schema.repositorySourceFiles.id,
      reconciledSourceFileVersionId: schema.repositorySourceFiles.reconciledSourceFileVersionId,
    })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
        eq(schema.repositorySourceFiles.branchName, resolvedProjectBranchName(input.branchName)),
      ),
    )
    .limit(1);

  if (!file) {
    return { ok: false as const, error: "source_file_not_found" as const };
  }

  await db
    .update(schema.repositorySourceFiles)
    .set({
      segmentationSettings: normalized,
    })
    .where(eq(schema.repositorySourceFiles.id, file.id));

  const reingest = await requestSourceFileReingest({
    organizationId: input.organizationId,
    projectId: input.projectId,
    repositorySourceFileId: file.id,
    reconciledSourceFileVersionId: file.reconciledSourceFileVersionId,
  });

  return {
    ok: true as const,
    segmentation: normalized,
    supportsSegmentation: sourcePathSupportsSrxSegmentation(sourcePath),
    reingest,
  };
}

/**
 * Reads a file's latest stored version again, so changed import or segmentation settings
 * take effect without a new upload.
 */
export async function requestSourceFileReingest(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  reconciledSourceFileVersionId: string | null;
}) {
  // The latest version, not the published one: when the newest upload failed under the old
  // settings it is the one to read again, and an older version would only be superseded.
  const [version] = await db
    .select({
      id: schema.repositorySourceFileVersions.id,
      sourcePath: schema.repositorySourceFileVersions.sourcePath,
      storedFileId: schema.repositorySourceFileVersions.storedFileId,
      sourceHash: schema.repositorySourceFileVersions.sourceHash,
      ingestState: schema.repositorySourceFileVersions.ingestState,
      ingestError: schema.repositorySourceFileVersions.ingestError,
      ingestWorkflowRunId: schema.repositorySourceFileVersions.ingestWorkflowRunId,
      ingestedAt: schema.repositorySourceFileVersions.ingestedAt,
      reingestRequestedAt: schema.repositorySourceFileVersions.reingestRequestedAt,
    })
    .from(schema.repositorySourceFileVersions)
    .where(
      and(
        eq(
          schema.repositorySourceFileVersions.repositorySourceFileId,
          input.repositorySourceFileId,
        ),
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        eq(schema.repositorySourceFileVersions.projectId, input.projectId),
      ),
    )
    .orderBy(
      desc(schema.repositorySourceFileVersions.createdAt),
      desc(schema.repositorySourceFileVersions.id),
    )
    .limit(1);

  if (!version) {
    return { queued: false as const, reason: "no_reconciled_version" as const };
  }

  // A published version already ran its upload automations; a version that never
  // finished reading has not, so those still run once it does.
  const reingest = input.reconciledSourceFileVersionId === version.id;

  // A read already under way started with the old settings, so it is taken over: once the
  // version is pending again, that run no longer owns it and cannot publish its keys.
  const [claimed] = await db
    .update(schema.repositorySourceFileVersions)
    .set({
      ingestState: "pending",
      ingestError: null,
      ingestWorkflowRunId: null,
      ingestedAt: null,
      // Tells the stranded-ingest sweep to enqueue it as a re-ingest too.
      reingestRequestedAt: reingest ? new Date() : null,
    })
    .where(
      and(
        eq(schema.repositorySourceFileVersions.id, version.id),
        eq(schema.repositorySourceFileVersions.ingestState, version.ingestState),
      ),
    )
    .returning({ id: schema.repositorySourceFileVersions.id });
  if (!claimed) {
    // Its state moved since it was read: another request or run has it.
    return { queued: false as const, reason: "already_ingesting" as const };
  }

  try {
    const { enqueueSourceFileIngestAfterUpload } =
      await import("@/lib/projects/files/source-file-ingest");
    await enqueueSourceFileIngestAfterUpload({
      organizationId: input.organizationId,
      projectId: input.projectId,
      storedFileId: version.storedFileId,
      sourceFileVersionId: version.id,
      sourcePath: version.sourcePath,
      sourceHash: version.sourceHash,
      ...(reingest ? { reingest: true } : {}),
    });
  } catch (error) {
    // Nothing would ever claim the pending row, so it goes back to how it was.
    await db
      .update(schema.repositorySourceFileVersions)
      .set({
        ingestState: version.ingestState,
        ingestError: version.ingestError,
        ingestWorkflowRunId: version.ingestWorkflowRunId,
        ingestedAt: version.ingestedAt,
        reingestRequestedAt: version.reingestRequestedAt,
      })
      .where(
        and(
          eq(schema.repositorySourceFileVersions.id, version.id),
          eq(schema.repositorySourceFileVersions.ingestState, "pending"),
          isNull(schema.repositorySourceFileVersions.ingestWorkflowRunId),
        ),
      );
    throw error;
  }

  return { queued: true as const, sourceFileVersionId: version.id };
}

export async function loadSegmentationForIngest(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
}) {
  const [row] = await db
    .select({ segmentationSettings: schema.repositorySourceFiles.segmentationSettings })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.id, input.repositorySourceFileId),
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
      ),
    )
    .limit(1);

  return normalizeSegmentationSettings(row?.segmentationSettings);
}

export async function findLatestReconciledVersionForFile(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** Only the file on this branch. Left out, the file on any branch. */
  branchName?: string | null;
}) {
  const sourcePath = normalizeSourcePath(input.sourcePath);
  const [file] = await db
    .select({
      id: schema.repositorySourceFiles.id,
      reconciledSourceFileVersionId: schema.repositorySourceFiles.reconciledSourceFileVersionId,
      segmentationSettings: schema.repositorySourceFiles.segmentationSettings,
    })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
        input.branchName?.trim()
          ? eq(schema.repositorySourceFiles.branchName, input.branchName.trim())
          : undefined,
      ),
    )
    .limit(1);

  if (!file) {
    return null;
  }

  let versionId = file.reconciledSourceFileVersionId;
  if (!versionId) {
    const [latest] = await db
      .select({ id: schema.repositorySourceFileVersions.id })
      .from(schema.repositorySourceFileVersions)
      .where(
        and(
          eq(schema.repositorySourceFileVersions.repositorySourceFileId, file.id),
          eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        ),
      )
      .orderBy(
        desc(schema.repositorySourceFileVersions.createdAt),
        desc(schema.repositorySourceFileVersions.id),
      )
      .limit(1);
    versionId = latest?.id ?? null;
  }

  return {
    repositorySourceFileId: file.id,
    segmentation: normalizeSegmentationSettings(file.segmentationSettings),
    reconciledSourceFileVersionId: versionId,
  };
}
