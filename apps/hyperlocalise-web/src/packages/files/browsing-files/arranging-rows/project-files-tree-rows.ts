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
import { splitFilePath } from "@/components/ui/file-path";
import { matchesWords } from "@/components/ui/search-match-ranges";

import type { BrowsedFile } from "../browsed-file";

/** A file's row in the tree. */
export type ProjectFileRow<File extends BrowsedFile = BrowsedFile> = {
  file: File;
  /** Where the row is in the tree, which is not always where the file is. */
  treePath: string;
  name: string;
  /** The folders that the tree doesn't show, so the row has to. */
  place: readonly string[];
};

/**
 * Where each file goes in the tree. A folder that holds a single file isn't worth a row of its own:
 * the file moves up, and its row names the folder. A project from a code repository would show more
 * folders than files otherwise.
 *
 * Two files that would then be the same row keep their folders.
 */
export function arrangeProjectFiles<File extends BrowsedFile>(
  files: readonly File[],
): Map<string, ProjectFileRow<File>> {
  const filesInFolder = new Map<string, number>();
  for (const { sourcePath } of files) {
    const { folders } = splitFilePath(sourcePath);
    for (let depth = 1; depth <= folders.length; depth += 1) {
      const folder = folders.slice(0, depth).join("/");
      filesInFolder.set(folder, (filesInFolder.get(folder) ?? 0) + 1);
    }
  }

  const rows = files.map((file): ProjectFileRow<File> => {
    const { folders, name } = splitFilePath(file.sourcePath);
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

/** How many rows the files and their folders take while every folder is open. */
export function countTreeRows(files: readonly BrowsedFile[]) {
  const rows = arrangeProjectFiles(files);
  const childrenOf = new Map<string, Set<string>>();
  for (const treePath of rows.keys()) {
    const parts = treePath.split("/");
    for (let depth = 1; depth < parts.length; depth += 1) {
      const folder = parts.slice(0, depth).join("/");
      const isFolder = depth < parts.length - 1;
      const children = childrenOf.get(folder) ?? new Set();
      childrenOf.set(folder, children.add(`${parts[depth]}${isFolder ? "/" : ""}`));
    }
  }
  // The tree puts a folder that only holds another folder on the row of that one.
  const folders = [...childrenOf.values()].filter(
    (children) => children.size > 1 || ![...children][0]?.endsWith("/"),
  );
  return rows.size + folders.length;
}

/** Whether a search finds a file: every word is somewhere in its path. */
export function matchesProjectFileSearch(sourcePath: string, query: string) {
  return matchesWords(query, [sourcePath]);
}
