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
/** Unicode white space and the byte-order mark (`\s`), plus U+0085, as Go's `unicode.IsSpace`. */
const SOURCE_WHITESPACE_RUN = /[\s\u0085]+/g;

/**
 * The memory-entry source key: NFKC, every whitespace run collapsed to one space, and the ends
 * trimmed. Case is kept, so "US" and "us" are separate memory units. Keep in step with
 * `NormalizeSourceText` in `internal/i18n/memoryinterchange` (Go) and the SQL backfill in the
 * memory-entry key migration.
 */
export function normalizeTranslationMemorySourceText(sourceText: string): string {
  return sourceText.normalize("NFKC").replace(SOURCE_WHITESPACE_RUN, " ").trim();
}

/**
 * `normalizeTranslationMemorySourceText` with letters lowercased: the case-insensitive
 * `normalized_source_text` of project string keys. Keep in step with `FoldSourceText` (Go).
 */
export function foldTranslationSourceText(sourceText: string): string {
  return normalizeTranslationMemorySourceText(sourceText).toLocaleLowerCase("en-US");
}

/**
 * Normalized text longer than this is not looked up by its index: a btree entry holds at most
 * about 2.7 KB. Longer text is matched another way.
 */
export const MEMORY_LOOKUP_MAX_NORMALIZED_BYTES = 2712;

/** Whether normalized source text is short enough to look up through its index. */
export function isMemoryLookupSized(normalizedSourceText: string): boolean {
  return Buffer.byteLength(normalizedSourceText, "utf8") <= MEMORY_LOOKUP_MAX_NORMALIZED_BYTES;
}
