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
export function normalizeTranslationMemorySourceText(sourceText: string): string {
  return sourceText.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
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
