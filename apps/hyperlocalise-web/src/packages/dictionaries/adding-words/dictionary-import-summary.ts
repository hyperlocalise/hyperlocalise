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
export type DictionarySkipReason =
  | "already_in_dictionary"
  | "duplicate_in_file"
  | "invalid_characters"
  | "too_long"
  | "limit_reached";

/** A skipped line, numbered as in the person's file or paste. */
export type DictionarySkippedLine = {
  line: number;
  locale: string;
  word: string;
  reason: DictionarySkipReason;
};

export type DictionaryImportSummary = {
  imported: number;
  skipped: number;
  duplicates: number;
  invalid: number;
  locales: string[];
  skippedLines: DictionarySkippedLine[];
};
