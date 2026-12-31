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
export type FilesListPlace = "page" | "editor";

/**
 * Goes on the one element that holds the list of a project's files, on the Files page and in the
 * editor. Between the two, the list travels to its place on the other page, so people see that it is
 * the same one (`moveWithFilesList` in the app).
 */
export const filesListIn = (place: FilesListPlace) => ({ "data-files-list": place });
