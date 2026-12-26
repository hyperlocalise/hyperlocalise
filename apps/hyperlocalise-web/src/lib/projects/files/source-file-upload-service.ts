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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import {
  createRepositorySourceFileVersion,
  createStoredFile,
  discardStoredFile,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import { getTmsProvider } from "@/lib/providers/adapters/tms-provider-registry";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import type { ExternalTmsSourceFileUploadError } from "@/lib/providers/jobs/tms-provider-types";
import { resolveExternalTmsSecretMaterialForActor } from "@/lib/providers/shared/tms-provider-content";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  enqueueFileUploadedActivity,
  uploadActivityActor,
} from "@/lib/activity-log/file-segment-events";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import type { RepositorySourceFileImportSettings } from "./source-file-import-settings-schema";
import { enqueueSourceFileIngestAfterUpload } from "./source-file-ingest";

type ProjectRecord = typeof schema.projects.$inferSelect;
type StoredFileRecord = typeof schema.storedFiles.$inferSelect;

/**
 * The uploaded file: its bytes, or a file go-svc already stored. A stored file stays with
 * the caller if the upload fails.
 */
export type SourceFileUploadFile =
  | { filename: string; contentType: string; content: Uint8Array }
  | { storedFile: StoredFileRecord };

const logger = createLogger("source-file-upload-service");
const sourceFileIngestEnqueueTimeoutMs = 10_000;

function withTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error(`source file ingest enqueue timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    task.then(
      (value) => {
        clearTimeout(timeoutId);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeoutId);
        reject(error);
      },
    );
  });
}

export type SourceFileUploadInput = {
  organizationId: string;
  project: ProjectRecord;
  file: SourceFileUploadFile;
  sourcePath: string;
  sourceHash?: string | null;
  commitSha?: string | null;
  workflowRunId?: string | null;
  sourceLocale?: string | null;
  format?: string | null;
  branch?: string | null;
  uploadSurface: string;
  /** Keep approved translations approved for this upload's source text changes. */
  keepApprovedTranslations?: boolean;
  /** Delete the file's keys this upload no longer has, instead of hiding them. */
  deleteMissingKeys?: boolean;
  /** Set when the file was built from another project's translations. */
  translationSource?: {
    projectId: string;
    locale: string;
    sourceFileVersionId: string;
    /** What the send read (`translationSourceFingerprintSql`), read before the translations. */
    fingerprint: string;
    /** Sent by the app rather than by a person. */
    sentAutomatically?: true;
    /** The workflow step that sent it, so a retry of that step finds its own send. */
    workflowStepKey?: string;
  };
  /** Replaces the file's import settings, for a file built to be read through them. */
  importSettings?: RepositorySourceFileImportSettings;
  uploadedByApiKeyId?: string | null;
  uploadedByUserId?: string | null;
  actorUserId?: string | null;
  targetAutomationId?: string;
  deferAfterResponse?: (task: () => Promise<unknown>) => void;
  fileStorageAdapter?: FileStorageAdapter;
};

export type NativeSourceFileUploadResult = {
  destination: "native";
  file: {
    id: string;
    sourceFileVersionId: string;
    filename: string;
    contentType: string;
    byteSize: number;
    sha256: string;
  };
};

export type ExternalTmsSourceFileUploadResult = {
  destination: "external_tms";
  file: {
    id: string | null;
    sourcePath: string;
    providerKind: ExternalTmsProviderKind;
    externalProjectId: string;
    externalResourceId: string | null;
    revision: string | null;
    asyncOperation: Record<string, unknown> | null;
    providerPayload: Record<string, unknown>;
  };
};

export type SourceFileUploadResult =
  | NativeSourceFileUploadResult
  | ExternalTmsSourceFileUploadResult;

export type SourceFileUploadError =
  | { code: "external_tms_project_not_found" }
  | { code: "provider_credential_not_found" }
  | { code: "source_upload_failed" }
  | { code: "protected_branch" }
  | { code: typeof PROJECT_ARCHIVED_ERROR.code }
  | { code: "branch_not_found" }
  | ExternalTmsSourceFileUploadError;

export async function uploadSourceFile(
  input: SourceFileUploadInput,
): Promise<Result<SourceFileUploadResult, SourceFileUploadError>> {
  if (input.project.source === "external_tms") {
    return uploadExternalTmsSourceFile(input);
  }

  return uploadNativeSourceFile(input);
}

async function uploadNativeSourceFile(
  input: SourceFileUploadInput,
): Promise<Result<NativeSourceFileUploadResult, SourceFileUploadError>> {
  if (await projectIsArchived(input.project.id)) {
    return err({ code: PROJECT_ARCHIVED_ERROR.code });
  }
  await projectBranchService.ensureDefaultBranch({
    organizationId: input.organizationId,
    projectId: input.project.id,
    createdByUserId: input.uploadedByUserId ?? null,
  });
  const branchName = resolvedProjectBranchName(input.branch);
  const writable = await projectBranchService.assertWritable({
    projectId: input.project.id,
    branchName,
  });
  if (isErr(writable)) {
    return err({
      code: writable.error === "protected_branch" ? "protected_branch" : "branch_not_found",
    });
  }

  const adapter = input.fileStorageAdapter;
  const file = input.file;
  const existingStoredFile = "storedFile" in file ? file.storedFile : null;
  let uploadedFile: typeof schema.storedFiles.$inferSelect | null = null;

  const { storedFile, version } = await db
    .transaction(async (tx) => {
      uploadedFile =
        "storedFile" in file
          ? file.storedFile
          : await createStoredFile({
              organizationId: input.organizationId,
              projectId: input.project.id,
              createdByUserId: input.uploadedByUserId ?? undefined,
              role: "source",
              sourceKind: "repository_file",
              filename: file.filename,
              contentType: file.contentType,
              content: file.content,
              metadata: {
                sourcePath: input.sourcePath,
                sourceHash: input.sourceHash ?? null,
                commitSha: input.commitSha ?? null,
                workflowRunId: input.workflowRunId ?? null,
                uploadSurface: input.uploadSurface,
                ...(input.translationSource ? { translationSource: input.translationSource } : {}),
              },
              adapter,
              db: tx,
            });

      const version = await createRepositorySourceFileVersion({
        storedFile: uploadedFile,
        sourcePath: input.sourcePath,
        branchName: writable.value,
        sourceHash: input.sourceHash ?? undefined,
        commitSha: input.commitSha ?? undefined,
        workflowRunId: input.workflowRunId ?? undefined,
        uploadedByApiKeyId: input.uploadedByApiKeyId ?? undefined,
        uploadedByUserId: input.uploadedByUserId ?? undefined,
        uploadSurface: input.uploadSurface,
        keepApprovedTranslations: input.keepApprovedTranslations,
        deleteMissingKeys: input.deleteMissingKeys,
        db: tx,
      });
      if (input.importSettings) {
        // Before ingest is enqueued, so this version is read with them.
        await tx
          .update(schema.repositorySourceFiles)
          .set({ importSettings: input.importSettings })
          .where(eq(schema.repositorySourceFiles.id, version.repositorySourceFileId));
      }

      return { storedFile: uploadedFile, version };
    })
    .catch(async (error) => {
      if (uploadedFile && !existingStoredFile) {
        await discardStoredFile(uploadedFile, { adapter });
      }
      throw error;
    });

  const enqueueIngest = () =>
    withTimeout(
      enqueueSourceFileIngestAfterUpload({
        organizationId: input.organizationId,
        projectId: input.project.id,
        storedFileId: storedFile.id,
        sourceFileVersionId: version.id,
        sourcePath: input.sourcePath,
        sourceHash: input.sourceHash ?? storedFile.sha256,
        targetAutomationId: input.targetAutomationId,
      }),
      sourceFileIngestEnqueueTimeoutMs,
    ).catch((error) => {
      logger.warn(
        {
          projectId: input.project.id,
          sourceFileVersionId: version.id,
          error: error instanceof Error ? error.message : "unknown",
        },
        "source-file-upload source ingest enqueue failed",
      );
    });
  if (input.deferAfterResponse) {
    input.deferAfterResponse(enqueueIngest);
  } else {
    void enqueueIngest();
  }

  await enqueueFileUploadedActivity({
    ...uploadActivityActor(input),
    organizationId: input.organizationId,
    projectId: input.project.id,
    sourcePath: input.sourcePath,
    storedFileId: storedFile.id,
    versionId: version.id,
  });

  return ok({
    destination: "native",
    file: {
      id: storedFile.id,
      sourceFileVersionId: version.id,
      filename: storedFile.filename,
      contentType: storedFile.contentType,
      byteSize: storedFile.byteSize,
      sha256: storedFile.sha256,
    },
  });
}

async function uploadExternalTmsSourceFile(
  input: SourceFileUploadInput,
): Promise<Result<ExternalTmsSourceFileUploadResult, SourceFileUploadError>> {
  const providerKind = input.project.externalProviderKind as ExternalTmsProviderKind | null;
  const externalProjectId = input.project.externalProjectId?.trim();
  if (!providerKind || !externalProjectId) {
    return err({ code: "external_tms_project_not_found" });
  }
  if (!input.project.externalProviderCredentialId) {
    return err({ code: "provider_credential_not_found" });
  }

  const [credential] = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(
          schema.organizationExternalTmsProviderCredentials.id,
          input.project.externalProviderCredentialId,
        ),
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, input.organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, providerKind),
      ),
    )
    .limit(1);

  if (!credential) {
    return err({ code: "provider_credential_not_found" });
  }

  const file =
    "storedFile" in input.file
      ? {
          filename: input.file.storedFile.filename,
          contentType: input.file.storedFile.contentType,
          content: (
            await getStoredFileContent({
              organizationId: input.organizationId,
              fileId: input.file.storedFile.id,
            })
          ).content,
        }
      : input.file;

  let providerResult;
  try {
    const secretMaterial = await resolveExternalTmsSecretMaterialForActor({
      credential,
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
    });
    providerResult = await getTmsProvider(providerKind).uploadSourceFile({
      organizationId: input.organizationId,
      projectId: input.project.id,
      externalProjectId,
      credential,
      project: input.project,
      secretMaterial,
      file: {
        sourcePath: input.sourcePath,
        filename: file.filename,
        contentType: file.contentType,
        content: file.content,
        sourceHash: input.sourceHash ?? null,
        sourceLocale: input.sourceLocale ?? input.project.sourceLocale ?? null,
        format: input.format ?? null,
        branch: input.branch ?? null,
      },
    });
  } catch (error) {
    logger.warn(
      {
        projectId: input.project.id,
        providerKind,
        error: error instanceof Error ? error.message : "unknown",
      },
      "external TMS source upload failed",
    );
    return err({ code: "source_upload_failed" });
  }

  if (isErr(providerResult)) {
    return providerResult;
  }

  await enqueueFileUploadedActivity({
    ...uploadActivityActor(input),
    organizationId: input.organizationId,
    projectId: input.project.id,
    sourcePath: providerResult.value.sourcePath || input.sourcePath,
    storedFileId: providerResult.value.externalResourceId,
  });

  return ok({
    destination: "external_tms",
    file: {
      id: providerResult.value.externalResourceId ?? null,
      sourcePath: providerResult.value.sourcePath,
      providerKind,
      externalProjectId,
      externalResourceId: providerResult.value.externalResourceId ?? null,
      revision: providerResult.value.revision ?? null,
      asyncOperation: providerResult.value.asyncOperation ?? null,
      providerPayload: providerResult.value.providerPayload ?? {},
    },
  });
}
