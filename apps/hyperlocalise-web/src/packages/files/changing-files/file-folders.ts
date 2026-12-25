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

/** The folder a file is in, or an empty text at the top of the project. */
export function folderOfPath(path: string) {
  return splitFilePath(path).folders.join("/");
}

/** The same file in another folder. */
export function pathInFolder(path: string, folder: string) {
  const { name } = splitFilePath(path);
  return folder ? `${folder}/${name}` : name;
}

/** Every folder of these files, also those that only hold folders, from the top of the project. */
export function foldersOfPaths(paths: readonly string[]) {
  const found = new Set([""]);
  for (const path of paths) {
    const { folders } = splitFilePath(path);
    folders.forEach((_, index) => found.add(folders.slice(0, index + 1).join("/")));
  }
  return [...found].sort((a, b) => a.localeCompare(b, "en"));
}
