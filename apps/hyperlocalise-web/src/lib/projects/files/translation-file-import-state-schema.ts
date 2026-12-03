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

/** Status imported translations take: approved, or waiting for review. */
export const translationImportStatusSchema = z.enum(["approved", "needs_review"]);

export type TranslationImportStatus = z.infer<typeof translationImportStatusSchema>;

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
    empty: z.number().int().nonnegative(),
    unmatched: z.number().int().nonnegative(),
  }),
  z.object({
    status: z.literal("failed"),
    error: z.enum(["source_ingest_failed", "source_ingest_timeout", "import_failed"]),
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
