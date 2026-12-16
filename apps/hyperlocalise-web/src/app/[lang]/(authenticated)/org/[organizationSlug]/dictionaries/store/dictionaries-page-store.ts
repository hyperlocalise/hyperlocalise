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

import type { DictionaryImportSummary } from "../[dictionaryId]/_components/dictionary-word-input";

export type DictionaryDetailDialog = "edit" | "add-many" | "import" | "activity";

export type DictionaryCreateForm = {
  name: string;
  description: string;
};

function emptyDictionaryCreateForm(): DictionaryCreateForm {
  return { name: "", description: "" };
}

export class DictionariesPageStore {
  readonly organizationSlug: string;
  searchQuery = "";
  createDialogOpen = false;
  createForm: DictionaryCreateForm = emptyDictionaryCreateForm();
  createErrors: { name?: string; submit?: string } = {};
  deleteDictionaryDialogOpen = false;
  /** Empty until someone picks one; the page then shows the locale with the most words. */
  detailLocale = "";
  detailWord = "";
  detailQuery = "";
  detailSort: DictionaryWordSort = "az";
  detailDialog: DictionaryDetailDialog | null = null;
  importResult: { summary: DictionaryImportSummary; fileName: string } | null = null;

  constructor(organizationSlug: string) {
    this.organizationSlug = organizationSlug;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  setSearchQuery(searchQuery: string) {
    this.searchQuery = searchQuery;
  }

  setCreateDialogOpen(open: boolean) {
    this.createDialogOpen = open;
    if (!open) {
      this.createErrors = {};
    }
  }

  setCreateForm(form: DictionaryCreateForm) {
    this.createForm = form;
  }

  setCreateErrors(errors: { name?: string; submit?: string }) {
    this.createErrors = errors;
  }

  resetCreateDialog() {
    this.createDialogOpen = false;
    this.createForm = emptyDictionaryCreateForm();
    this.createErrors = {};
  }

  setDeleteDictionaryDialogOpen(open: boolean) {
    this.deleteDictionaryDialogOpen = open;
  }

  setDetailLocale(locale: string) {
    this.detailLocale = locale;
  }

  setDetailWord(word: string) {
    this.detailWord = word;
  }

  clearDetailWord() {
    this.detailWord = "";
  }

  setDetailQuery(query: string) {
    this.detailQuery = query;
  }

  setDetailSort(sort: DictionaryWordSort) {
    this.detailSort = sort;
  }

  openDetailDialog(dialog: DictionaryDetailDialog) {
    this.detailDialog = dialog;
  }

  closeDetailDialog() {
    this.detailDialog = null;
  }

  setImportResult(result: { summary: DictionaryImportSummary; fileName: string } | null) {
    this.importResult = result;
  }
}
