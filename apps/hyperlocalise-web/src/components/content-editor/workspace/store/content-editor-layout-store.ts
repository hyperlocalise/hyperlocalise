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
import { computedStruct, makeAutoObservable, observableRef } from "mobx";

import type { ContentEditorViewId } from "../views/content-editor-view-registry";
import {
  contentEditorLayoutStorageKey,
  createDefaultContentEditorLayout,
  normalizeContentEditorLayout,
  selectVisibleLayoutViews,
  toggleContentEditorLayoutCenterMaximized,
  toggleContentEditorLayoutSlot,
  type ContentEditorLayoutFamily,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutSlot,
} from "../views/content-editor-workspace-layout-model";

/** Why the model changed, as the workspace host reports it. */
export type ContentEditorLayoutChange = {
  reason: string;
  isUserInteraction: boolean;
};

export type ContentEditorLayoutStoreDeps = {
  /** Reads the raw saved layout for a family; anything it returns is normalized. */
  readSavedLayout: (family: ContentEditorLayoutFamily) => unknown;
};

/** Changes that only move focus or sizes; they don't go on the undo stack. */
const NON_UNDOABLE_REASONS: ReadonlySet<string> = new Set(["select", "resize", "raise"]);
const UNDO_LIMIT = 50;

export function readSavedContentEditorLayout(family: ContentEditorLayoutFamily): unknown {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(contentEditorLayoutStorageKey(family));
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

/**
 * Mirrors the dockable workspace's `WorkspaceModel` for the open file family.
 *
 * The workspace host is the only writer of `model`, through `handleModelChanged`.
 * Programmatic changes (reset, undo, later presets and Move to) set `pendingModel`,
 * which the host applies with `setModel`; the host then reports the result back.
 */
export class ContentEditorLayoutStore {
  family: ContentEditorLayoutFamily | null = null;
  model: ContentEditorLayoutModel | null = null;
  /** A model the host should apply with `setModel`, cleared once it reports the change. */
  pendingModel: ContentEditorLayoutModel | null = null;
  /**
   * The models of the open popout windows, by popout id. The library's `getState()` isn't
   * observable, so each popout's workspace reports its model here.
   */
  popoutModels: ReadonlyMap<string, ContentEditorLayoutModel> = new Map();
  /** Bumped on every reported change, for persistence to save after. */
  revision = 0;
  private undoStack: ContentEditorLayoutModel[] = [];
  private applyingUndo = false;
  private readonly deps: ContentEditorLayoutStoreDeps;

  constructor(
    deps: ContentEditorLayoutStoreDeps = { readSavedLayout: readSavedContentEditorLayout },
  ) {
    this.deps = deps;
    makeAutoObservable<this, "undoStack" | "applyingUndo" | "deps">(
      this,
      {
        model: observableRef,
        pendingModel: observableRef,
        popoutModels: observableRef,
        undoStack: observableRef,
        applyingUndo: false,
        deps: false,
        visibleViews: computedStruct,
      },
      { autoBind: true },
    );
  }

  /**
   * The views on screen, in the main window and in popout windows; collapsed tabsets and
   * background tabs don't count.
   */
  get visibleViews(): readonly ContentEditorViewId[] {
    const views = this.model ? selectVisibleLayoutViews(this.model) : [];
    for (const popoutModel of this.popoutModels.values()) {
      for (const view of selectVisibleLayoutViews(popoutModel)) {
        if (!views.includes(view)) {
          views.push(view);
        }
      }
    }
    return views;
  }

  isVisible(id: ContentEditorViewId) {
    return this.visibleViews.includes(id);
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  /** Loads the family's saved layout (or its default) when the open family changes. */
  openFamily(family: ContentEditorLayoutFamily) {
    if (this.family === family && this.model) {
      return;
    }
    this.family = family;
    this.model = normalizeContentEditorLayout(this.deps.readSavedLayout(family), family);
    this.pendingModel = null;
    this.undoStack = [];
    this.applyingUndo = false;
  }

  /** The host's `onModelChanged`: the single place `model` changes after a family opens. */
  handleModelChanged(model: ContentEditorLayoutModel, change: ContentEditorLayoutChange) {
    const previous = this.model;
    if (previous && !this.applyingUndo && !NON_UNDOABLE_REASONS.has(change.reason)) {
      this.undoStack = [...this.undoStack, previous].slice(-UNDO_LIMIT);
    }
    this.applyingUndo = false;
    this.model = model;
    this.pendingModel = null;
    this.revision += 1;
  }

  /**
   * A popout window's workspace mounted or changed. Popout changes don't go on the undo
   * stack: undo restores the main window's layout only.
   */
  handlePopoutModelChanged(popoutId: string, model: ContentEditorLayoutModel) {
    const next = new Map(this.popoutModels);
    next.set(popoutId, model);
    this.popoutModels = next;
  }

  /** A popout window closed; its tabs, if docked back, arrive through `handleModelChanged`. */
  handlePopoutClosed(popoutId: string) {
    if (!this.popoutModels.has(popoutId)) {
      return;
    }
    const next = new Map(this.popoutModels);
    next.delete(popoutId);
    this.popoutModels = next;
  }

  /** Asks the host to replace the layout; the change comes back through `handleModelChanged`. */
  requestModel(model: ContentEditorLayoutModel) {
    this.pendingModel = model;
  }

  resetLayout() {
    if (this.family) {
      this.requestModel(createDefaultContentEditorLayout(this.family));
    }
  }

  /** The model to change next: a change already asked for, or else the current one. */
  private get latestModel() {
    return this.pendingModel ?? this.model;
  }

  /**
   * Collapses the panels in a slot, or opens them. Returns false when the slot has none,
   * so a shortcut can fall back to what it did before docking.
   */
  toggleSlot(slot: ContentEditorLayoutSlot, options: { isRtl?: boolean } = {}) {
    const model = this.latestModel;
    const next = model ? toggleContentEditorLayoutSlot(model, slot, options) : null;
    if (!next) {
      return false;
    }
    this.requestModel(next);
    return true;
  }

  /** Maximizes the centre over the other panels, or restores them. */
  toggleCenterMaximized() {
    const model = this.latestModel;
    if (model) {
      this.requestModel(toggleContentEditorLayoutCenterMaximized(model));
    }
  }

  undo() {
    const previous = this.undoStack.at(-1);
    if (!previous) {
      return;
    }
    this.undoStack = this.undoStack.slice(0, -1);
    this.applyingUndo = true;
    this.requestModel(previous);
  }
}
