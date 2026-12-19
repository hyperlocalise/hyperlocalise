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

/** Local UI state of one `ViewToolbarViews`: the save popover and an in-place rename. */
export class ViewToolbarViewsUiStore {
  saveOpen = false;
  newViewName = "";
  renamingViewId: string | null = null;
  renameDraft = "";

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get canSubmitNewView() {
    return this.newViewName.trim().length > 0;
  }

  setSaveOpen(open: boolean) {
    this.saveOpen = open;
  }

  setNewViewName(name: string) {
    this.newViewName = name;
  }

  /** Closes the save popover and returns the trimmed name, or null when it is blank. */
  submitNewView(): string | null {
    const trimmed = this.newViewName.trim();
    if (!trimmed) {
      return null;
    }
    this.newViewName = "";
    this.saveOpen = false;
    return trimmed;
  }

  startRename(viewId: string, label: string) {
    this.renamingViewId = viewId;
    this.renameDraft = label;
  }

  setRenameDraft(draft: string) {
    this.renameDraft = draft;
  }

  cancelRename() {
    this.renamingViewId = null;
  }

  /** Ends the rename and returns the new name, or null when it is blank or unchanged. */
  finishRename(currentLabel: string): string | null {
    const trimmed = this.renameDraft.trim();
    this.renamingViewId = null;
    return trimmed && trimmed !== currentLabel ? trimmed : null;
  }
}

/** Local UI state of one `ViewToolbarFilterMenu`: open state, drill-in category, and search. */
export class ViewToolbarFilterMenuUiStore {
  open = false;
  /** Opened from the keyboard shortcut, which skips the enter animation. */
  openedByShortcut = false;
  activeCategory: string | null = null;
  optionQuery = "";
  /** Narrow screens drill into a category inline instead of using a side flyout. */
  isNarrow = false;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  setOpen(open: boolean) {
    this.open = open;
    if (!open) {
      this.openedByShortcut = false;
      this.activeCategory = null;
      this.optionQuery = "";
    }
  }

  toggleFromShortcut() {
    const next = !this.open;
    this.setOpen(next);
    this.openedByShortcut = next;
  }

  markOpenedByPointer() {
    this.openedByShortcut = false;
  }

  focusCategory(categoryId: string) {
    this.activeCategory = categoryId;
    this.optionQuery = "";
  }

  /** Hover focuses a category only where the flyout is used. */
  hoverCategory(categoryId: string) {
    if (!this.isNarrow) {
      this.focusCategory(categoryId);
    }
  }

  leaveCategory() {
    this.activeCategory = null;
    this.optionQuery = "";
  }

  setOptionQuery(query: string) {
    this.optionQuery = query;
  }

  setNarrow(narrow: boolean) {
    this.isNarrow = narrow;
  }
}
