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
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import { DEFAULT_USER_EDITOR_DENSITY } from "@/lib/database/schema/user-preferences";

/**
 * Row size of the editor grid and tool lists. The workspace root carries it as
 * `data-density`, which sets the `--editor-*` tokens in `globals.css`.
 */
export type ContentEditorDensity = "comfortable" | "compact";

/**
 * This browser's copy of the account's row size, so the editor opens at the right
 * density before the account preferences load.
 */
export const CONTENT_EDITOR_DENSITY_STORAGE_KEY = "content-editor-density:v1";

/** This browser's copy of the account's One line per segment setting. */
export const CONTENT_EDITOR_ONE_LINE_STORAGE_KEY = "content-editor-one-line:v1";

/**
 * This browser's choice to show or hide the grid's # (segment number) column. Unset
 * follows the density: on in Compact, off in Comfortable.
 */
export const CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY = "content-editor-segment-numbers:v1";

/** This browser's choice to show or hide the grid's Match % column. On by default. */
export const CONTENT_EDITOR_TM_MATCH_COLUMN_STORAGE_KEY = "content-editor-tm-match-column:v1";

/**
 * Where the "try Compact rows" card was remembered before the guidance store
 * (`density_prompt`), which still counts it as seen.
 */
export const CONTENT_EDITOR_DENSITY_PROMPT_SEEN_STORAGE_KEY =
  "content-editor-density-prompt-seen:v1";

/** Until the account loads, on a browser with no copy of its row size. The same as for new accounts. */
export const DEFAULT_CONTENT_EDITOR_DENSITY: ContentEditorDensity = DEFAULT_USER_EDITOR_DENSITY;

/** Height of a one-line side-by-side row, for the virtualizer's first estimate. */
export const SIDE_BY_SIDE_ROW_HEIGHT: Record<ContentEditorDensity, number> = {
  comfortable: 72,
  compact: 28,
};

/** Height of a queue list item with a one-line source, for the virtualizer's first estimate. */
export const QUEUE_ROW_HEIGHT: Record<ContentEditorDensity, number> = {
  comfortable: 88,
  compact: 54,
};

/**
 * The line under each cell that every row keeps: the key under the source and the character
 * count under the translation. Comfortable's row height already counts its key footer.
 */
const SIDE_BY_SIDE_META_LINE_HEIGHT: Record<ContentEditorDensity, number> = {
  comfortable: 24,
  compact: 16,
};

/** One extra line of text, the typical wrap for a string longer than one line. */
const SIDE_BY_SIDE_WRAPPED_LINE_ALLOWANCE: Record<ContentEditorDensity, number> = {
  comfortable: 20,
  compact: 18,
};

/**
 * First height estimate for a side-by-side row. With One line per segment on, every
 * row that isn't open is exactly one line, so the one-line height is exact; with it
 * off, long strings wrap and the virtualizer corrects the estimate as rows are measured.
 */
export function sideBySideRowEstimate(density: ContentEditorDensity, oneLine: boolean) {
  const oneLineHeight = SIDE_BY_SIDE_ROW_HEIGHT[density];
  return oneLine
    ? oneLineHeight
    : oneLineHeight +
        SIDE_BY_SIDE_META_LINE_HEIGHT[density] +
        SIDE_BY_SIDE_WRAPPED_LINE_ALLOWANCE[density];
}

export function isContentEditorDensity(
  value: string | null | undefined,
): value is ContentEditorDensity {
  return value === "comfortable" || value === "compact";
}

export function readContentEditorDensity(): ContentEditorDensity {
  const stored = readBrowserLocalStorageItem(CONTENT_EDITOR_DENSITY_STORAGE_KEY);
  return isContentEditorDensity(stored) ? stored : DEFAULT_CONTENT_EDITOR_DENSITY;
}

export function writeContentEditorDensity(density: ContentEditorDensity) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_DENSITY_STORAGE_KEY, density);
}

export function readContentEditorOneLine(): boolean {
  return readBrowserLocalStorageItem(CONTENT_EDITOR_ONE_LINE_STORAGE_KEY) === "true";
}

export function writeContentEditorOneLine(oneLine: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_ONE_LINE_STORAGE_KEY, String(oneLine));
}

/** The stored # column choice, or `null` to follow the density. */
export function readContentEditorSegmentNumbers(): boolean | null {
  const stored = readBrowserLocalStorageItem(CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY);
  return stored === "true" ? true : stored === "false" ? false : null;
}

export function writeContentEditorSegmentNumbers(show: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY, String(show));
}

/** Whether the grid shows the # column: the stored choice, else on in Compact only. */
export function showsContentEditorSegmentNumbers(
  density: ContentEditorDensity,
  stored: boolean | null,
): boolean {
  return stored ?? density === "compact";
}

export function readContentEditorTmMatchColumn(): boolean {
  return readBrowserLocalStorageItem(CONTENT_EDITOR_TM_MATCH_COLUMN_STORAGE_KEY) !== "false";
}

export function writeContentEditorTmMatchColumn(show: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_TM_MATCH_COLUMN_STORAGE_KEY, String(show));
}

/** This browser's choice to show what changed in the open string's translation. Off by default. */
export const CONTENT_EDITOR_TRACK_CHANGES_STORAGE_KEY = "content-editor-track-changes:v1";

/** This browser's choice of which earlier text the open string is compared with. */
export const CONTENT_EDITOR_CHANGES_BASELINE_STORAGE_KEY = "content-editor-changes-baseline:v1";

/**
 * The earlier text a translation is compared with: what it was before the last person's edits, the
 * last approved text, or what the machine wrote.
 */
export const CONTENT_EDITOR_CHANGES_BASELINES = ["before_edits", "approved", "machine"] as const;
export type ContentEditorChangesBaseline = (typeof CONTENT_EDITOR_CHANGES_BASELINES)[number];

export function isContentEditorChangesBaseline(
  value: string | null | undefined,
): value is ContentEditorChangesBaseline {
  return CONTENT_EDITOR_CHANGES_BASELINES.some((baseline) => baseline === value);
}

export function readContentEditorTrackChanges(): boolean {
  return readBrowserLocalStorageItem(CONTENT_EDITOR_TRACK_CHANGES_STORAGE_KEY) === "true";
}

export function writeContentEditorTrackChanges(track: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_TRACK_CHANGES_STORAGE_KEY, String(track));
}

export function readContentEditorChangesBaseline(): ContentEditorChangesBaseline {
  const stored = readBrowserLocalStorageItem(CONTENT_EDITOR_CHANGES_BASELINE_STORAGE_KEY);
  return isContentEditorChangesBaseline(stored) ? stored : "before_edits";
}

export function writeContentEditorChangesBaseline(baseline: ContentEditorChangesBaseline) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_CHANGES_BASELINE_STORAGE_KEY, baseline);
}
