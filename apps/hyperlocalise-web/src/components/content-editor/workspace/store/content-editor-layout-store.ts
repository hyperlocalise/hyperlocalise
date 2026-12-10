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

import {
  readCatDetailsPanelCollapsed,
  readCatFilesPanelCollapsed,
} from "../content-editor-workspace-panel-state";
import type {
  ContentEditorViewId,
  ContentEditorViewSlot,
} from "../views/content-editor-view-registry";
import {
  collapseContentEditorLayoutView,
  contentEditorLayoutStorageKey,
  createDefaultContentEditorLayout,
  normalizeContentEditorLayout,
  openContentEditorLayoutView,
  selectVisibleLayoutViews,
  toggleContentEditorLayoutCenterMaximized,
  type ContentEditorLayoutCollapsedSidebars,
  type ContentEditorLayoutFamily,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutTabset,
} from "../views/content-editor-workspace-layout-model";
import {
  findLayoutTabset,
  isLayoutSlotCollapsed,
  selectLayoutSlotOf,
  setLayoutSlotCollapsed,
  type ContentEditorLayoutEdgeSlot,
} from "../views/content-editor-workspace-layout-slots";

/** Why the model changed, as the workspace host reports it. */
export type ContentEditorLayoutChange = {
  reason: string;
  isUserInteraction: boolean;
};

export type ContentEditorLayoutStoreDeps = {
  /** Reads the raw saved layout for a family; anything it returns is normalized. */
  readSavedLayout: (family: ContentEditorLayoutFamily) => unknown;
  /**
   * Which sidebars a family's first layout starts collapsed, from the files and Details
   * panels' collapsed state in the layout before the dockable workspace.
   */
  readInitialCollapsedSidebars?: () => ContentEditorLayoutCollapsedSidebars;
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

export function readInitialContentEditorCollapsedSidebars(): ContentEditorLayoutCollapsedSidebars {
  return { left: readCatFilesPanelCollapsed(), right: readCatDetailsPanelCollapsed() };
}

const DEFAULT_DEPS: ContentEditorLayoutStoreDeps = {
  readSavedLayout: readSavedContentEditorLayout,
  readInitialCollapsedSidebars: readInitialContentEditorCollapsedSidebars,
};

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
  /**
   * The workspace host is on screen, so the panels live in `model`: the files and Details
   * toggles act on its sidebars instead of today's fixed panes.
   */
  hostMounted = false;
  private undoStack: ContentEditorLayoutModel[] = [];
  private applyingUndo = false;
  private readonly deps: ContentEditorLayoutStoreDeps;

  constructor(deps: ContentEditorLayoutStoreDeps = DEFAULT_DEPS) {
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

  /** The slot a tabset is in, derived from the layout; null when it isn't in the layout. */
  slotOf(tabsetId: string): ContentEditorViewSlot | null {
    return this.model ? selectLayoutSlotOf(this.model, tabsetId) : null;
  }

  /** A tabset in the layout, or floating, by id. */
  tabsetOf(tabsetId: string): ContentEditorLayoutTabset | null {
    if (!this.model) {
      return null;
    }
    return (
      findLayoutTabset(this.model.root, tabsetId) ??
      ((this.model.floating ?? []) as ContentEditorLayoutTabset[]).find(
        (tabset) => tabset.id === tabsetId,
      ) ??
      null
    );
  }

  /** No tabset in the slot is open (or the slot has none). */
  isSlotCollapsed(slot: ContentEditorLayoutEdgeSlot) {
    return this.model ? isLayoutSlotCollapsed(this.model, slot) : true;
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
    const saved = this.deps.readSavedLayout(family);
    this.model =
      saved === null || saved === undefined
        ? createDefaultContentEditorLayout(family, this.deps.readInitialCollapsedSidebars?.())
        : normalizeContentEditorLayout(saved, family);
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

  setHostMounted(mounted: boolean) {
    this.hostMounted = mounted;
  }

  /** The layout the next change builds on: a request the host hasn't applied yet, or the model. */
  private get baseModel() {
    return this.pendingModel ?? this.model;
  }

  private requestChange(change: (model: ContentEditorLayoutModel) => ContentEditorLayoutModel) {
    const base = this.baseModel;
    if (!base) {
      return;
    }
    const next = change(base);
    if (next !== base) {
      this.requestModel(next);
    }
  }

  /** Tucks every sidebar in a slot into its rail, or opens them. */
  setSlotCollapsed(slot: ContentEditorLayoutEdgeSlot, collapsed: boolean) {
    this.requestChange((model) => setLayoutSlotCollapsed(model, slot, collapsed));
  }

  toggleSlot(slot: ContentEditorLayoutEdgeSlot) {
    const base = this.baseModel;
    if (base) {
      this.setSlotCollapsed(slot, !isLayoutSlotCollapsed(base, slot));
    }
  }

  /**
   * Shows a view: selects its tab and opens its tabset. A view the layout doesn't have goes
   * to its registry `defaultSlot`, joining that slot's rail when it's collapsed.
   */
  openView(id: ContentEditorViewId) {
    this.requestChange((model) => openContentEditorLayoutView(model, id));
  }

  /** Tucks the tabset showing a view into its rail. */
  collapseView(id: ContentEditorViewId) {
    this.requestChange((model) => collapseContentEditorLayoutView(model, id));
  }

  /** Opens a view, or tucks it away when it's already on screen. */
  toggleView(id: ContentEditorViewId) {
    const base = this.baseModel;
    if (!base) {
      return;
    }
    if (selectVisibleLayoutViews(base).includes(id)) {
      this.collapseView(id);
    } else {
      this.openView(id);
    }
  }

  resetLayout() {
    if (this.family) {
      this.requestModel(createDefaultContentEditorLayout(this.family));
    }
  }

  /** Maximizes the centre over the other panels, or restores them. */
  toggleCenterMaximized() {
    this.requestChange(toggleContentEditorLayoutCenterMaximized);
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
