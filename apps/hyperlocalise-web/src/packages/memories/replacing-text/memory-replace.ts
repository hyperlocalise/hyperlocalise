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

/** What to look for in the entries of a memory, and where. */
export type MemoryReplaceRequest = {
  find: string;
  replace: string;
  /** The text to change. */
  field: "target" | "source" | "both";
  matchCase: boolean;
  wholeWord: boolean;
  /** Only entries translated into this locale. */
  targetLocale?: string;
  /** Only entries that match the filters of the list. */
  onlyFiltered: boolean;
};

/** What a replace would change. */
export type MemoryReplacePreview = {
  /** How many entries the replace would change. */
  matching: number;
  /** How many have the text but stay as they are: they would be empty, too long, or lose markup. */
  skipped: number;
  /** How many of those stay because a placeholder or tag would change. */
  skippedMarkup?: number;
  /** More entries have the text than one preview reads. A replace still reaches all of them. */
  truncated: boolean;
  /** To send back with the replace, which leaves entries changed after it alone. */
  asOf: string;
  samples: {
    id: string;
    sourceLocale: string;
    targetLocale: string;
    sourceText: string;
    targetText: string;
    /** The new text of the field. For both, see replacedSource and replacedTarget. */
    replacedText: string;
    /** The new texts, null for one that stays the same. */
    replacedSource?: string | null;
    replacedTarget?: string | null;
  }[];
};

export type MemoryReplaceResult = {
  updated: number;
  /** Left alone: the text would be empty, too long, or the source of another entry. */
  skipped: number;
  stopped: boolean;
};
