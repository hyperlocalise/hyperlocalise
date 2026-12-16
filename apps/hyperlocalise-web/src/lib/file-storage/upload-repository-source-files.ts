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
import { eq } from "drizzle-orm";

import { enqueueFileUploadedActivity } from "@/lib/activity-log/file-segment-events";
import { db, schema } from "@/lib/database/client";
import type { FileStorageAdapter } from "./types";
import { createLogger } from "@/lib/log";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import {
  createRepositorySourceFileVersion,
  createStoredFile,
  discardStoredFile,
  getLatestRepositorySourceFileVersion,
  normalizeSourcePath,
  sha256Hex,
} from "@/lib/file-storage/records";
import { sourceContentType, sourceFilename } from "@/lib/file-storage/source-file-metadata";
import { readStoredFileBytes } from "@/lib/file-storage/stored-file-store";
import { readTranslatedFile } from "@/lib/translation/sandbox";
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";

const logger = createLogger("upload-repository-source-files");

export type UploadRepositorySourceFileResult =
  | {
      path: string;
      outcome: "uploaded";
      fileId: string;
      sourceFileVersionId: string;
    }
  | {
      path: string;
      outcome: "skipped";
      reason: string;
      sourceFileVersionId?: string;
      storedFileId?: string;
    }
  | {
      path: string;
      outcome: "failed";
      reason: string;
    };

export async function uploadRepositorySourceFilesFromSandbox(input: {
  sandboxId: string;
  organizationId: string;
  projectId: string;
  paths: string[];
  commitSha?: string | null;
  workflowRunId?: string | null;
  uploadSurface?: string;
  /** See `storeRepositorySourceFile`; `commit` when unset. */
  skipUnchanged?: "commit" | "content";
  rewriteSourcePath?: (sandboxPath: string) => string | null;
}): Promise<UploadRepositorySourceFileResult[]> {
  const results: UploadRepositorySourceFileResult[] = [];

  for (const path of input.paths) {
    const sandboxPath = normalizeSourcePath(path);
    const rewrittenPath = input.rewriteSourcePath
      ? input.rewriteSourcePath(sandboxPath)
      : sandboxPath;
    if (!rewrittenPath) {
      results.push({
        path: sandboxPath,
        outcome: "skipped",
        reason: "outside_provider_folder",
      });
      continue;
    }
    const normalizedPath = normalizeSourcePath(rewrittenPath);
    if (!inferSupportedSourceUploadFormat(sandboxPath)) {
      results.push({
        path: normalizedPath,
        outcome: "skipped",
        reason: "unsupported_source_file_format",
      });
      continue;
    }

    let content: Buffer;
    try {
      // Binary read avoids sandbox stdout UTF-8 corruption (multi-byte → �).
      content = await readTranslatedFile(input.sandboxId, sandboxPath);
    } catch {
      results.push({
        path: normalizedPath,
        outcome: "failed",
        reason: "failed_to_read_source_file",
      });
      continue;
    }

    results.push(
      await storeRepositorySourceFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: normalizedPath,
        content,
        commitSha: input.commitSha ?? null,
        workflowRunId: input.workflowRunId ?? null,
        uploadSurface: input.uploadSurface ?? "github_automation",
        skipUnchanged: input.skipUnchanged,
      }),
    );
  }

  return results;
}

/** An ingest still running this long after its upload is taken as dead. */
const STALE_INGEST_MS = 60 * 60 * 1000;

type LatestRepositorySourceFileVersion = NonNullable<
  Awaited<ReturnType<typeof getLatestRepositorySourceFileVersion>>
>;

/**
 * Whether a content sync may keep the latest version for the same bytes: it is the caller's
 * own, and its ingest isn't still running from a recent upload (an ingest still running an hour
 * on would otherwise block the file for good).
 */
function isReusableForContentSync(
  version: LatestRepositorySourceFileVersion,
  uploadSurface: string,
): boolean {
  return (
    version.uploadSurface === uploadSurface &&
    (version.ingestState !== "ingesting" ||
      Date.now() - version.createdAt.getTime() < STALE_INGEST_MS)
  );
}

/**
 * The latest version of a repository file, when the provider's id for the file's bytes at this
 * commit (`contentId`, git's blob id) is the one that version recorded, so the file needn't be
 * read from the provider again. Same rules as `storeRepositorySourceFile` with `content`.
 * `withContent` also reads the stored bytes; null when they are gone, so the caller reads the
 * provider instead.
 */
export async function findUnchangedRepositorySourceFile(input: {
  organizationId: string;
  projectId: string;
  /** The project path, already normalized. */
  sourcePath: string;
  contentId: string;
  uploadSurface: string;
  withContent: boolean;
}): Promise<{
  result: Extract<UploadRepositorySourceFileResult, { outcome: "skipped" }>;
  content: Buffer | null;
} | null> {
  const latestVersion = await getLatestRepositorySourceFileVersion({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
  });
  if (
    !latestVersion ||
    latestVersion.contentId !== input.contentId ||
    !isReusableForContentSync(latestVersion, input.uploadSurface)
  ) {
    return null;
  }
  let content: Buffer | null = null;
  if (input.withContent) {
    const [storedFile] = await db
      .select({
        id: schema.storedFiles.id,
        organizationId: schema.storedFiles.organizationId,
        storageKey: schema.storedFiles.storageKey,
      })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, latestVersion.storedFileId))
      .limit(1);
    content = storedFile ? await readStoredFileBytes(storedFile).catch(() => null) : null;
    // Bytes that no longer hash to the version's are not the file; the provider is asked.
    if (
      !content ||
      (latestVersion.sourceHash && (await sha256Hex(content)) !== latestVersion.sourceHash)
    ) {
      return null;
    }
  }
  return {
    result: {
      path: input.sourcePath,
      outcome: "skipped",
      reason: "unchanged",
      sourceFileVersionId: latestVersion.id,
      storedFileId: latestVersion.storedFileId,
    },
    content,
  };
}

/**
 * Stores one repository file as a new source file version and queues its ingest, unless
 * `skipUnchanged` says the latest version already is this file. The caller has already read
 * the bytes, so this is the part every repository importer shares.
 */
export async function storeRepositorySourceFile(input: {
  organizationId: string;
  projectId: string;
  /** The project path, already normalized. */
  sourcePath: string;
  content: Buffer;
  commitSha: string | null;
  workflowRunId: string | null;
  uploadSurface: string;
  /**
   * `commit` (the default) stores a file again at every new commit; `content` skips it while
   * its bytes are unchanged, whatever the commit, as long as the latest version is the caller's
   * own and its ingest isn't still running from a recent upload (an ingest still running an
   * hour on would otherwise block the file for good).
   */
  skipUnchanged?: "commit" | "content";
  /**
   * The repository's id for the bytes (git's blob id), recorded on the version so a later sync
   * can skip reading an unchanged file; also recorded on an unchanged version that lacks it.
   */
  contentId?: string | null;
  adapter?: FileStorageAdapter;
}): Promise<UploadRepositorySourceFileResult> {
  const adapter = input.adapter;
  const normalizedPath = input.sourcePath;
  const content = input.content;
  const sourceHash = await sha256Hex(content);

  if (input.commitSha) {
    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: normalizedPath,
    });

    const unchanged =
      latestVersion !== null &&
      latestVersion.sourceHash === sourceHash &&
      (input.skipUnchanged === "content"
        ? isReusableForContentSync(latestVersion, input.uploadSurface)
        : latestVersion.commitSha === input.commitSha);
    if (latestVersion && unchanged) {
      if (input.contentId && latestVersion.contentId !== input.contentId) {
        // The same bytes, so the id names them too: the next sync needn't read the file.
        await db
          .update(schema.repositorySourceFileVersions)
          .set({ contentId: input.contentId })
          .where(eq(schema.repositorySourceFileVersions.id, latestVersion.id));
      }
      return {
        path: normalizedPath,
        outcome: "skipped",
        reason: input.skipUnchanged === "content" ? "unchanged" : "unchanged_for_commit",
        sourceFileVersionId: latestVersion.id,
        storedFileId: latestVersion.storedFileId,
      };
    }
  }

  let uploadedFile: Awaited<ReturnType<typeof createStoredFile>> | null = null;

  try {
    const { storedFile, version } = await db.transaction(async (tx) => {
      const storedFile = await createStoredFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        createdByUserId: null,
        role: "source",
        sourceKind: "repository_file",
        filename: sourceFilename(normalizedPath),
        contentType: sourceContentType(normalizedPath),
        content,
        metadata: {
          sourcePath: normalizedPath,
          commitSha: input.commitSha,
          workflowRunId: input.workflowRunId,
          uploadSurface: input.uploadSurface,
        },
        adapter,
        db: tx,
      });
      uploadedFile = storedFile;

      const version = await createRepositorySourceFileVersion({
        storedFile,
        sourcePath: normalizedPath,
        sourceHash,
        contentId: input.contentId ?? null,
        commitSha: input.commitSha,
        workflowRunId: input.workflowRunId,
        uploadSurface: input.uploadSurface,
        db: tx,
      });

      return { storedFile, version };
    });

    await enqueueFileUploadedActivity({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: null,
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: normalizedPath,
      storedFileId: storedFile.id,
      versionId: version.id,
    });

    void enqueueSourceFileIngestAfterUpload({
      organizationId: input.organizationId,
      projectId: input.projectId,
      storedFileId: storedFile.id,
      sourceFileVersionId: version.id,
      sourcePath: normalizedPath,
      sourceHash,
    }).catch((error) => {
      logger.warn(
        {
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourceFileVersionId: version.id,
          error: error instanceof Error ? error.message : String(error),
        },
        "repository source file ingest enqueue failed",
      );
    });

    return {
      path: normalizedPath,
      outcome: "uploaded",
      fileId: storedFile.id,
      sourceFileVersionId: version.id,
    };
  } catch (error) {
    if (uploadedFile) {
      await discardStoredFile(uploadedFile, { adapter });
    }

    logger.error(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        reason: "failed_to_store_source_file",
        err: error,
      },
      "failed to store repository source file",
    );

    return {
      path: normalizedPath,
      outcome: "failed",
      reason: "failed_to_store_source_file",
    };
  }
}
