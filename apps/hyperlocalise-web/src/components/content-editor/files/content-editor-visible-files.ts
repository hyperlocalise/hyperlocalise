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

export function hasHiddenContentEditorFiles(files: readonly ProjectFileRecord[]) {
  return files.some((file) => file.isHidden === true);
}

/**
 * Drops hidden files: hidden by a TMS or a manager, or with every string hidden. The open file
 * stays listed so the tree never loses its selection.
 */
export function resolveVisibleContentEditorFiles(
  files: ProjectFileRecord[],
  hideHiddenFiles: boolean,
  selectedSourcePath: string | null,
) {
  if (!hideHiddenFiles || !hasHiddenContentEditorFiles(files)) {
    return files;
  }

  return files.filter((file) => !file.isHidden || file.sourcePath === selectedSourcePath);
}
