/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { SentBytes } from "@/components/ui/upload-dropzone";
import type {
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";

/** What the import of a bilingual file did. */
export type CatBilingualImportCounts = {
  matched: number;
  imported: number;
  /** Rows whose text matched the current translation, left as they were. */
  unchanged: number;
  skipped: number;
  files: number;
  /**
   * Rows skipped because their inline tags differ from the source text's, counted in `skipped`:
   * the downloaded file would have shown the source instead.
   */
  tagMismatch: number;
  /** The first of those rows' keys, at most as many as the server names. */
  tagMismatchKeys: string[];
  /** Rows skipped because their string is hidden, counted in `skipped`. */
  hidden?: number;
  /** Rows skipped because their string is locked in this language, counted in `skipped`. */
  locked?: number;
  /** Rows skipped because their text equals the source text, counted in `skipped`. */
  equalToSource?: number;
  /** Rows that would have replaced an approved translation, counted in `skipped`. */
  keptApproved?: number;
  /** Rows whose text fails a QA check the project makes must fix, counted in `skipped`. */
  qaMustFix?: number;
  /** The first of those rows' keys, at most as many as the server names. */
  qaMustFixKeys?: string[];
};

/** Imports a bilingual file with the approval choice and protections the person picked. */
export type CatBilingualImportHandler = (
  file: File,
  status: TranslationImportStatus,
  protections?: TranslationImportProtections,
  onSent?: SentBytes,
) => Promise<CatBilingualImportCounts>;
