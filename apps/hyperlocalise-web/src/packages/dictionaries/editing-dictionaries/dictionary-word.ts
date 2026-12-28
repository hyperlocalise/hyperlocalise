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
/** A word or phrase that spellcheck accepts in one locale. */
export type DictionaryWord = {
  id: string;
  locale: string;
  word: string;
  createdAt: string;
  /** Who added the word; null once that person is gone. */
  createdBy?: { userId: string; name: string } | null;
  /** "import" for words from an imported file; typed or pasted words are "manual". */
  source?: "manual" | "import";
  /** Only this casing is accepted. */
  matchCase?: boolean;
};

export type DictionaryWordSort = "az" | "za" | "newest" | "oldest";
