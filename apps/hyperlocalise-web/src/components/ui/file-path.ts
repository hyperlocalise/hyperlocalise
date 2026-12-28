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

/** A path as the folders and the name of the file. */
export function splitFilePath(path: string) {
  const folders = path.split("/");
  const name = folders.pop() ?? path;
  return { folders, name };
}

/** Folders on one line. The first says which part of the project, the last what is in it. */
export function shortFolderPath(folders: readonly string[]) {
  return (folders.length > 2 ? [folders[0], "\u2026", folders.at(-1)] : folders).join(" / ");
}

const NAME_END_LENGTH = 14;
const SHORTEST_CUT_NAME = 20;
/** Letters as people see them, so that an accent or an emoji is never cut in two. */
const LETTERS = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** A name in two parts, of which only the first gets shorter, as in `MiddleCutText`. */
export function cutFileName(name: string): [start: string, end: string] {
  if (name.length < SHORTEST_CUT_NAME) {
    return [name, ""];
  }
  const letters = Array.from(LETTERS.segment(name), ({ segment }) => segment);
  return letters.length < SHORTEST_CUT_NAME
    ? [name, ""]
    : [letters.slice(0, -NAME_END_LENGTH).join(""), letters.slice(-NAME_END_LENGTH).join("")];
}
