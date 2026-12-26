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

import { createHash } from "node:crypto";
import path from "node:path";

import { and, eq, inArray } from "drizzle-orm";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { createTranslationJobEventQueue } from "@/workflows/adapters";

import {
  GOOGLE_DRIVE_FILE_IMPORT_CONCURRENCY,
  GOOGLE_DRIVE_UPLOAD_SURFACE,
  GOOGLE_MIME,
} from "./constants";
import {
  downloadGoogleDriveMedia,
  exportGoogleDriveFile,
  getGoogleDriveFile,
  GOOGLE_DRIVE_NEEDS_REAUTHORIZATION,
  isMissingGoogleDriveFile,
  listGoogleDriveChildren,
} from "./drive-api";
import {
  classifyGoogleDriveItem,
  hideGoogleDriveTranslationOutputsOnIngest,
  type GoogleDriveSkipReason,
} from "./file-classification";
import { GOOGLE_DRIVE_MAX_FOLDER_DEPTH, GOOGLE_DRIVE_MAX_IMPORT_FILES } from "./limits";
import { loadGoogleDrivePipesAccessToken } from "./pipes";
import { resolveGoogleDrivePushTargetLocales } from "./push-google-drive-translations";
import { buildGoogleDriveSourcePath } from "./source-path";
import {
  isTargetLocaleFolderName,
  resolveGoogleDriveTranslationOutput,
  stripExtension,
  type GoogleDriveTranslationOutput,
} from "./translation-filename";

const logger = createLogger("import-google-drive-files");

/** The run record names this many files that were left out, and this many that failed. */
const MAX_REPORTED_FILES = 50;

export type GoogleDriveImportFileNote = { name: string; reason: string };

export type ImportGoogleDriveFilesResult = {
  imported: number;
  /** Files that did not change since the last import, and the ones in `skippedFiles`. */
  skipped: number;
  failed: number;
  truncated: number;
  jobsCreated: number;
  jobIds: string[];
  skippedFiles: GoogleDriveImportFileNote[];
  failedFiles: GoogleDriveImportFileNote[];
};

type GoogleDriveSkippedItem = { name: string; reason: GoogleDriveSkipReason };
type GoogleDriveUnavailableItem = { name: string; code: string };

/** A reason the run record can show. Anything unexpected is only logged. */
class GoogleDriveImportFileError extends Error {}

type WalkFile = {
  fileId: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string | null;
  md5Checksum: string | null;
  relativePath: string;
  rootFolderId: string;
  driveId: string | null;
};

function readGoogleDriveConfig(automation: WorkspaceAutomationRecord) {
  const googleDrive = automation.toolConfig.googleDrive;
  if (!googleDrive?.enabled || !googleDrive.workosUserId) {
    throw new Error("google_drive_not_configured");
  }
  if (!googleDrive.folderIds?.length && !googleDrive.fileIds?.length) {
    throw new Error("google_drive_folders_required");
  }
  return googleDrive;
}

async function walkGoogleDriveFolder(input: {
  accessToken: string;
  rootFolderId: string;
  driveId: string | null;
  folderId: string;
  relativePath: string;
  depth: number;
  includeTranslatedFiles: boolean;
  translationOutput: GoogleDriveTranslationOutput;
  targetLocales: readonly string[];
  collected: WalkFile[];
  maxFiles: number;
  hitImportCap: { value: boolean };
  skipped: GoogleDriveSkippedItem[];
  unavailable: GoogleDriveUnavailableItem[];
}): Promise<void> {
  if (input.depth > GOOGLE_DRIVE_MAX_FOLDER_DEPTH) {
    input.skipped.push({ name: input.relativePath, reason: "folder_depth_exceeded" });
    return;
  }
  if (input.collected.length >= input.maxFiles) {
    input.hitImportCap.value = true;
    return;
  }

  let pageToken: string | undefined;
  do {
    if (input.collected.length >= input.maxFiles) {
      input.hitImportCap.value = true;
      return;
    }
    const listResult = await listGoogleDriveChildren({
      accessToken: input.accessToken,
      folderId: input.folderId,
      driveId: input.driveId,
      pageToken,
    });
    if (isErr(listResult)) {
      logger.warn("google_drive_import_list_failed", {
        folderId: input.folderId,
        code: listResult.error.code,
      });
      input.unavailable.push({
        name: input.relativePath || input.folderId,
        code: listResult.error.code,
      });
      return;
    }

    for (const child of listResult.value.files) {
      if (input.collected.length >= input.maxFiles) {
        input.hitImportCap.value = true;
        return;
      }
      const classification = classifyGoogleDriveItem({
        name: child.name,
        mimeType: child.mimeType,
        sizeBytes: child.size,
        folderDepth: input.depth,
        hideTranslationOutputs: !input.includeTranslatedFiles,
        relativePath: input.relativePath,
        translationOutput: input.translationOutput,
        targetLocales: input.targetLocales,
      });

      if (classification.kind === "folder") {
        if (
          !input.includeTranslatedFiles &&
          input.translationOutput === "folder" &&
          isTargetLocaleFolderName(child.name, input.targetLocales)
        ) {
          continue;
        }
        await walkGoogleDriveFolder({
          ...input,
          folderId: child.id,
          relativePath: input.relativePath ? `${input.relativePath}/${child.name}` : child.name,
          depth: input.depth + 1,
        });
        continue;
      }

      if (classification.kind === "skipped") {
        // Translations this app pushed are left out on purpose, so they are not worth a mention.
        if (classification.reason !== "translation_output") {
          input.skipped.push({
            name: input.relativePath ? `${input.relativePath}/${child.name}` : child.name,
            reason: classification.reason,
          });
        }
        continue;
      }

      input.collected.push({
        fileId: child.id,
        name: child.name,
        mimeType: child.mimeType,
        size: child.size,
        modifiedTime: child.modifiedTime,
        md5Checksum: child.md5Checksum,
        relativePath: input.relativePath,
        rootFolderId: input.rootFolderId,
        driveId: input.driveId,
      });
    }

    pageToken = listResult.value.nextPageToken ?? undefined;
  } while (pageToken);
}

async function loadIngestBuffer(input: {
  accessToken: string;
  file: WalkFile;
  hideTranslationOutputs: boolean;
  translationOutput: GoogleDriveTranslationOutput;
  targetLocales: readonly string[];
}): Promise<
  | { kind: "ready"; buffer: Buffer; fileName: string; contentType: string; format: string }
  | { kind: "skipped"; reason: GoogleDriveSkipReason }
> {
  const metaResult = await getGoogleDriveFile({
    accessToken: input.accessToken,
    fileId: input.file.fileId,
  });
  if (isErr(metaResult)) {
    throw new GoogleDriveImportFileError(metaResult.error.code);
  }

  const classification = classifyGoogleDriveItem({
    name: input.file.name,
    mimeType: input.file.mimeType,
    sizeBytes: input.file.size,
    hideTranslationOutputs: input.hideTranslationOutputs,
    relativePath: input.file.relativePath,
    translationOutput: input.translationOutput,
    targetLocales: input.targetLocales,
  });
  if (classification.kind === "skipped") {
    return classification;
  }
  if (classification.kind !== "supported") {
    throw new GoogleDriveImportFileError("google_drive_api_error");
  }

  if (classification.exportMimeType) {
    const exported = await exportGoogleDriveFile({
      accessToken: input.accessToken,
      fileId: input.file.fileId,
      exportMimeType: classification.exportMimeType,
      exportLinks: metaResult.value.exportLinks,
    });
    if (isErr(exported)) {
      throw new GoogleDriveImportFileError(exported.error.code);
    }
    const { base } = stripExtension(input.file.name);
    const fileName = `${base}${classification.ingestExtension}`;
    return {
      kind: "ready",
      buffer: exported.value,
      fileName,
      contentType: classification.exportMimeType,
      format: classification.ingestFormat,
    };
  }

  const download = await downloadGoogleDriveMedia({
    accessToken: input.accessToken,
    fileId: input.file.fileId,
  });
  if (isErr(download)) {
    throw new GoogleDriveImportFileError(download.error.code);
  }
  let fileName = input.file.name;
  if (
    classification.ingestExtension &&
    path.extname(fileName).toLowerCase() !== classification.ingestExtension
  ) {
    const { base } = stripExtension(fileName);
    fileName = `${base}${classification.ingestExtension}`;
  }
  return {
    kind: "ready",
    buffer: download.value,
    fileName,
    contentType: input.file.mimeType,
    format: classification.ingestFormat,
  };
}

function readProjectTargetLocales(project: { targetLocales: unknown }) {
  return Array.isArray(project.targetLocales)
    ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
    : [];
}

/**
 * Lists the Drive files an automation's folders and files resolve to, without downloading them.
 * The importer and the change trigger share it so both see the same selection.
 */
async function collectGoogleDriveFiles(input: {
  organizationId: string;
  accessToken: string;
  folderIds: readonly string[];
  fileIds: readonly string[];
  includeTranslatedFiles: boolean;
  translationOutput: GoogleDriveTranslationOutput;
  targetLocales: readonly string[];
}): Promise<{
  files: WalkFile[];
  skipped: GoogleDriveSkippedItem[];
  /** Selected items that are gone from Drive or no longer shared, which only a person can fix. */
  missing: string[];
  unavailable: GoogleDriveUnavailableItem[];
  truncated: boolean;
}> {
  const { accessToken, includeTranslatedFiles, translationOutput, targetLocales } = input;
  const folders =
    input.folderIds.length > 0
      ? await db
          .select()
          .from(schema.googleDriveFolders)
          .where(
            and(
              eq(schema.googleDriveFolders.organizationId, input.organizationId),
              inArray(schema.googleDriveFolders.id, [...input.folderIds]),
            ),
          )
      : [];

  const toImport: WalkFile[] = [];
  const skipped: GoogleDriveSkippedItem[] = [];
  const missing: string[] = [];
  const unavailable: GoogleDriveUnavailableItem[] = [];
  const hitImportCap = { value: false };

  async function collectDriveItem(inputItem: {
    fileId: string;
    label: string;
    driveId: string | null;
    relativePath: string;
    rootFolderId: string;
  }): Promise<void> {
    if (toImport.length >= GOOGLE_DRIVE_MAX_IMPORT_FILES) {
      return;
    }
    if (toImport.some((file) => file.fileId === inputItem.fileId)) {
      return;
    }
    const metaResult = await getGoogleDriveFile({
      accessToken,
      fileId: inputItem.fileId === "root" ? "root" : inputItem.fileId,
    });
    if (isMissingGoogleDriveFile(metaResult)) {
      missing.push(inputItem.label);
      return;
    }
    if (isErr(metaResult)) {
      unavailable.push({ name: inputItem.label, code: metaResult.error.code });
      logger.warn("google_drive_import_item_unavailable", {
        fileId: inputItem.fileId,
        code: metaResult.error.code,
      });
      return;
    }

    if (metaResult.value.mimeType === GOOGLE_MIME.folder) {
      await walkGoogleDriveFolder({
        accessToken,
        rootFolderId: inputItem.rootFolderId,
        driveId: inputItem.driveId ?? metaResult.value.driveId,
        folderId: inputItem.fileId,
        relativePath: inputItem.relativePath,
        depth: 0,
        includeTranslatedFiles,
        translationOutput,
        targetLocales,
        collected: toImport,
        maxFiles: GOOGLE_DRIVE_MAX_IMPORT_FILES,
        hitImportCap,
        skipped,
        unavailable,
      });
      return;
    }

    toImport.push({
      fileId: metaResult.value.id,
      name: metaResult.value.name,
      mimeType: metaResult.value.mimeType,
      size: metaResult.value.size,
      modifiedTime: metaResult.value.modifiedTime,
      md5Checksum: metaResult.value.md5Checksum,
      relativePath: inputItem.relativePath,
      rootFolderId: metaResult.value.parents[0] ?? inputItem.rootFolderId,
      driveId: inputItem.driveId ?? metaResult.value.driveId,
    });
  }

  for (const folder of folders) {
    await collectDriveItem({
      fileId: folder.folderId,
      label: folder.name,
      driveId: folder.driveId,
      relativePath: "",
      rootFolderId: folder.folderId,
    });
  }

  for (const fileId of input.fileIds) {
    await collectDriveItem({
      fileId,
      label: fileId,
      driveId: null,
      relativePath: "",
      rootFolderId: fileId,
    });
  }

  return { files: toImport, skipped, missing, unavailable, truncated: hitImportCap.value };
}

function hasLostAccess(items: readonly GoogleDriveUnavailableItem[]) {
  return items.some((item) => item.code === GOOGLE_DRIVE_NEEDS_REAUTHORIZATION.code);
}

export type GoogleDriveSelectionFingerprintError = {
  code:
    | "google_drive_not_configured"
    | "google_drive_folders_required"
    | "project_not_found"
    | "google_drive_native_project_required"
    | "google_drive_token_unavailable"
    | "google_drive_access_lost"
    | "google_drive_selection_unreadable";
};

/**
 * A hash of every file the automation would import, by id, modified time and checksum. It
 * changes when a file is added, removed, renamed into place or edited. Translation outputs are
 * always left out, so pushing translations back into the same folders never counts as a change.
 */
export async function computeGoogleDriveSelectionFingerprint(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
}): Promise<
  Result<
    { fingerprint: string; fileCount: number; missingCount: number },
    GoogleDriveSelectionFingerprintError
  >
> {
  const googleDrive = input.automation.toolConfig.googleDrive;
  if (!googleDrive?.enabled || !googleDrive.workosUserId) {
    return err({ code: "google_drive_not_configured" });
  }
  if (!googleDrive.folderIds?.length && !googleDrive.fileIds?.length) {
    return err({ code: "google_drive_folders_required" });
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    return err({ code: "project_not_found" });
  }
  const [project] = await db
    .select({ source: schema.projects.source, targetLocales: schema.projects.targetLocales })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project || project.source !== "native") {
    return err({ code: "google_drive_native_project_required" });
  }

  const tokenResult = await loadGoogleDrivePipesAccessToken({
    localOrganizationId: input.organizationId,
    workosUserId: googleDrive.workosUserId,
  });
  if (isErr(tokenResult)) {
    return err({
      code:
        tokenResult.error.code === "google_drive_pipes_unavailable"
          ? "google_drive_token_unavailable"
          : "google_drive_access_lost",
    });
  }

  const collection = await collectGoogleDriveFiles({
    organizationId: input.organizationId,
    accessToken: tokenResult.value,
    folderIds: googleDrive.folderIds,
    fileIds: googleDrive.fileIds ?? [],
    includeTranslatedFiles: false,
    translationOutput: resolveGoogleDriveTranslationOutput(googleDrive.translationOutput),
    targetLocales: resolveGoogleDrivePushTargetLocales(
      input.automation,
      readProjectTargetLocales(project),
    ),
  });
  // A partial listing would look like a change and start a run for files that did not move.
  if (hasLostAccess(collection.unavailable)) {
    return err({ code: "google_drive_access_lost" });
  }
  if (collection.unavailable.length > 0) {
    return err({ code: "google_drive_selection_unreadable" });
  }

  return ok({
    // A selected item that went missing starts one run, which names it.
    fingerprint: fingerprintGoogleDriveFiles([
      ...collection.files,
      ...collection.missing.map((name) => ({
        fileId: `missing:${name}`,
        modifiedTime: null,
        md5Checksum: null,
      })),
    ]),
    fileCount: collection.files.length,
    missingCount: collection.missing.length,
  });
}

export function fingerprintGoogleDriveFiles(
  files: readonly Pick<WalkFile, "fileId" | "modifiedTime" | "md5Checksum">[],
) {
  const lines = files
    .map((file) => `${file.fileId}:${file.modifiedTime ?? ""}:${file.md5Checksum ?? ""}`)
    .sort();
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

export async function runImportGoogleDriveFiles(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  workflowRunId?: string;
}): Promise<ImportGoogleDriveFilesResult> {
  const config = readGoogleDriveConfig(input.automation);
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("project_not_found");
  }
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project || project.source !== "native") {
    throw new Error("google_drive_native_project_required");
  }

  const tokenResult = await loadGoogleDrivePipesAccessToken({
    localOrganizationId: input.organizationId,
    workosUserId: config.workosUserId!,
  });
  if (isErr(tokenResult)) {
    throw new Error(tokenResult.error.message);
  }
  const accessToken = tokenResult.value;

  const translationOutput = resolveGoogleDriveTranslationOutput(config.translationOutput);
  const includeTranslatedFiles = config.includeTranslatedFiles ?? false;
  const explicitFileIds = new Set(config.fileIds ?? []);
  const targetLocales = resolveGoogleDrivePushTargetLocales(
    input.automation,
    readProjectTargetLocales(project),
  );
  const collection = await collectGoogleDriveFiles({
    organizationId: input.organizationId,
    accessToken,
    folderIds: config.folderIds,
    fileIds: config.fileIds ?? [],
    includeTranslatedFiles,
    translationOutput,
    targetLocales,
  });
  if (hasLostAccess(collection.unavailable)) {
    throw new Error(GOOGLE_DRIVE_NEEDS_REAUTHORIZATION.message);
  }

  let imported = 0;
  let unchanged = 0;
  const jobIds: string[] = [];
  const skippedFiles: GoogleDriveImportFileNote[] = [...collection.skipped];
  const failedFiles: GoogleDriveImportFileNote[] = [
    ...collection.missing.map((name) => ({ name, reason: "missing_in_google_drive" })),
    ...collection.unavailable.map(({ name, code }) => ({ name, reason: code })),
  ];
  const paths = await loadGoogleDriveSourcePaths({
    automationId: input.automation.id,
    projectId: project.id,
    files: collection.files,
  });

  await mapWithConcurrency(collection.files, GOOGLE_DRIVE_FILE_IMPORT_CONCURRENCY, async (file) => {
    const name = file.relativePath ? `${file.relativePath}/${file.name}` : file.name;
    try {
      const existing = paths.lastImportOf(file.fileId);
      if (existing && isUnchangedGoogleAppFile(file, existing)) {
        unchanged += 1;
        return;
      }

      const ingestPayload = await loadIngestBuffer({
        accessToken,
        file,
        hideTranslationOutputs: hideGoogleDriveTranslationOutputsOnIngest({
          explicitlySelected: explicitFileIds.has(file.fileId),
          includeTranslatedFiles,
        }),
        translationOutput,
        targetLocales,
      });
      if (ingestPayload.kind === "skipped") {
        skippedFiles.push({ name, reason: ingestPayload.reason });
        return;
      }

      const contentHash = createHash("sha256").update(ingestPayload.buffer).digest("hex");
      if (existing?.sourceContentHash === contentHash) {
        unchanged += 1;
        return;
      }

      const sourcePath = paths.claim(file, ingestPayload.fileName);
      const uploadResult = await uploadSourceFile({
        organizationId: input.organizationId,
        project,
        file: {
          filename: path.posix.basename(sourcePath),
          contentType: ingestPayload.contentType,
          content: ingestPayload.buffer,
        },
        sourcePath,
        sourceHash: contentHash,
        workflowRunId: input.workflowRunId ?? null,
        uploadSurface: GOOGLE_DRIVE_UPLOAD_SURFACE,
        format: ingestPayload.format,
      });
      if (isErr(uploadResult) || uploadResult.value.destination !== "native") {
        throw new GoogleDriveImportFileError("source_upload_failed");
      }

      const ingest = await waitForSourceFileVersionIngest({
        organizationId: input.organizationId,
        sourceFileVersionId: uploadResult.value.file.sourceFileVersionId,
      });
      // "skipped": a newer version of the file took over, and it gets its own job.
      if (ingest === "failed" || ingest === "timeout") {
        throw new GoogleDriveImportFileError(
          ingest === "failed" ? "source_file_unreadable" : "source_import_timed_out",
        );
      }

      if (ingest === "ingested") {
        const jobId = await createDriveTranslationJob({
          automation: input.automation,
          organizationId: input.organizationId,
          project,
          sourceFileId: uploadResult.value.file.id,
          targetLocales,
        });
        if (jobId) {
          jobIds.push(jobId);
        }
      }

      const synced = {
        projectId: project.id,
        folderId: file.rootFolderId,
        mimeType: file.mimeType,
        ingestFormat: ingestPayload.format,
        sourcePath,
        md5Checksum: file.md5Checksum,
        modifiedTime: file.modifiedTime ? new Date(file.modifiedTime) : null,
        sourceContentHash: contentHash,
        status: "active" as const,
        skipReason: null,
        lastImportedAt: new Date(),
      };
      await db
        .insert(schema.googleDriveFileSyncStates)
        .values({
          organizationId: input.organizationId,
          automationId: input.automation.id,
          driveFileId: file.fileId,
          ...synced,
        })
        .onConflictDoUpdate({
          target: [
            schema.googleDriveFileSyncStates.automationId,
            schema.googleDriveFileSyncStates.driveFileId,
          ],
          set: { ...synced, updatedAt: new Date() },
        });
      await retireReplacedGoogleDriveFiles(paths.replacedBy(file.fileId, sourcePath));

      imported += 1;
    } catch (error) {
      failedFiles.push({
        name,
        reason: error instanceof GoogleDriveImportFileError ? error.message : "import_failed",
      });
      logger.warn("google_drive_import_file_failed", {
        driveFileId: file.fileId,
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  });

  return {
    imported,
    skipped: unchanged + skippedFiles.length,
    failed: failedFiles.length,
    truncated: collection.truncated ? 1 : 0,
    jobsCreated: jobIds.length,
    jobIds,
    skippedFiles: skippedFiles.slice(0, MAX_REPORTED_FILES),
    failedFiles: failedFiles.slice(0, MAX_REPORTED_FILES),
  };
}

type GoogleDriveSyncState = typeof schema.googleDriveFileSyncStates.$inferSelect;

/**
 * Google exports a Doc, Sheet or Slides file with different bytes each time, so only its modified
 * time says whether it changed.
 */
function isUnchangedGoogleAppFile(file: WalkFile, existing: GoogleDriveSyncState) {
  return (
    file.mimeType.startsWith("application/vnd.google-apps.") &&
    file.modifiedTime !== null &&
    existing.modifiedTime?.getTime() === new Date(file.modifiedTime).getTime()
  );
}

/**
 * Decides where each Drive file lives in the project. A file keeps its path when someone renames
 * or moves it in Drive, so its translations stay with it. Drive allows two files with the same
 * name in one folder; the second one gets a number. A file whose path belonged to a Drive file
 * that is gone takes that path over, as when a document is deleted and uploaded again.
 */
async function loadGoogleDriveSourcePaths(input: {
  automationId: string;
  projectId: string;
  files: readonly WalkFile[];
}) {
  const states = (
    await db
      .select()
      .from(schema.googleDriveFileSyncStates)
      .where(eq(schema.googleDriveFileSyncStates.automationId, input.automationId))
  ).filter((state) => state.projectId === input.projectId);
  const stateByFileId = new Map(states.map((state) => [state.driveFileId, state]));
  const ownerByPath = new Map<string, string>();
  for (const file of input.files) {
    const state = stateByFileId.get(file.fileId);
    if (state && !ownerByPath.has(state.sourcePath)) {
      ownerByPath.set(state.sourcePath, file.fileId);
    }
  }

  return {
    /** What was imported last, unless another file has taken the file's place since. */
    lastImportOf(fileId: string) {
      const state = stateByFileId.get(fileId);
      return state?.status === "active" ? state : undefined;
    },
    claim(file: WalkFile, fileName: string): string {
      const known = stateByFileId.get(file.fileId)?.sourcePath;
      const { base, ext } = stripExtension(fileName);
      if (
        known &&
        ownerByPath.get(known) === file.fileId &&
        path.posix.extname(known).toLowerCase() === ext.toLowerCase()
      ) {
        return known;
      }
      for (let copy = 1; ; copy += 1) {
        const candidate = buildGoogleDriveSourcePath({
          rootFolderId: file.rootFolderId,
          relativePath: file.relativePath,
          fileName: copy === 1 ? fileName : `${base} (${copy})${ext}`,
        });
        const owner = ownerByPath.get(candidate);
        if (!owner || owner === file.fileId) {
          ownerByPath.set(candidate, file.fileId);
          return candidate;
        }
      }
    },
    replacedBy: (fileId: string, sourcePath: string) =>
      states
        .filter((state) => state.sourcePath === sourcePath && state.driveFileId !== fileId)
        .map((state) => state.id),
  };
}

/** Stops pushes for Drive files whose place in the project another file took. */
async function retireReplacedGoogleDriveFiles(stateIds: string[]) {
  if (stateIds.length === 0) {
    return;
  }
  await db
    .update(schema.googleDriveFileSyncStates)
    .set({ status: "skipped", skipReason: "replaced_in_google_drive" })
    .where(inArray(schema.googleDriveFileSyncStates.id, stateIds));
}

/** Opens the file's translation job when the automation asks for one, and starts it if it says so. */
async function createDriveTranslationJob(input: {
  automation: WorkspaceAutomationRecord;
  organizationId: string;
  project: typeof schema.projects.$inferSelect;
  sourceFileId: string;
  targetLocales: readonly string[];
}): Promise<string | null> {
  const { toolConfig } = input.automation;
  const sourceLocale = input.project.sourceLocale?.trim() || "en";
  const jobConfig = toolConfig.createNativeTmsJob;
  const jobLocales =
    jobConfig?.useProjectTargetLocales === false && jobConfig.targetLocales.length > 0
      ? new Set(jobConfig.targetLocales.map((locale) => locale.toLowerCase()))
      : null;
  const targetLocales = input.targetLocales.filter(
    (locale) =>
      locale.toLowerCase() !== sourceLocale.toLowerCase() &&
      (!jobLocales || jobLocales.has(locale.toLowerCase())),
  );
  if (!jobConfig?.enabled || targetLocales.length === 0) {
    return null;
  }

  const job = await createFileTranslationJob({
    organizationId: input.organizationId,
    projectId: input.project.id,
    sourceFileId: input.sourceFileId,
    sourceLocale,
    targetLocales,
  });
  if (!job.ok) {
    throw new GoogleDriveImportFileError(job.code);
  }
  if (toolConfig.assignTranslateWithAgent?.enabled) {
    const started = await enqueueExistingFileTranslationJob({
      organizationId: input.organizationId,
      jobId: job.jobId,
      jobQueue: createTranslationJobEventQueue(),
    });
    // The job stays open for a person to start. Failing the file would add a second job next time.
    if (!started.ok) {
      logger.warn("google_drive_import_job_not_started", {
        jobId: job.jobId,
        code: started.code,
      });
    }
  }
  return job.jobId;
}
