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

/** Strings fetched per queue page. */
export const CONTENT_EDITOR_PAGE_LIMIT = 50;
/**
 * Strings fetched per page while the grid is on screen. A native page carries its rows'
 * translations, so it can be as long as the batch read go-svc allows (50).
 */
export const CONTENT_EDITOR_GRID_PAGE_LIMIT = 50;

export function contentEditorPageLimit({ gridVisible }: { gridVisible: boolean }) {
  return gridVisible ? CONTENT_EDITOR_GRID_PAGE_LIMIT : CONTENT_EDITOR_PAGE_LIMIT;
}
