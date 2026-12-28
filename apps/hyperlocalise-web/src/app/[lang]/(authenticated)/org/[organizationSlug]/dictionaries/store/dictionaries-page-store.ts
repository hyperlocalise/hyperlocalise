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

import type { DictionaryCreateForm } from "@/packages/dictionaries/browsing-dictionaries/dictionary-list";

export type DictionaryCreateErrors = { name?: string; submit?: string };

function emptyDictionaryCreateForm(): DictionaryCreateForm {
  return { name: "", description: "" };
}

/** The list of dictionaries: its search and the dialog that creates one. */
export class DictionariesPageStore {
  searchQuery = "";
  createDialogOpen = false;
  createForm: DictionaryCreateForm = emptyDictionaryCreateForm();
  createErrors: DictionaryCreateErrors = {};

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  setSearchQuery(searchQuery: string) {
    this.searchQuery = searchQuery;
  }

  /** Closing keeps the typed text, so opening again carries on, but drops old errors. */
  setCreateDialogOpen(open: boolean) {
    this.createDialogOpen = open;
    if (!open) {
      this.createErrors = {};
    }
  }

  setCreateForm(form: DictionaryCreateForm) {
    this.createForm = form;
  }

  setCreateErrors(errors: DictionaryCreateErrors) {
    this.createErrors = errors;
  }

  resetCreateDialog() {
    this.createDialogOpen = false;
    this.createForm = emptyDictionaryCreateForm();
    this.createErrors = {};
  }
}
