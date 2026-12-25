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
import type { MemoryAlignResponse, MemoryAlignSegmentation } from "@/lib/memory/align-files";
import type { MemoryImportOptions } from "@/packages/memories/importing-entries/memory-import-options";

/** A file and its translation, with the languages they are in. */
export type FilesToAlign = {
  source: File;
  target: File;
  sourceLocale: string;
  targetLocale: string;
  segmentation: MemoryAlignSegmentation;
};

/** The pairs found in two files, with the languages as they are saved. */
export type AlignedFiles = Pick<MemoryAlignResponse, "sourceLocale" | "targetLocale" | "rows">;

/** Each rejects with an `Error` whose message says why it did not work. */
export type AlignFilesActions = {
  onAlign: (files: FilesToAlign) => Promise<AlignedFiles>;
  /** Imports the pairs that people kept, as a CSV file, and opens the report. */
  onImport: (input: { file: File; options: MemoryImportOptions }) => Promise<unknown>;
};
