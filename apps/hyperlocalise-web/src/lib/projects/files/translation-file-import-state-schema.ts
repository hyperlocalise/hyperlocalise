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
import { z } from "zod";

/**
 * What a translation import does: `approve_changed` approves only rows whose text differs from
 * the current translation, `approved` approves every row, and `needs_review` puts changed rows
 * in review. Rows the file did not change keep their status unless every row is approved.
 */
export const translationImportStatusSchema = z.enum([
  "approve_changed",
  "approved",
  "needs_review",
]);

/**
 * The choice an import starts with when none is given: changed rows go to review. Approving on
 * import is opt-in, and only for people who may approve (`reviews:approve`).
 */
export const defaultTranslationImportStatus: TranslationImportStatus = "needs_review";

/** What an import may replace. Both are off unless the person turns them on. */
export type TranslationImportProtections = {
  /** Import rows whose text equals the source text. */
  allowEqualToSource: boolean;
  /** Replace translations that are already approved. */
  overwriteApproved: boolean;
};

export const defaultTranslationImportProtections: TranslationImportProtections = {
  allowEqualToSource: false,
  overwriteApproved: false,
};

/** Whether an import status approves rows. */
export function isApprovingTranslationImportStatus(status: TranslationImportStatus): boolean {
  return status !== "needs_review";
}

export type TranslationImportStatus = z.infer<typeof translationImportStatusSchema>;

/** Why an import left a row out, by the name of its count. */
export const translationImportSkipReasons = [
  "keptApproved",
  "equalToSource",
  "hidden",
  "locked",
  "qaMustFix",
  "empty",
  "unmatched",
] as const;

export type TranslationImportSkipReason = (typeof translationImportSkipReasons)[number];

/** Keys an import lists for each reason; the counts say how many there were. */
export const MAX_SKIPPED_IMPORT_KEYS = 100;

/** Characters kept of a listed key. In some formats a key is a whole paragraph of source text. */
export const MAX_SKIPPED_IMPORT_KEY_LENGTH = 200;

export function shortSkippedImportKey(key: string): string {
  if (key.length <= MAX_SKIPPED_IMPORT_KEY_LENGTH) return key;
  // Half an emoji at the cut could not be stored as JSON.
  return `${key.slice(0, MAX_SKIPPED_IMPORT_KEY_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

const skippedImportKeysSchema = z.partialRecord(
  z.enum(translationImportSkipReasons),
  z.array(z.string()),
);

export type SkippedImportKeys = z.infer<typeof skippedImportKeysSchema>;

/**
 * Where a translation file import stands. It is kept on the uploaded file's metadata under
 * `translationImport`, so the Files page can show progress and a result without a new table.
 */
export const translationFileImportStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("queued") }),
  z.object({ status: z.literal("waiting_for_source") }),
  z.object({ status: z.literal("importing") }),
  z.object({
    status: z.literal("imported"),
    imported: z.number().int().nonnegative(),
    /** Rows whose text matched the current translation and were left as they were. */
    unchanged: z.number().int().nonnegative().optional(),
    empty: z.number().int().nonnegative(),
    unmatched: z.number().int().nonnegative(),
    /** Rows skipped because their string is hidden. */
    hidden: z.number().int().nonnegative().optional(),
    /** Rows skipped because their string is locked in this language. */
    locked: z.number().int().nonnegative().optional(),
    /** Rows skipped because their text equals the source text. */
    equalToSource: z.number().int().nonnegative().optional(),
    /** Rows that would have replaced an approved translation, kept as it was. */
    keptApproved: z.number().int().nonnegative().optional(),
    /** Rows skipped because their text fails a QA check the project makes must fix. */
    qaMustFix: z.number().int().nonnegative().optional(),
    /** The first skipped keys of each reason. Missing for older imports. */
    skippedKeys: skippedImportKeysSchema.optional(),
  }),
  z.object({
    status: z.literal("failed"),
    error: z.enum([
      "source_ingest_failed",
      "source_ingest_timeout",
      "file_not_utf8",
      "import_failed",
    ]),
  }),
]);

export type TranslationFileImportState = z.infer<typeof translationFileImportStateSchema>;

/** One import as the Files page reads it back. */
export type TranslationFileImportRecord = {
  id: string;
  filename: string;
  sourcePath: string;
  locale: string;
  importStatus: TranslationImportStatus;
  state: TranslationFileImportState;
};

export function isTranslationFileImportFinished(state: TranslationFileImportState) {
  return state.status === "imported" || state.status === "failed";
}
