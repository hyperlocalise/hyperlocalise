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
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { uploadProjectFile } from "@/lib/projects/files/project-upload-client";

import type {
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";

import type { ContentEditorFilteredExportRow } from "./content-editor-filtered-export";

export type CatBilingualImportCounts = {
  matched: number;
  imported: number;
  /** Rows whose text matched the current translation, left as they were. */
  unchanged: number;
  skipped: number;
  files: number;
  /**
   * Rows skipped because their inline tags differ from the source text's, counted in `skipped`:
   * the downloaded file would have shown the source instead.
   */
  tagMismatch: number;
  /** The first of those rows' keys, at most `maxReportedImportKeys`. */
  tagMismatchKeys: string[];
  /** Rows skipped because their string is hidden, counted in `skipped`. */
  hidden?: number;
  /** Rows skipped because their string is locked in this language, counted in `skipped`. */
  locked?: number;
  /** Rows skipped because their text equals the source text, counted in `skipped`. */
  equalToSource?: number;
  /** Rows that would have replaced an approved translation, counted in `skipped`. */
  keptApproved?: number;
  /** Rows whose text fails a QA check the project makes must fix, counted in `skipped`. */
  qaMustFix?: number;
  /** The first of those rows' keys, at most `maxReportedImportKeys`. */
  qaMustFixKeys?: string[];
};

/** How many keys an import result lists for each reason it names skipped rows for. */
export const maxReportedImportKeys = 20;

/** Imports a bilingual file with the approval choice and protections the person picked. */
export type CatBilingualImportHandler = (
  file: File,
  status: TranslationImportStatus,
  protections?: TranslationImportProtections,
) => Promise<CatBilingualImportCounts>;

export function localesMatch(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function groupCatBilingualImportEntries(input: {
  rows: readonly ContentEditorFilteredExportRow[];
  sourcePath: string;
  targetLocale: string;
}): { entriesByPath: Map<string, Record<string, string>>; skipped: number } {
  const allFiles = isContentEditorAllFilesSourcePath(input.sourcePath);
  const fallbackPath = allFiles ? "" : input.sourcePath.trim();
  const entriesByPath = new Map<string, Record<string, string>>();
  let skipped = 0;

  for (const row of input.rows) {
    const key = row.key.trim();
    const target = row.targetText;
    if (!key || !target.trim()) {
      skipped += 1;
      continue;
    }
    if (row.targetLocale.trim() && !localesMatch(row.targetLocale, input.targetLocale)) {
      skipped += 1;
      continue;
    }
    const sourcePath = row.sourcePath?.trim() || fallbackPath;
    if (!sourcePath) {
      skipped += 1;
      continue;
    }
    if (!allFiles && sourcePath !== fallbackPath) {
      skipped += 1;
      continue;
    }
    const entries = entriesByPath.get(sourcePath) ?? {};
    entries[key] = target;
    entriesByPath.set(sourcePath, entries);
  }

  return { entriesByPath, skipped };
}

/** Uploads a bilingual file through go-svc and imports it into one locale. */
export async function postCatBilingualImport(
  client: Pick<GoSvcClient, "project" | "storedFile">,
  input: {
    organizationSlug: string;
    projectId: string;
    sourcePath: string;
    locale: string;
    file: File;
    fallbackMessage: string;
    /** Native version branch; omit for the default branch. */
    branch?: string | null;
    /** What the import does with each row; rows wait for review when omitted. */
    status?: TranslationImportStatus;
    protections?: TranslationImportProtections;
  },
  fetchImpl?: typeof fetch,
): Promise<CatBilingualImportCounts> {
  const uploadId = await uploadProjectFile(
    client,
    {
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      purpose: "bilingual_import",
      file: input.file,
      fallbackMessage: input.fallbackMessage,
    },
    fetchImpl,
  );
  const body = await client.project.importBilingual<unknown>(
    input.organizationSlug,
    input.projectId,
    {
      uploadId,
      sourcePath: input.sourcePath,
      locale: input.locale,
      ...(input.status ? { status: input.status } : {}),
      ...input.protections,
      branch: input.branch?.trim() || null,
    },
  );
  if (!isCatBilingualImportCounts(body?.import)) {
    throw new Error(input.fallbackMessage);
  }
  const counts = body.import;
  return {
    ...counts,
    unchanged: typeof counts.unchanged === "number" ? counts.unchanged : 0,
    tagMismatch: typeof counts.tagMismatch === "number" ? counts.tagMismatch : 0,
    tagMismatchKeys: reportedKeys(counts.tagMismatchKeys),
    ...(counts.qaMustFixKeys ? { qaMustFixKeys: reportedKeys(counts.qaMustFixKeys) } : {}),
  };
}

function reportedKeys(keys: unknown): string[] {
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string") : [];
}

function isCatBilingualImportCounts(value: unknown): value is CatBilingualImportCounts {
  if (!value || typeof value !== "object") {
    return false;
  }
  const counts = value as CatBilingualImportCounts;
  return (
    typeof counts.matched === "number" &&
    typeof counts.imported === "number" &&
    typeof counts.skipped === "number" &&
    typeof counts.files === "number"
  );
}
