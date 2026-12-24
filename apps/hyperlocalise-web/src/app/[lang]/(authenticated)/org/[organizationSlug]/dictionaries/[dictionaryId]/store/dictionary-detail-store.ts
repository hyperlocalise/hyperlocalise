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
import { makeAutoObservable } from "mobx";

import type { DictionaryWordSort } from "@/lib/spellcheck-dictionary/client";

/** Only one of these is open at a time. */
export type DictionaryDialog = "edit" | "add-many" | "import" | "activity" | "delete";

export type DictionarySkipReason =
  | "already_in_dictionary"
  | "duplicate_in_file"
  | "invalid_characters"
  | "too_long"
  | "limit_reached";

/** A skipped line, numbered as in the person's file or paste. */
export type DictionarySkippedLine = {
  line: number;
  locale: string;
  word: string;
  reason: DictionarySkipReason;
};

export type DictionaryImportSummary = {
  imported: number;
  skipped: number;
  duplicates: number;
  invalid: number;
  locales: string[];
  skippedLines: DictionarySkippedLine[];
};

/** One dictionary's page: the words on show, the word being typed, and the open dialog. */
export class DictionaryDetailStore {
  /** Empty until someone picks one; the page then shows the locale with the most words. */
  locale = "";
  searchQuery = "";
  sort: DictionaryWordSort = "az";
  newWord = "";
  dialog: DictionaryDialog | null = null;
  importResult: { summary: DictionaryImportSummary; fileName: string } | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  setLocale(locale: string) {
    this.locale = locale;
  }

  setSearchQuery(searchQuery: string) {
    this.searchQuery = searchQuery;
  }

  setSort(sort: DictionaryWordSort) {
    this.sort = sort;
  }

  setNewWord(word: string) {
    this.newWord = word;
  }

  setDialogOpen(dialog: DictionaryDialog, open: boolean) {
    if (open) {
      this.dialog = dialog;
    } else if (this.dialog === dialog) {
      this.dialog = null;
    }
  }

  closeDialog() {
    this.dialog = null;
  }

  /** The import dialog closes and what it did is shown on the page. */
  finishImport(summary: DictionaryImportSummary, fileName: string) {
    this.dialog = null;
    this.importResult = { summary, fileName };
  }

  dismissImportResult() {
    this.importResult = null;
  }
}
