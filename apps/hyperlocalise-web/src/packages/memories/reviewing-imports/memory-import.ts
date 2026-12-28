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
import type { MemoryImportOptions } from "@/packages/memories/importing-entries/memory-import-options";
import type { MemoryImportAttempt } from "@/packages/memories/tracking-imports/memory-import-attempt";

import type { MemoryImportLocaleMapping } from "./memory-import-review";

/** Everything the report says about an import or an export. */
export type MemoryImport = MemoryImportAttempt & {
  memoryId: string;
  /** "preview" while nothing is saved yet. */
  mode: string;
  /** The choices it ran with. `readMemoryImportLocaleMapping` reads the languages. */
  options: Record<string, unknown>;
  sourceByteSize: number | null;
  sourceSha256: string | null;
  /** The source language that a TMX file names. */
  headerSrclang: string | null;
  diagnosticsTruncated: boolean;
  diagnosticsAvailability: "available" | "expired";
  failureCode: string | null;
  failureMessage?: string | null;
  /** The file of an export can be downloaded. */
  resultReady: boolean;
  completedAt: string | null;
};

/** What people choose before they see what an import changes. */
export type MemoryImportChoices = MemoryImportOptions & {
  localeMapping: MemoryImportLocaleMapping;
};

/** What the report can do. Each rejects with an `Error` whose message says why it did not work. */
export type MemoryImportActions = {
  /** Runs the preview again with these choices, and waits until the report shows it. */
  onPreview: (choices: MemoryImportChoices) => Promise<unknown>;
  /** Saves the entries. `previewedAt` is the preview people saw, which another tab may have replaced. */
  onConfirm: (input: { previewedAt?: string }) => Promise<unknown>;
  /** Ends an import before anything is saved, and leaves the page. */
  onCancel: () => Promise<unknown>;
  /** Imports a corrected file. The memory was made for this import if `newMemory` is true. */
  onImportCorrected: (input: { file: File; newMemory: boolean }) => Promise<unknown>;
  /** Downloads what the import did, as JSON. */
  onDownloadJson: () => Promise<unknown>;
  /** Downloads the file of an export, or the list of every change an import makes. */
  onDownloadFile: () => Promise<unknown>;
  /** Downloads the rows that an import left out. */
  onDownloadSkipped: () => Promise<unknown>;
};
