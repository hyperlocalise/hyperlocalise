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

const ALREADY_SEGMENTED_EXTENSIONS = [
  ".xlf",
  ".xlif",
  ".xliff",
  ".sdlxliff",
  ".mqxliff",
  ".mqxlz",
  ".po",
  ".pot",
  ".srt",
  ".vtt",
  ".sbv",
  ".xcstrings",
  ".stringsdict",
] as const;

/** Mirrors `internal/i18n/srx.FormatSupports` for UI gating. */
export function sourcePathSupportsSrxSegmentation(sourcePath: string): boolean {
  const normalized = sourcePath.replace(/\\/g, "/").trim().toLowerCase();
  return !ALREADY_SEGMENTED_EXTENSIONS.some((ext) => normalized.endsWith(ext));
}
