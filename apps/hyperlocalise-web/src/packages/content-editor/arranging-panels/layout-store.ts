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

import { readCatFilesPanelCollapsed } from "./remembered-panels";
import {
  describeContentEditorLayoutChange,
  type ContentEditorLayoutChangeSummary,
} from "./layout-changes";
import {
  contentEditorLayoutDefaultPreset,
  createContentEditorLayoutPreset,
  isContentEditorLayoutPresetId,
  type ContentEditorLayoutPresetId,
} from "./starting-layouts";
import {
  CONTENT_EDITOR_VIEWS,
  type ContentEditorViewId,
  type ContentEditorViewSlot,
} from "./panels";
import {
  collapseContentEditorLayoutView,
  syncContentEditorEditorWithPreview,
  tuckUnavailableContentEditorLayoutAreas,
  untuckContentEditorLayoutAreas,
  collectLayoutViewIds,
  contentEditorLayoutHiddenStorageKey,
  contentEditorLayoutStartingPresetStorageKey,
  contentEditorLayoutStorageKey,
  CONTENT_EDITOR_LAYOUT_LOCKED_STORAGE_KEY,
  hideContentEditorLayoutView,
  isContentEditorViewId,
  moveContentEditorLayoutViewToSlot,
  normalizeContentEditorLayout,
  openContentEditorLayoutView,
  placeContentEditorLayoutViewBeside,
  readContentEditorLayoutSideSizes,
  resizeContentEditorLayoutSide,
  selectVisibleLayoutViews,
  toggleContentEditorLayoutCenterMaximized,
  type ContentEditorLayoutCollapsedSidebars,
  type ContentEditorLayoutFamily,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutSideSizes,
  type ContentEditorLayoutTabset,
} from "./layout-model";
import {
  findLayoutTabset,
  isLayoutSlotCollapsed,
  selectLayoutSlotOf,
  setLayoutSlotCollapsed,
  type ContentEditorLayoutEdgeSlot,
} from "./layout-slots";

/** Why the model changed, as the workspace host reports it. */
export type ContentEditorLayoutChange = {
  reason: string;
  isUserInteraction: boolean;
};

export type ContentEditorLayoutStoreDeps = {
  /** Reads the raw saved layout for a family; anything it returns is normalized. */
  readSavedLayout: (family: ContentEditorLayoutFamily) => unknown;
  /** Which sidebars a family's first layout starts collapsed, from the files panel's state. */
  readInitialCollapsedSidebars?: () => ContentEditorLayoutCollapsedSidebars;
  /** The panels hidden when the family's layout was saved; anything it returns is filtered. */
  readHiddenViews?: (family: ContentEditorLayoutFamily) => unknown;
  readLocked?: () => boolean;
  /** The starting layout last picked for a family; anything it returns is checked. */
  readStartingPreset?: (family: ContentEditorLayoutFamily) => unknown;
  /** The starting layout of a family with no saved layout; its default preset when unset. */
  initialPreset?: ContentEditorLayoutPresetId;
  /** False keeps the layout out of this browser's saved layouts. Defaults to true. */
  persistent?: boolean;
};

/** Changes the layout makes on its own when locked; selecting, collapsing and resizing still work. */
const LOCK_BLOCKED_REASONS: ReadonlySet<string> = new Set([
  "move",
  "close",
  "float",
  "transfer",
  "copy",
  "add",
  "tear-off",
]);

export function isContentEditorLayoutChangeBlockedByLock(reason: string) {
  return LOCK_BLOCKED_REASONS.has(reason);
}

/** An entry on the undo stack; toasts undo their own change only, by id. */
type UndoEntry = { id: number; model: ContentEditorLayoutModel };

type LayoutReading = {
  view: ContentEditorViewId;
  before: ContentEditorLayoutSideSizes;
  /** The size it was given. Another one means that someone changed it. */
  side: string;
};

function endLayoutReading(model: ContentEditorLayoutModel, reading: LayoutReading) {
  return readContentEditorLayoutSideSizes(model, reading.view)?.side === reading.side
    ? resizeContentEditorLayoutSide(model, reading.view, reading.before)
    : model;
}

export type ContentEditorLayoutLastChange = {
  id: number;
  summary: ContentEditorLayoutChangeSummary;
};

/**
 * Changes that only move focus, sizes or open state; they don't go on the undo stack.
 * Opening and tucking sidebars happens on every rail click, and would otherwise retire
 * the undo toast of the move just before it.
 */
const NON_UNDOABLE_REASONS: ReadonlySet<string> = new Set([
  "select",
  "resize",
  "raise",
  "collapse",
  "expand",
  "maximize",
  "restore",
]);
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
  return { left: readCatFilesPanelCollapsed() };
}

function readLocalStorage(key: string): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readSavedContentEditorHiddenViews(family: ContentEditorLayoutFamily): unknown {
  const raw = readLocalStorage(contentEditorLayoutHiddenStorageKey(family));
  try {
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function readSavedContentEditorStartingPreset(family: ContentEditorLayoutFamily): unknown {
  return readLocalStorage(contentEditorLayoutStartingPresetStorageKey(family));
}

export function readSavedContentEditorLayoutLocked(): boolean {
  return readLocalStorage(CONTENT_EDITOR_LAYOUT_LOCKED_STORAGE_KEY) === "true";
}

const DEFAULT_DEPS: ContentEditorLayoutStoreDeps = {
  readSavedLayout: readSavedContentEditorLayout,
  readInitialCollapsedSidebars: readInitialContentEditorCollapsedSidebars,
  readHiddenViews: readSavedContentEditorHiddenViews,
  readLocked: readSavedContentEditorLayoutLocked,
  readStartingPreset: readSavedContentEditorStartingPreset,
};

/** A layout that always opens on `preset` and isn't saved, for demos and stories. */
export function fixedContentEditorLayoutDeps(
  preset: ContentEditorLayoutPresetId,
): ContentEditorLayoutStoreDeps {
  return { readSavedLayout: () => null, initialPreset: preset, persistent: false };
}

export function parseHiddenViews(value: unknown): ContentEditorViewId[] {
  return Array.isArray(value) ? value.filter(isContentEditorViewId) : [];
}

/**
 * Mirrors the dockable workspace's `WorkspaceModel` for the open file family.
 *
 * The workspace host is the only writer of `model`, through `handleModelChanged`.
 * Programmatic changes (presets, Move to, Hide, reset, undo) set `pendingModel`, which
 * the host applies with `setModel`; the host then reports the result back.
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
   * The change behind `revision` is someone's own: a drag, or a change they asked for. Not
   * the library adjusting sizes, nor a layout loaded from the account. Only these count as
   * a newer layout to save to the account.
   */
  lastChangeIsOwn = false;
  /**
   * The workspace host is on screen, so the panels live in `model`: the files and Details
   * toggles act on its sidebars instead of today's fixed panes.
   */
  hostMounted = false;
  /** Dragging and closing panels is turned off; the Layout menu still works. */
  locked = false;
  /** Changes are saved to this browser and the account; false for demos and stories. */
  readonly persistent: boolean;
  /** The latest change worth a toast, with the undo entry that reverts it. */
  lastChange: ContentEditorLayoutLastChange | null = null;
  /** Bumped each time the lock blocks a drag or close, for the "Unlock" toast. */
  blockedChangeCount = 0;
  /** Panels that don't apply to the open file; see `setUnavailableViews`. */
  unavailableViews: ReadonlySet<ContentEditorViewId> = new Set();
  /** Starting layouts picked in this visit, by family; saved for later visits. */
  readonly pickedPresets = new Map<ContentEditorLayoutFamily, ContentEditorLayoutPresetId>();
  /** The side area that is wider while someone reads a file in it. */
  private reading: LayoutReading | null = null;
  /** Someone changed the width while they were reading, so it is theirs from then on. */
  private readingWidthIsOwn = false;
  /** The centre is maximized for the wide view of a picture, not because someone asked for it. */
  private isWideForPicture = false;
  private undoStack: UndoEntry[] = [];
  private nextUndoId = 1;
  private applyingUndo = false;
  /**
   * The pending model is someone's own change. False for changes the store makes on its
   * own (tucking areas for the open file, following the preview) and for a layout loaded
   * from the account: none of them is a newer layout to save back.
   */
  private pendingOwn = true;
  /** What the pending programmatic change does, for its toast. */
  private pendingSummary: ContentEditorLayoutChangeSummary | null = null;
  /** False when the pending change only opens or tucks panels, like a rail click. */
  private pendingUndoable = true;
  private readonly deps: ContentEditorLayoutStoreDeps;

  constructor(deps: ContentEditorLayoutStoreDeps = DEFAULT_DEPS) {
    this.deps = deps;
    this.locked = deps.readLocked?.() ?? false;
    this.persistent = deps.persistent ?? true;
    makeAutoObservable<
      this,
      | "undoStack"
      | "reading"
      | "readingWidthIsOwn"
      | "isWideForPicture"
      | "nextUndoId"
      | "applyingUndo"
      | "pendingOwn"
      | "pendingSummary"
      | "pendingUndoable"
      | "deps"
    >(
      this,
      {
        model: observableRef,
        pendingModel: observableRef,
        popoutModels: observableRef,
        unavailableViews: observableRef,
        lastChange: observableRef,
        undoStack: observableRef,
        reading: observableRef,
        readingWidthIsOwn: false,
        isWideForPicture: false,
        nextUndoId: false,
        applyingUndo: false,
        pendingOwn: false,
        pendingSummary: false,
        pendingUndoable: false,
        deps: false,
        visibleViews: computedStruct,
        hiddenViews: computedStruct,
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

  /**
   * The preset a family opens on when nothing is saved, and Reset returns to: the one last
   * picked under Arrange panels, else the fixed one, else the family's default.
   */
  startingPresetFor(family: ContentEditorLayoutFamily): ContentEditorLayoutPresetId {
    const picked = this.pickedPresets.get(family) ?? this.deps.readStartingPreset?.(family);
    if (typeof picked === "string" && isContentEditorLayoutPresetId(picked)) {
      return picked;
    }
    return this.deps.initialPreset ?? contentEditorLayoutDefaultPreset(family);
  }

  isVisible(id: ContentEditorViewId) {
    return this.visibleViews.includes(id);
  }

  /**
   * Panels in neither the main window nor a popout window. The Layout menu lists them, so
   * a hidden panel can always come back.
   */
  get hiddenViews(): readonly ContentEditorViewId[] {
    if (!this.model) {
      return [];
    }
    const present = collectLayoutViewIds(this.model);
    for (const popoutModel of this.popoutModels.values()) {
      for (const id of collectLayoutViewIds(popoutModel)) present.add(id);
    }
    return CONTENT_EDITOR_VIEWS.map((view) => view.id).filter((id) => !present.has(id));
  }

  isHidden(id: ContentEditorViewId) {
    return this.hiddenViews.includes(id);
  }

  /** False for the centre's last surface, which the layout always keeps. */
  canHide(id: ContentEditorViewId) {
    const base = this.baseModel;
    return Boolean(base && hideContentEditorLayoutView(base, id) !== base);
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
    if (saved === null || saved === undefined) {
      this.model = createContentEditorLayoutPreset(
        this.startingPresetFor(family),
        family,
        this.deps.readInitialCollapsedSidebars?.(),
      );
    } else {
      this.model = normalizeContentEditorLayout(saved, family, {
        hiddenViews: parseHiddenViews(this.deps.readHiddenViews?.(family)),
      });
    }
    this.pendingModel = null;
    this.pendingSummary = null;
    this.lastChange = null;
    this.undoStack = [];
    this.applyingUndo = false;
    this.pendingOwn = true;
  }

  /**
   * Replaces the open family's layout with one saved to the account from another browser.
   * It's normalized like any saved layout, so a stale or broken one falls back safely, and
   * it doesn't go on the undo stack or count as a change to save back.
   */
  applySavedLayout(family: ContentEditorLayoutFamily, saved: unknown, hiddenViews: unknown) {
    if (this.family !== family) {
      return;
    }
    const model = normalizeContentEditorLayout(saved, family, {
      hiddenViews: parseHiddenViews(hiddenViews),
    });
    if (!this.hostMounted) {
      // Nothing on screen reads the old model yet; the host mounts with this one.
      this.model = model;
      this.pendingModel = null;
      this.pendingSummary = null;
      this.lastChange = null;
      this.undoStack = [];
      return;
    }
    this.requestModel(model, null, { undoable: false, own: false });
  }

  /** The host's `onModelChanged`: the single place `model` changes after a family opens. */
  handleModelChanged(model: ContentEditorLayoutModel, change: ContentEditorLayoutChange) {
    const previous = this.model;
    const isSetModel = change.reason === "set-model";
    this.lastChangeIsOwn = isSetModel ? this.pendingOwn : change.isUserInteraction;
    if (this.applyingUndo) {
      this.lastChange = null;
    } else if (
      previous &&
      !NON_UNDOABLE_REASONS.has(change.reason) &&
      (change.reason !== "set-model" || this.pendingUndoable)
    ) {
      const id = this.nextUndoId++;
      this.undoStack = [...this.undoStack, { id, model: previous }].slice(-UNDO_LIMIT);
      const summary =
        change.reason === "set-model"
          ? this.pendingSummary
          : describeContentEditorLayoutChange(previous, model, change.reason);
      // A change without a toast still retires the last one, whose undo no longer applies.
      this.lastChange = summary ? { id, summary } : null;
    }
    this.applyingUndo = false;
    this.model = model;
    this.pendingModel = null;
    this.pendingSummary = null;
    this.pendingUndoable = true;
    this.pendingOwn = true;
    this.revision += 1;
    // Follows the centre's tab, so it's no change of its own: nothing to undo, announce or save.
    this.requestChange(syncContentEditorEditorWithPreview, null, { undoable: false, own: false });
    this.tuckUnavailableAreas();
  }

  /**
   * The panels that don't apply to the open file. An area holding only such panels is
   * tucked away, and opens again when the file changes to one they apply to.
   */
  setUnavailableViews(views: Iterable<ContentEditorViewId>) {
    const next = new Set(views);
    const same =
      next.size === this.unavailableViews.size &&
      [...next].every((view) => this.unavailableViews.has(view));
    if (!same) {
      this.unavailableViews = next;
    }
    this.tuckUnavailableAreas();
  }

  /** The layout as it is saved: without the areas tucked away, or widened, for the open file. */
  get savedModel() {
    if (!this.model) return null;
    const { maximizedTabsetId, ...untucked } = untuckContentEditorLayoutAreas(this.model);
    const model = {
      ...untucked,
      ...(maximizedTabsetId && !this.isWideForPicture ? { maximizedTabsetId } : {}),
    };
    return this.reading ? endLayoutReading(model, this.reading) : model;
  }

  /** Tucking follows the open file, not someone's choice: it isn't saved to the account. */
  private tuckUnavailableAreas() {
    this.requestChange(
      (model) => tuckUnavailableContentEditorLayoutAreas(model, this.unavailableViews),
      null,
      { undoable: false, own: false },
    );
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
  requestModel(
    model: ContentEditorLayoutModel,
    summary: ContentEditorLayoutChangeSummary | null = null,
    { undoable = true, own = true }: { undoable?: boolean; own?: boolean } = {},
  ) {
    this.pendingModel = model;
    this.pendingSummary = summary;
    this.pendingUndoable = undoable;
    this.pendingOwn = own;
  }

  setHostMounted(mounted: boolean) {
    this.hostMounted = mounted;
  }

  /** The layout the next change builds on: a request the host hasn't applied yet, or the model. */
  private get baseModel() {
    return this.pendingModel ?? this.model;
  }

  private requestChange(
    change: (model: ContentEditorLayoutModel) => ContentEditorLayoutModel,
    summary: ContentEditorLayoutChangeSummary | null = null,
    options?: { undoable?: boolean; own?: boolean },
  ) {
    const base = this.baseModel;
    if (!base) {
      return;
    }
    const next = change(base);
    if (next !== base) {
      // A change that builds on a pending undoable (or own) one stays undoable (or own).
      const buildsOnPending = this.pendingModel !== null;
      const undoable = (options?.undoable ?? true) || (buildsOnPending && this.pendingUndoable);
      const own = (options?.own ?? true) || (buildsOnPending && this.pendingOwn);
      this.requestModel(next, summary ?? this.pendingSummary, { undoable, own });
    }
  }

  /** The panel is in a popout window: it isn't moved or added to the main window too. */
  isInPopout(id: ContentEditorViewId) {
    for (const popoutModel of this.popoutModels.values()) {
      if (collectLayoutViewIds(popoutModel).has(id)) return true;
    }
    return false;
  }

  /** Tucks every sidebar in a slot into its rail, or opens them. */
  setSlotCollapsed(slot: ContentEditorLayoutEdgeSlot, collapsed: boolean) {
    this.requestChange((model) => setLayoutSlotCollapsed(model, slot, collapsed), null, {
      undoable: false,
    });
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
    if (this.isInPopout(id)) {
      return;
    }
    // Opening a panel that's already placed is like a rail click; placing one isn't.
    const placed = this.baseModel ? collectLayoutViewIds(this.baseModel).has(id) : false;
    this.requestChange((model) => openContentEditorLayoutView(model, id), null, {
      undoable: !placed,
    });
  }

  /** Tucks the tabset showing a view into its rail. */
  collapseView(id: ContentEditorViewId) {
    this.requestChange((model) => collapseContentEditorLayoutView(model, id), null, {
      undoable: false,
    });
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

  /** Shows a hidden panel from the Layout menu, with a toast. */
  showView(id: ContentEditorViewId) {
    if (this.isInPopout(id)) {
      return;
    }
    this.requestChange((model) => openContentEditorLayoutView(model, id), {
      kind: "shown",
      view: id,
    });
  }

  /** Takes a panel out of the layout; the Layout menu lists it to bring it back. */
  hideView(id: ContentEditorViewId) {
    this.requestChange((model) => hideContentEditorLayoutView(model, id), {
      kind: "hidden",
      view: id,
    });
  }

  /**
   * Moves a panel to the left or right sidebar, or the top or bottom panel. Refused while the
   * layout is locked, like a drag.
   */
  moveViewToSlot(id: ContentEditorViewId, slot: ContentEditorLayoutEdgeSlot) {
    if (this.isInPopout(id) || this.refuseWhileLocked()) {
      return;
    }
    this.requestChange((model) => moveContentEditorLayoutViewToSlot(model, id, slot), {
      kind: "moved",
      view: id,
      slot,
    });
  }

  /**
   * Shows two panels at once: `view` in a new panel beside `neighbor`'s, with a toast. Refused
   * while the layout is locked, like a drag.
   */
  placeViewBeside(view: ContentEditorViewId, neighbor: ContentEditorViewId) {
    if (this.isInPopout(view) || this.isInPopout(neighbor) || this.refuseWhileLocked()) {
      return;
    }
    this.requestChange((model) => placeContentEditorLayoutViewBeside(model, view, neighbor), {
      kind: "beside",
      view,
      neighbor,
    });
  }

  /**
   * Gives a side panel `width` pixels to read something in, until `endReading`. Someone who has set
   * the width themselves since keeps it.
   */
  startReading(id: ContentEditorViewId, width: number) {
    const base = this.baseModel;
    const before = base && readContentEditorLayoutSideSizes(base, id);
    if (!before || this.reading || this.readingWidthIsOwn || this.isInPopout(id)) {
      return;
    }
    this.reading = { view: id, before, side: `${Math.round(width)}px` };
    this.requestReadingChange((model) =>
      resizeContentEditorLayoutSide(model, id, {
        side: `${Math.round(width)}px`,
        center: undefined,
      }),
    );
  }

  /** The side goes back to the width it had. */
  endReading() {
    const { reading, baseModel } = this;
    if (!reading || !baseModel) {
      return;
    }
    if (readContentEditorLayoutSideSizes(baseModel, reading.view)?.side !== reading.side) {
      this.readingWidthIsOwn = true;
    }
    this.requestReadingChange((model) => endLayoutReading(model, reading));
    this.reading = null;
  }

  private requestReadingChange(
    change: (model: ContentEditorLayoutModel) => ContentEditorLayoutModel,
  ) {
    this.requestChange(change, null, { undoable: false, own: false });
  }

  /** Replaces the layout with a starting layout. */
  applyPreset(preset: ContentEditorLayoutPresetId) {
    if (this.family) {
      // It becomes the family's starting layout: Reset comes back to it.
      this.pickedPresets.set(this.family, preset);
      this.requestModel(createContentEditorLayoutPreset(preset, this.family), {
        kind: "preset",
        preset,
      });
    }
  }

  /** Back to the family's starting layout: the one last picked, or its default. */
  resetLayout() {
    if (this.family) {
      this.requestModel(
        createContentEditorLayoutPreset(this.startingPresetFor(this.family), this.family),
        { kind: "reset" },
      );
    }
  }

  setLocked(locked: boolean) {
    this.locked = locked;
  }

  /** The lock blocked a drag or close; the host shows a toast with Unlock. */
  notifyChangeBlockedByLock() {
    this.blockedChangeCount += 1;
  }

  /** While locked, a move from a menu or a toast is refused with the same toast as a drag. */
  private refuseWhileLocked() {
    if (this.locked) {
      this.notifyChangeBlockedByLock();
    }
    return this.locked;
  }

  /** Maximizes the centre over the other panels, or restores them. */
  toggleCenterMaximized() {
    this.requestChange(toggleContentEditorLayoutCenterMaximized, null, { undoable: false });
  }

  /** The wide view of a picture takes the place of the other panels for as long as it lasts. */
  setWideForPicture(isWide: boolean) {
    if (isWide === this.isWideForPicture) return;
    const isMaximized = this.baseModel?.maximizedTabsetId !== undefined;
    // Maximized by hand already: then it also stays so afterwards.
    if (isWide && isMaximized) return;
    this.isWideForPicture = isWide;
    if (isWide !== isMaximized) {
      this.requestChange(toggleContentEditorLayoutCenterMaximized, null, {
        undoable: false,
        own: false,
      });
    }
  }

  undo() {
    const previous = this.undoStack.at(-1);
    if (!previous) {
      return;
    }
    this.undoStack = this.undoStack.slice(0, -1);
    this.applyingUndo = true;
    this.requestModel(previous.model);
  }

  /** Undoes a toast's change, if nothing has changed since. */
  undoChange(id: number) {
    if (this.undoStack.at(-1)?.id === id) {
      this.undo();
    }
  }
}
