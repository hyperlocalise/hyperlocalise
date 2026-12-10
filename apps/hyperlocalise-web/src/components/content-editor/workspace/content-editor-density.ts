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

/**
 * Row size of the editor grid and tool lists. The workspace root carries it as
 * `data-density`, which sets the `--editor-*` tokens in `globals.css`.
 */
export type ContentEditorDensity = "comfortable" | "compact";

/** Kept in this browser until the account preference ships. */
export const CONTENT_EDITOR_DENSITY_STORAGE_KEY = "content-editor-density:v1";

export const DEFAULT_CONTENT_EDITOR_DENSITY: ContentEditorDensity = "comfortable";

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
