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

import { db, schema } from "@/lib/database/client";
import { getStoredFileContent } from "@/lib/file-storage/records";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import { importCatBilingualRows } from "@/lib/projects/content-editor/content-editor-bilingual-import-apply";
import {
  inferCatBilingualFormat,
  maxCatFilteredExportSegments,
} from "@/lib/projects/content-editor/content-editor-filtered-export";
import { isTranslationFileCompatible } from "@/lib/projects/files/bilingual-file-inspection";
import type {
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { getRepositorySourceFileByPath } from "@/lib/projects/translations/project-translation-service";
import {
  inferSupportedFileTranslationFileFormat,
  inferSupportedOfficeTranslationFileFormat,
} from "@/lib/translation/file-formats";
import type { TranslationFileImportQueue } from "@/lib/workflow/types";

type StoredFileRecord = typeof schema.storedFiles.$inferSelect;

/** An expected import failure, with the HTTP status the caller answers with. */
export type ProjectFileImportError = {
  status: 400 | 404 | 409 | 503;
  code: string;
  message: string;
};

type ProjectFileImportInput = {
  organizationId: string;
  projectId: string;
  userId: string;
  targetLocales: readonly string[];
  sourcePath: string;
  locale: string;
  branch?: string | null;
  /** What the import may do for this person: see `effectiveTranslationImportStatus`. */
  status: TranslationImportStatus;
  protections: TranslationImportProtections;
  /** The uploaded translation file, which go-svc stored. */
  storedFile: StoredFileRecord;
};

function failure(
  status: ProjectFileImportError["status"],
  code: string,
  message: string,
): Result<never, ProjectFileImportError> {
  return err({ status, code, message });
}

/** Loads a stored file go-svc wrote for this project's import. */
export async function loadProjectImportStoredFile(input: {
  organizationId: string;
  projectId: string;
  storedFileId: string;
}): Promise<StoredFileRecord | null> {
  const [file] = await db
    .select()
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, input.storedFileId),
        eq(schema.storedFiles.organizationId, input.organizationId),
        eq(schema.storedFiles.projectId, input.projectId),
      ),
    )
    .limit(1);
  return file ?? null;
}

async function writableImportBranch(
  input: ProjectFileImportInput,
): Promise<Result<string, ProjectFileImportError>> {
  await projectBranchService.ensureDefaultBranch({
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: input.userId,
  });
  const writable = await projectBranchService.assertWritable({
    projectId: input.projectId,
    branchName: input.branch ?? undefined,
  });
  if (!writable.ok) {
    return writable.error === "protected_branch"
      ? failure(409, "protected_branch", "This branch is protected.")
      : failure(404, "branch_not_found", "Branch not found.");
  }
  return ok(writable.value);
}

export type QueuedTranslationFileImport = {
  id: string;
  status: "queued";
  sourcePath: string;
  locale: string;
  importStatus: TranslationImportStatus;
};

/**
 * Checks a translation file against its source file and queues its import. The stored file
 * is the import: the workflow records its progress on it.
 */
export async function queueTranslationFileImport(
  input: ProjectFileImportInput & { queue: TranslationFileImportQueue },
): Promise<Result<QueuedTranslationFileImport, ProjectFileImportError>> {
  const importStatus = input.status;
  if (!isTranslationFileCompatible(input.storedFile.filename, input.sourcePath)) {
    return failure(
      400,
      "translation_file_format_mismatch",
      "Upload a file in the source file's format, or an XLIFF file.",
    );
  }
  if (
    !inferSupportedFileTranslationFileFormat(input.sourcePath) &&
    !inferSupportedOfficeTranslationFileFormat(input.sourcePath)
  ) {
    return failure(400, "unsupported_translation_source_file", "Unsupported source file");
  }
  if (!input.targetLocales.includes(input.locale)) {
    return failure(400, "invalid_target_locale", "Locale is not a target locale of this project.");
  }
  const branch = await writableImportBranch(input);
  if (!branch.ok) return branch;

  const sourceFile = await getRepositorySourceFileByPath({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    branchName: branch.value,
  });
  if (!sourceFile) {
    return failure(404, "source_file_not_found", "Source file not found");
  }

  // go-svc recorded the status the person asked for; the import reads back the one it runs with.
  await db
    .update(schema.storedFiles)
    .set({
      metadata: sql`coalesce(${schema.storedFiles.metadata}, '{}'::jsonb) || ${JSON.stringify({ importStatus })}::jsonb`,
    })
    .where(
      and(
        eq(schema.storedFiles.id, input.storedFile.id),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    );

  await input.queue.enqueue({
    organizationId: input.organizationId,
    projectId: input.projectId,
    storedFileId: input.storedFile.id,
    sourcePath: input.sourcePath,
    targetLocale: input.locale,
    actorUserId: input.userId,
    branchName: branch.value,
    importStatus,
    translationFilename: input.storedFile.filename,
    protections: input.protections,
  });
  return ok({
    id: input.storedFile.id,
    status: "queued",
    sourcePath: input.sourcePath,
    locale: input.locale,
    importStatus,
  });
}

/** Imports a bilingual file exported from the Content Editor into one locale. */
export async function importBilingualFile(
  input: ProjectFileImportInput,
): Promise<Result<Awaited<ReturnType<typeof importCatBilingualRows>>, ProjectFileImportError>> {
  if (!input.targetLocales.includes(input.locale)) {
    return failure(400, "invalid_target_locale", "Locale is not a target locale of this project.");
  }
  const branch = await writableImportBranch(input);
  if (!branch.ok) return branch;

  if (!isContentEditorAllFilesSourcePath(input.sourcePath)) {
    const sourceFile = await getRepositorySourceFileByPath({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      branchName: input.branch ?? undefined,
    });
    if (!sourceFile) {
      return failure(404, "source_file_not_found", "Source file not found");
    }
  }

  const filename = input.storedFile.filename;
  const format = inferCatBilingualFormat(filename);
  if (!format) {
    return failure(
      400,
      "unsupported_bilingual_format",
      "Upload a CSV, TMX, XLF, XLIFF, or XLSX file exported from the Content Editor.",
    );
  }

  const { content } = await getStoredFileContent({
    organizationId: input.organizationId,
    projectId: input.projectId,
    fileId: input.storedFile.id,
  });
  let rows;
  try {
    const parsed = await createGoSvcServerClient().editorExport.parseFiltered({
      format,
      filename,
      body: new Uint8Array(content),
    });
    rows = parsed.rows;
  } catch (error) {
    if (error instanceof GoSvcClientError && error.status === 400) {
      return failure(
        400,
        "invalid_bilingual_file",
        error.message || "The bilingual file could not be parsed.",
      );
    }
    return failure(
      503,
      "bilingual_parse_unavailable",
      "The bilingual import service is unavailable.",
    );
  }

  if (rows.length === 0) {
    return failure(400, "empty_bilingual_file", "The bilingual file does not contain any strings.");
  }
  if (rows.length > maxCatFilteredExportSegments) {
    return failure(
      400,
      "too_many_bilingual_rows",
      "The bilingual file has more than 5,000 strings.",
    );
  }

  try {
    return ok(
      await importCatBilingualRows({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        targetLocale: input.locale,
        rows,
        actorUserId: input.userId,
        branchName: input.branch ?? undefined,
        status: input.status,
        protections: input.protections,
      }),
    );
  } catch (error) {
    const message =
      error instanceof Error && error.message === "too many rows"
        ? "The bilingual file has more than 5,000 strings."
        : "Failed to import bilingual translations.";
    return failure(400, "bilingual_import_failed", message);
  }
}
