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

/** Sizes of sources and translations, in percent: the steps of a browser's zoom. */
export const CONTENT_EDITOR_TEXT_SIZES = [100, 110, 125, 150, 175, 200] as const;

export type ContentEditorTextSize = (typeof CONTENT_EDITOR_TEXT_SIZES)[number];

export const DEFAULT_CONTENT_EDITOR_TEXT_SIZE: ContentEditorTextSize = 100;

export function isContentEditorTextSize(value: unknown): value is ContentEditorTextSize {
  return CONTENT_EDITOR_TEXT_SIZES.includes(value as ContentEditorTextSize);
}

/** The next size up or down, or null at the largest or smallest. */
export function nextContentEditorTextSize(
  size: ContentEditorTextSize,
  direction: "larger" | "smaller",
): ContentEditorTextSize | null {
  const index = CONTENT_EDITOR_TEXT_SIZES.indexOf(size) + (direction === "larger" ? 1 : -1);
  return CONTENT_EDITOR_TEXT_SIZES[index] ?? null;
}
