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
import type { ReactNode } from "react";
import { computedStruct, makeAutoObservable, observableRef } from "mobx";

import {
  EMPTY_VIEW_DETAILS,
  findViewByName,
  resolveSavedViews,
  type NewSavedView,
  type ResolvedSavedViews,
  type SavedView,
  type SavedViewDetails,
  type SavedViewFormat,
} from "./saved-view";

/**
 * Where the app keeps the views of one list. Each function puts its failure in `failure`, and
 * `create` and `update` answer whether the view was saved.
 */
export type SavedViewsSource = {
  views: readonly SavedView[];
  /** The views aren't here yet, so a name could be taken without anyone knowing. */
  loading?: boolean;
  /** Set when the views didn't load. */
  retry?: () => void;
  create: (view: NewSavedView) => Promise<boolean>;
  update: (viewId: string, change: Partial<NewSavedView>) => Promise<boolean>;
  remove: (viewId: string) => void;
  /** The `useFailureNotice` of the last change. `SavedViewEditor` shows its `notice`. */
  failure?: { notice: ReactNode; clear: () => void };
  /** What was just updated or deleted, for the toolbar to show beside the views. */
  result?: ReactNode;
};

export type SavedViewsInput<TState> = {
  source: SavedViewsSource;
  format: SavedViewFormat<TState>;
  /** What the list shows now. */
  state: TState;
  /** Shows a view's state in the list. */
  onOpen: (state: TState) => void;
};

/** A view while someone makes it (`viewId` is null) or edits it. */
export type SavedViewDraft = { viewId: string | null; details: SavedViewDetails };

export type SavedViewDraftProblem = "name-missing" | "name-taken" | "nothing-to-save";

/**
 * The saved views of one list: which one is open, and the draft of a view that someone makes or edits.
 * The list keeps its own state. A draft holds only the details, and the filters that are on when it is
 * saved become the view's, so the list's own filter menu is all that people need to learn.
 *
 * `useSavedViews` creates it and passes on every new state with `sync`.
 */
export class SavedViewsStore<TState> {
  draft: SavedViewDraft | null = null;
  saving = false;
  /** Says that a view was not saved or deleted. */
  failure: ReactNode = null;
  /** Says that a view was updated, or deleted with a way back. */
  result: ReactNode = null;
  private lastOpenedId: string | null = null;
  private input: SavedViewsInput<TState>;
  private views: readonly SavedView[];
  private state: TState;
  private loading = false;
  private failedToLoad = false;
  /** What the list showed before the draft, for Cancel. */
  private before: { state: TState } | null = null;

  constructor(input: SavedViewsInput<TState>) {
    this.input = input;
    this.views = input.source.views;
    this.state = input.state;
    makeAutoObservable<this, "input" | "views" | "state" | "before" | "resolved">(
      this,
      {
        draft: observableRef,
        // Its functions are new on every render, and nothing shows them.
        input: false,
        failure: observableRef,
        result: observableRef,
        views: observableRef,
        state: observableRef,
        before: false,
        // Renders of the list that change nothing here don't reach the toolbar.
        resolved: computedStruct,
      },
      { autoBind: true },
    );
    this.sync(input);
  }

  /** Takes in the latest from the list and the source. */
  sync(input: SavedViewsInput<TState>) {
    this.input = input;
    this.views = input.source.views;
    this.state = input.state;
    this.loading = Boolean(input.source.loading);
    this.failedToLoad = Boolean(input.source.retry);
    this.failure = input.source.failure?.notice ?? null;
    this.result = input.source.result ?? null;
    // The open view, or the changed one, is the last opened. Clearing the filters forgets it.
    if (this.views.length > 0) {
      this.lastOpenedId = this.resolved.selectedViewId ?? this.resolved.changedViewId;
    }
  }

  private get resolved(): ResolvedSavedViews {
    return resolveSavedViews({
      views: this.views,
      format: this.input.format,
      state: this.state,
      lastOpenedId: this.lastOpenedId,
    });
  }

  /* Views ------------------------------------------------------------------ */

  get items() {
    return this.resolved.items;
  }

  /** The view that shows exactly what the list shows. */
  get selectedViewId() {
    return this.resolved.selectedViewId;
  }

  /** Whether a saved view was opened last, changed since or not. */
  get hasOpenView() {
    return Boolean(this.resolved.selectedViewId ?? this.resolved.changedViewId);
  }

  /** The list shows something that is worth saving, and no view holds it yet. */
  get hasUnsavedState() {
    return !this.loading && this.resolved.isWorthSaving && !this.resolved.selectedViewId;
  }

  get canRetry() {
    return this.failedToLoad;
  }

  retry() {
    this.input.source.retry?.();
  }

  open(viewId: string) {
    // The other view's filters must not end up in the one that is being edited.
    if (this.draft?.viewId && this.draft.viewId !== viewId) this.closeDraft();
    const view = this.views.find((item) => item.id === viewId);
    const state = view && this.input.format.read(view.state);
    if (!state) return;
    this.lastOpenedId = viewId;
    this.input.onOpen(state);
  }

  /** Forgets the open view, for when someone picks a built-in view instead. */
  leave() {
    this.lastOpenedId = null;
  }

  /** Saves what the list shows in a view that is there already. */
  update(viewId: string) {
    void this.input.source.update(viewId, { state: this.input.format.write(this.state) });
  }

  rename(viewId: string, name: string) {
    void this.input.source.update(viewId, { name });
  }

  remove(viewId: string) {
    if (this.draft?.viewId === viewId) this.closeDraft();
    this.input.source.remove(viewId);
  }

  /* Draft ------------------------------------------------------------------ */

  get canStartView() {
    return !this.loading && !this.failedToLoad;
  }

  /** Starts a new view from what the list shows. */
  startView() {
    if (!this.canStartView) return;
    this.input.source.failure?.clear();
    this.before = { state: this.state };
    this.draft = { viewId: null, details: EMPTY_VIEW_DETAILS };
  }

  /** Edits a view. Filters that were changed since it was opened stay, and are saved with it. */
  editView(viewId: string) {
    const view = this.views.find((item) => item.id === viewId);
    if (!view) return;
    this.closeDraft();
    this.before = { state: this.state };
    if (this.resolved.selectedViewId !== viewId && this.resolved.changedViewId !== viewId) {
      this.open(viewId);
    }
    const { name, description, icon } = view;
    this.draft = { viewId, details: { name, description, icon } };
  }

  setDetails(change: Partial<SavedViewDetails>) {
    if (this.draft) this.draft = { ...this.draft, details: { ...this.draft.details, ...change } };
  }

  /** Why the draft can't be saved yet, or null when it can. */
  get draftProblem(): SavedViewDraftProblem | null {
    if (!this.draft) return null;
    const { viewId, details } = this.draft;
    if (!this.resolved.isWorthSaving) return "nothing-to-save";
    if (!details.name.trim()) return "name-missing";
    const sameName = findViewByName(this.views, details.name);
    return sameName && sameName.id !== viewId ? "name-taken" : null;
  }

  /** Closes the draft and puts the list's filters back as they were before it. */
  cancelDraft() {
    const { before } = this;
    this.closeDraft();
    if (before && before.state !== this.state) this.input.onOpen(before.state);
  }

  private closeDraft() {
    this.input.source.failure?.clear();
    this.draft = null;
    this.saving = false;
    this.before = null;
  }

  /** Marks the draft as being saved and returns the request, or null when it can't be saved. */
  startSaving(): (() => Promise<boolean>) | null {
    const { draft, input } = this;
    if (!draft || this.saving || this.draftProblem) return null;
    this.saving = true;
    const { viewId, details } = draft;
    const view: NewSavedView = {
      ...details,
      name: details.name.trim(),
      description: details.description.trim(),
      state: input.format.write(this.state),
    };
    return () => (viewId ? input.source.update(viewId, view) : input.source.create(view));
  }

  /** A view that wasn't saved stays open, so nothing that was typed is lost. */
  finishSaving(saved: boolean) {
    if (saved) this.closeDraft();
    else this.saving = false;
  }
}

/** The store as the toolbar parts use it, whatever the list's state is. */
export type SavedViews = Omit<SavedViewsStore<never>, "sync">;

/** Saves the draft, and closes it once the server has it. */
export async function saveViewDraft(savedViews: SavedViews) {
  const save = savedViews.startSaving();
  if (save) savedViews.finishSaving(await save());
}
