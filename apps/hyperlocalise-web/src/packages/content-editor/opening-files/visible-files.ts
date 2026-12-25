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
import type { BrowsedFile } from "@/packages/files/browsing-files/browsed-file";

type HideableFile = Pick<BrowsedFile, "sourcePath" | "isHidden">;

export function hasHiddenContentEditorFiles(files: readonly HideableFile[]) {
  return files.some((file) => file.isHidden === true);
}

/**
 * Drops hidden files: hidden by a TMS or a manager, or with every string hidden. The open file
 * stays listed so the tree never loses its selection.
 */
export function resolveVisibleContentEditorFiles<File extends HideableFile>(
  files: File[],
  hideHiddenFiles: boolean,
  selectedSourcePath: string | null,
) {
  if (!hideHiddenFiles || !hasHiddenContentEditorFiles(files)) {
    return files;
  }

  return files.filter((file) => !file.isHidden || file.sourcePath === selectedSourcePath);
}
