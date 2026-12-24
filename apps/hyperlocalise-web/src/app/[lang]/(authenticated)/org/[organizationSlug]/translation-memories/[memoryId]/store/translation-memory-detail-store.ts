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

import {
  readTmEntryCursorStack,
  writeTmEntryCursorStack,
  type TmEntryBulkFilters,
} from "./tm-entry-list-state";

/** A Clean up action waiting for the user to confirm it. */
export type TmEntryCleanupRequest = {
  kind: "rejected" | "sameAsSource";
  filters: TmEntryBulkFilters;
  count: number;
};

export type TmEntryForm = {
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  /** The key of the string the entry belongs to, or empty. */
  key: string;
  reviewStatus: "approved" | "pending";
};

export function emptyTmEntryForm(): TmEntryForm {
  return {
    sourceLocale: "en-US",
    targetLocale: "",
    sourceText: "",
    targetText: "",
    key: "",
    reviewStatus: "approved",
  };
}

/** Where the preselected source language of a new entry comes from. */
export type TmEntrySourceLocaleOrigin = "memory" | "project";

/**
 * The languages a new entry starts with: the source language most entries of the memory have, or
 * that of a project that uses it, and the memory's other language when it has only one.
 */
export function newTmEntryLocales(input: {
  sourceLocale?: string | null;
  localeCoverage: string[];
  projects: { sourceLocale: string | null; targetLocales: string[] }[];
}): { sourceLocale?: string; targetLocale?: string; origin: TmEntrySourceLocaleOrigin | null } {
  const project = input.projects.find((item) => item.sourceLocale);
  const sourceLocale = input.sourceLocale ?? project?.sourceLocale ?? undefined;
  const covered = input.localeCoverage.filter((locale) => locale !== sourceLocale);
  const targets = covered.length > 0 ? covered : (project?.targetLocales ?? []);
  return {
    ...(sourceLocale ? { sourceLocale } : {}),
    ...(targets.length === 1 ? { targetLocale: targets[0] } : {}),
    origin: input.sourceLocale ? "memory" : sourceLocale ? "project" : null,
  };
}

/** The dialogs of the memory's page. Only one is open at a time. */
export type TranslationMemoryDialog =
  | "add-entry"
  | "projects"
  | "import-history"
  | "find-replace"
  | "details"
  | "delete";

export class TranslationMemoryDetailStore {
  entryForm: TmEntryForm = emptyTmEntryForm();
  sourceLocaleOrigin: TmEntrySourceLocaleOrigin | null = null;
  selectedProjectId = "";
  dialog: TranslationMemoryDialog | null = null;
  selectedEntryIds: string[] = [];
  // True when the user chose every entry matching the filters, not only this page.
  allMatchingSelected = false;
  confirmBulkDeleteOpen = false;
  cleanupRequest: TmEntryCleanupRequest | null = null;
  cursorNotice: string | null = null;
  startInEditMode = false;
  cursorStack: string[] = [];

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get canSubmitEntry() {
    return (
      this.entryForm.sourceText.trim().length > 0 &&
      this.entryForm.targetText.trim().length > 0 &&
      this.entryForm.sourceLocale.trim().length > 0 &&
      this.entryForm.targetLocale.trim().length > 0
    );
  }

  setEntryForm(entryForm: TmEntryForm) {
    this.entryForm = entryForm;
  }

  patchEntryForm(patch: Partial<TmEntryForm>) {
    this.entryForm = { ...this.entryForm, ...patch };
    if (patch.sourceLocale !== undefined) {
      this.sourceLocaleOrigin = null;
    }
  }

  resetEntryForm() {
    this.entryForm = emptyTmEntryForm();
  }

  openDialog(dialog: TranslationMemoryDialog) {
    this.dialog = dialog;
  }

  /** Closes this dialog. Another one that has opened since stays open. */
  closeDialog(dialog: TranslationMemoryDialog) {
    if (this.dialog === dialog) {
      this.dialog = null;
    }
    if (dialog === "add-entry") {
      this.entryForm = emptyTmEntryForm();
    }
  }

  openAddEntry(locales?: ReturnType<typeof newTmEntryLocales>) {
    if (locales) {
      const { origin, ...values } = locales;
      this.entryForm = { ...this.entryForm, ...values };
      this.sourceLocaleOrigin = origin;
    }
    this.dialog = "add-entry";
  }

  setSelectedProjectId(selectedProjectId: string) {
    this.selectedProjectId = selectedProjectId;
  }

  clearSelectedProject() {
    this.selectedProjectId = "";
  }

  setSelectedEntryIds(selectedEntryIds: string[]) {
    this.selectedEntryIds = selectedEntryIds;
    this.allMatchingSelected = false;
  }

  toggleEntryId(entryId: string, selected: boolean) {
    if (selected) {
      if (this.selectedEntryIds.includes(entryId)) {
        return;
      }
      this.selectedEntryIds = [...this.selectedEntryIds, entryId];
      return;
    }
    this.selectedEntryIds = this.selectedEntryIds.filter((id) => id !== entryId);
    this.allMatchingSelected = false;
  }

  setVisibleSelection(visibleEntryIds: string[], selected: boolean) {
    this.selectedEntryIds = selected ? visibleEntryIds : [];
    this.allMatchingSelected = false;
  }

  selectAllMatching() {
    this.allMatchingSelected = true;
  }

  clearSelection() {
    this.selectedEntryIds = [];
    this.allMatchingSelected = false;
  }

  requestCleanup(cleanupRequest: TmEntryCleanupRequest) {
    this.cleanupRequest = cleanupRequest;
  }

  clearCleanupRequest() {
    this.cleanupRequest = null;
  }

  setConfirmBulkDeleteOpen(open: boolean) {
    this.confirmBulkDeleteOpen = open;
  }

  setCursorNotice(cursorNotice: string | null) {
    this.cursorNotice = cursorNotice;
  }

  setStartInEditMode(startInEditMode: boolean) {
    this.startInEditMode = startInEditMode;
  }

  openEntry(options?: { edit?: boolean }) {
    this.startInEditMode = Boolean(options?.edit);
  }

  closeEntry() {
    this.startInEditMode = false;
  }

  loadCursorStack(cursorStackKey: string) {
    this.cursorStack = readTmEntryCursorStack(cursorStackKey);
    this.cursorNotice = null;
  }

  pushCursor(cursorStackKey: string, currentCursor: string) {
    this.cursorStack = [...this.cursorStack, currentCursor];
    writeTmEntryCursorStack(cursorStackKey, this.cursorStack);
  }

  popCursor(cursorStackKey: string) {
    const nextStack = this.cursorStack.slice(0, -1);
    const previous = this.cursorStack.at(-1);
    this.cursorStack = nextStack;
    writeTmEntryCursorStack(cursorStackKey, nextStack);
    return previous;
  }

  resetCursorStack(cursorStackKey: string) {
    this.cursorStack = [];
    writeTmEntryCursorStack(cursorStackKey, []);
  }
}
