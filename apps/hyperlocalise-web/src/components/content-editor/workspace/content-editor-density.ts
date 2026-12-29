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
  isContentEditorDensity,
  type ContentEditorDensity,
} from "@/packages/content-editor/browsing-strings/row-density";
import {
  isContentEditorChangesBaseline,
  type ContentEditorChangesBaseline,
} from "@/packages/content-editor/comparing-versions/changes-baseline";
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import {
  DEFAULT_CONTENT_EDITOR_TEXT_SIZE,
  isContentEditorTextSize,
  type ContentEditorTextSize,
} from "@/packages/content-editor/choosing-row-size/text-size";
import {
  isContentEditorTmMatchDetail,
  type ContentEditorTmMatchDetail,
} from "@/packages/content-editor/reusing-translations/tm-match-details";
import { DEFAULT_USER_EDITOR_DENSITY } from "@/lib/database/schema/user-preferences";

/**
 * This browser's copy of the account's row size, so the editor opens at the right
 * density before the account preferences load.
 */
export const CONTENT_EDITOR_DENSITY_STORAGE_KEY = "content-editor-density:v1";

/** This browser's copy of the account's One line per segment setting. */
export const CONTENT_EDITOR_ONE_LINE_STORAGE_KEY = "content-editor-one-line:v1";

/** This browser's copy of the account's text size, in percent. */
export const CONTENT_EDITOR_TEXT_SIZE_STORAGE_KEY = "content-editor-text-size:v1";

/**
 * This browser's choice to show or hide the grid's # (segment number) column. Unset
 * follows the density: on in Compact, off in Comfortable.
 */
export const CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY = "content-editor-segment-numbers:v1";

/** This browser's choice to show or hide the grid's Match % column. On by default. */
export const CONTENT_EDITOR_TM_MATCH_COLUMN_STORAGE_KEY = "content-editor-tm-match-column:v1";

/** This browser's choice to show a small screenshot in every row of the grid. Off by default. */
export const CONTENT_EDITOR_SCREENSHOT_COLUMN_STORAGE_KEY = "content-editor-screenshot-column:v1";

/**
 * This browser's choice to show the strings before and after each string of a filtered list. Off by
 * default.
 */
export const CONTENT_EDITOR_NEARBY_STRINGS_STORAGE_KEY = "content-editor-nearby-strings:v1";

/**
 * Where the "try Compact rows" card was remembered before the guidance store
 * (`density_prompt`), which still counts it as seen.
 */
export const CONTENT_EDITOR_DENSITY_PROMPT_SEEN_STORAGE_KEY =
  "content-editor-density-prompt-seen:v1";

/** Until the account loads, on a browser with no copy of its row size. The same as for new accounts. */
export const DEFAULT_CONTENT_EDITOR_DENSITY: ContentEditorDensity = DEFAULT_USER_EDITOR_DENSITY;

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

export function readContentEditorTextSize(): ContentEditorTextSize {
  const stored = Number(readBrowserLocalStorageItem(CONTENT_EDITOR_TEXT_SIZE_STORAGE_KEY));
  return isContentEditorTextSize(stored) ? stored : DEFAULT_CONTENT_EDITOR_TEXT_SIZE;
}

export function writeContentEditorTextSize(textSize: ContentEditorTextSize) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_TEXT_SIZE_STORAGE_KEY, String(textSize));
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

export function readContentEditorScreenshotColumn(): boolean {
  return readBrowserLocalStorageItem(CONTENT_EDITOR_SCREENSHOT_COLUMN_STORAGE_KEY) === "true";
}

export function writeContentEditorScreenshotColumn(show: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_SCREENSHOT_COLUMN_STORAGE_KEY, String(show));
}

export function readContentEditorNearbyStrings(): boolean {
  return readBrowserLocalStorageItem(CONTENT_EDITOR_NEARBY_STRINGS_STORAGE_KEY) === "true";
}

export function writeContentEditorNearbyStrings(show: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_NEARBY_STRINGS_STORAGE_KEY, String(show));
}

/** This browser's choice to mark ordinary spaces and line breaks in the texts. Off by default. */
export const CONTENT_EDITOR_SHOW_SPACES_STORAGE_KEY = "content-editor-show-spaces:v1";

export function readContentEditorShowSpaces(): boolean {
  return readBrowserLocalStorageItem(CONTENT_EDITOR_SHOW_SPACES_STORAGE_KEY) === "true";
}

export function writeContentEditorShowSpaces(show: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_SHOW_SPACES_STORAGE_KEY, String(show));
}

/** This browser's choice to show what changed in the open string's translation. Off by default. */
export const CONTENT_EDITOR_TRACK_CHANGES_STORAGE_KEY = "content-editor-track-changes:v1";

/** This browser's choice of which earlier text the open string is compared with. */
export const CONTENT_EDITOR_CHANGES_BASELINE_STORAGE_KEY = "content-editor-changes-baseline:v1";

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

/** This browser's choice to show each string's context note in its row. Off by default. */
export const CONTENT_EDITOR_CONTEXT_NOTES_STORAGE_KEY = "content-editor-context-notes:v1";

export function readContentEditorContextNotes(): boolean {
  return readBrowserLocalStorageItem(CONTENT_EDITOR_CONTEXT_NOTES_STORAGE_KEY) === "true";
}

export function writeContentEditorContextNotes(show: boolean) {
  writeBrowserLocalStorageItem(CONTENT_EDITOR_CONTEXT_NOTES_STORAGE_KEY, String(show));
}

/**
 * This browser's choice of which details memory matches leave out, separated by commas. None by
 * default. It keeps what is hidden, so that a detail added later shows.
 */
export const CONTENT_EDITOR_HIDDEN_TM_MATCH_DETAILS_STORAGE_KEY =
  "content-editor-hidden-tm-match-details:v1";

export function readContentEditorHiddenTmMatchDetails(): ContentEditorTmMatchDetail[] {
  const stored = readBrowserLocalStorageItem(CONTENT_EDITOR_HIDDEN_TM_MATCH_DETAILS_STORAGE_KEY);
  return (stored ?? "").split(",").filter(isContentEditorTmMatchDetail);
}

export function writeContentEditorHiddenTmMatchDetails(
  hidden: readonly ContentEditorTmMatchDetail[],
) {
  writeBrowserLocalStorageItem(
    CONTENT_EDITOR_HIDDEN_TM_MATCH_DETAILS_STORAGE_KEY,
    hidden.join(","),
  );
}
