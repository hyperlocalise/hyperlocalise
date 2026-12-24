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

export interface CatDocumentParseBackBody {
  sourcePath: string;
  targetLocale: string;
  /** The edited target document. */
  content: string;
  /**
   * The document before this edit. What differs from it is the person's own change; without it,
   * all text that differs from the strings is.
   */
  baseContent?: string;
  /** The document as it was loaded, before the editor wrote it in its own way. */
  openedContent?: string;
  /** Saves the person's text over a paragraph someone else changed. */
  keepMine?: boolean;
}

/** A segment whose text differs in the edited document. */
export interface CatDocumentChange {
  externalStringId: string;
  key: string;
  targetText: string;
  /** Version to save the change with, so a later change is refused. Set with `baseContent`. */
  baseVersion?: number;
}

/**
 * `unknown_key`: the edit added or restructured a block, so no segment has its key.
 * `missing`: the edit removed a block that has a segment.
 * `split_into_sentences`: the paragraph is stored as sentence segments, which a whole
 * paragraph edit cannot be split back into.
 */
export type CatDocumentUnmappedReason = "unknown_key" | "missing" | "split_into_sentences";

export interface CatDocumentUnmapped {
  key: string;
  text: string;
  reason: CatDocumentUnmappedReason;
}

export interface CatDocumentParseBackResponse {
  changes: CatDocumentChange[];
  unmapped: CatDocumentUnmapped[];
  /** Paragraphs the person edited and someone else changed. Not in `changes`. */
  conflicts?: { key: string; text: string }[];
  /**
   * The edited document to store when it is not the one sent: with the paragraphs other people
   * changed, and without the person's edits of strings they may not change.
   */
  content?: string;
}
