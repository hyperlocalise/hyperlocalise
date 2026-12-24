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
import type { ProjectFileRecord } from "@/api/routes/project/project.schema";

/** A file's row in the tree. */
export type ProjectFileRow = {
  file: ProjectFileRecord;
  /** Where the row is in the tree, which is not always where the file is. */
  treePath: string;
  name: string;
  /** The folders that the tree doesn't show, so the row has to. */
  place: readonly string[];
};

function splitPath(path: string) {
  const folders = path.split("/");
  const name = folders.pop() ?? path;
  return { folders, name };
}

/**
 * Where each file goes in the tree. A folder that holds a single file isn't worth a row of its own:
 * the file moves up, and its row names the folder. A project from a code repository would show more
 * folders than files otherwise.
 *
 * Two files that would then be the same row keep their folders.
 */
export function arrangeProjectFiles(
  files: readonly ProjectFileRecord[],
): Map<string, ProjectFileRow> {
  const filesInFolder = new Map<string, number>();
  for (const { sourcePath } of files) {
    const { folders } = splitPath(sourcePath);
    for (let depth = 1; depth <= folders.length; depth += 1) {
      const folder = folders.slice(0, depth).join("/");
      filesInFolder.set(folder, (filesInFolder.get(folder) ?? 0) + 1);
    }
  }

  const rows = files.map((file): ProjectFileRow => {
    const { folders, name } = splitPath(file.sourcePath);
    let shown = folders.length;
    while (shown > 0 && filesInFolder.get(folders.slice(0, shown).join("/")) === 1) {
      shown -= 1;
    }
    return {
      file,
      name,
      treePath: [...folders.slice(0, shown), name].join("/"),
      place: folders.slice(shown),
    };
  });

  const rowsAtPath = new Map<string, number>();
  for (const { treePath } of rows) {
    rowsAtPath.set(treePath, (rowsAtPath.get(treePath) ?? 0) + 1);
  }
  return new Map(
    rows.map((row) => {
      const isTaken = (rowsAtPath.get(row.treePath) ?? 0) > 1 || filesInFolder.has(row.treePath);
      const treePath = isTaken ? row.file.sourcePath : row.treePath;
      return [treePath, isTaken ? { ...row, treePath, place: [] } : row];
    }),
  );
}

/** Whether a search finds a file: every word is somewhere in its path. */
export function matchesProjectFileSearch(sourcePath: string, query: string) {
  const path = sourcePath.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => path.includes(word));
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
