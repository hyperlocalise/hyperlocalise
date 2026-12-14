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
import { readApiResponseError } from "@/lib/api-error";
import { setProjectUploadFile } from "@/lib/projects/files/staged-upload-client";

import {
  setTranslationImportProtectionFields,
  type TranslationImportProtections,
  type TranslationImportStatus,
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
  /** The first of those rows' keys, at most `maxReportedTagMismatchKeys`. */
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
};

/** How many tag-mismatched keys an import result lists. */
export const maxReportedTagMismatchKeys = 20;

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

export function catBilingualImportApiPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/bilingual/import`;
}

export async function postCatBilingualImport(input: {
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
}): Promise<CatBilingualImportCounts> {
  const form = new FormData();
  form.set("sourcePath", input.sourcePath);
  form.set("locale", input.locale);
  if (input.status) {
    form.set("status", input.status);
  }
  setTranslationImportProtectionFields(form, input.protections);
  await setProjectUploadFile(form, {
    organizationSlug: input.organizationSlug,
    projectId: input.projectId,
    file: input.file,
    fallbackMessage: input.fallbackMessage,
  });
  const branch = input.branch?.trim();
  if (branch) {
    form.set("branch", branch);
  }

  const response = await fetch(catBilingualImportApiPath(input.organizationSlug, input.projectId), {
    method: "POST",
    body: form,
  });
  if (!response.ok) {
    throw await readApiResponseError(response, input.fallbackMessage);
  }

  const body: unknown = await response.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    !("import" in body) ||
    !isCatBilingualImportCounts((body as { import: unknown }).import)
  ) {
    throw new Error(input.fallbackMessage);
  }
  const counts = (body as { import: CatBilingualImportCounts }).import;
  return {
    ...counts,
    unchanged: typeof counts.unchanged === "number" ? counts.unchanged : 0,
    tagMismatch: typeof counts.tagMismatch === "number" ? counts.tagMismatch : 0,
    tagMismatchKeys: Array.isArray(counts.tagMismatchKeys)
      ? counts.tagMismatchKeys.filter((key): key is string => typeof key === "string")
      : [],
  };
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
