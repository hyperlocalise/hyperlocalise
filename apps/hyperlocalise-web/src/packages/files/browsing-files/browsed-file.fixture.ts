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
import type { BrowsedFile } from "./browsed-file";
import type { FileCapabilities } from "./file-actions";

export function createBrowsedFile(overrides: Partial<BrowsedFile> = {}): BrowsedFile {
  const sourcePath = overrides.sourcePath ?? "marketing/home.json";
  return {
    sourcePath,
    filename: sourcePath.slice(sourcePath.lastIndexOf("/") + 1),
    uploadedAt: new Date(Date.UTC(2026, 5, 6, 11)).toISOString(),
    byteSize: 4_096,
    provider: null,
    latestJob: null,
    ...overrides,
  };
}

/** A file stored here that allows everything but sending its translation to another project. */
export const ALL_FILE_CAPABILITIES: FileCapabilities = {
  canOpenEditor: true,
  canTranslateWithAgent: true,
  canConfigureSegmentation: true,
  canConfigureImportSettings: true,
  canUseTranslationAsSource: false,
  showDeleteFile: true,
  canDeleteFile: true,
  canMoveFile: true,
};
