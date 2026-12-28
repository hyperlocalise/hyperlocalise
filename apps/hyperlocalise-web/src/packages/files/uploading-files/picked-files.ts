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
/** How many files one upload takes. */
export const MAX_PICKED_FILES = 10;

/** Where a picked file goes in the project: its place in the folder it was picked with. */
export function sourcePathForFile(file: File) {
  const fileWithPath = file as File & { webkitRelativePath?: string };
  return fileWithPath.webkitRelativePath || file.name;
}

/** Tells a picked file from the others, also from another version of itself. */
export function fileKey(file: File) {
  return `${sourcePathForFile(file)}:${file.size}:${file.lastModified}`;
}

/** The files that `addPickedFiles` leaves out, because the upload is full. */
export function filesOverLimit(picked: readonly File[], added: readonly File[]) {
  const files = new Map([...picked, ...added].map((file) => [fileKey(file), file]));
  return [...files.values()].slice(MAX_PICKED_FILES);
}

/** Adds files that aren't picked yet, up to `MAX_PICKED_FILES`. */
export function addPickedFiles(picked: readonly File[], added: readonly File[]) {
  const files = new Map([...picked, ...added].map((file) => [fileKey(file), file]));
  return [...files.values()].slice(0, MAX_PICKED_FILES);
}
