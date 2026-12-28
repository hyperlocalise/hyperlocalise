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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorLayoutPersistenceController } from "../controllers/content-editor-layout-persistence-controller";
import { createContentEditorLayoutPreset } from "@/packages/content-editor/arranging-panels/starting-layouts";
import {
  findLayoutViewTabset,
  replaceLayoutTabsets,
} from "@/packages/content-editor/arranging-panels/layout-slots";
import {
  createDefaultContentEditorLayout,
  hideContentEditorLayoutView,
  moveContentEditorLayoutViewToSlot,
  selectVisibleLayoutViews,
  type ContentEditorLayoutModel,
} from "@/packages/content-editor/arranging-panels/layout-model";
import {
  ContentEditorLayoutStore,
  fixedContentEditorLayoutDeps,
  isContentEditorLayoutChangeBlockedByLock,
} from "@/packages/content-editor/arranging-panels/layout-store";

function withRightCollapsed(model: ContentEditorLayoutModel, collapsed: boolean) {
  const copy: ContentEditorLayoutModel = JSON.parse(JSON.stringify(model));
  if (copy.root.type === "split") {
    const right = copy.root.children.find((child) => child.id === "right");
    if (right?.type === "tabset") right.collapsed = collapsed;
  }
  return copy;
}

const userChange = (reason: string) => ({ reason, isUserInteraction: true });
const setModel = { reason: "set-model", isUserInteraction: false };

describe("a side panel that widens to read a file", () => {
  function openReading() {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    // Stands in for the workspace host, which reports each model it was asked to show.
    const apply = () => {
      while (layout.pendingModel) layout.handleModelChanged(layout.pendingModel, setModel);
    };
    const leftSize = (model = layout.model!) =>
      findLayoutViewTabset(model, "reference-files")?.size;
    layout.openView("reference-files");
    apply();
    layout.startReading("reference-files", 480.4);
    apply();
    return { layout, apply, leftSize };
  }

  it("goes back to its width, and is never saved wide", () => {
    const { layout, apply, leftSize } = openReading();
    expect(leftSize()).toBe("480px");
    expect(leftSize(layout.savedModel!)).toBe("16rem");
    expect(layout.canUndo).toBe(false);

    layout.endReading();
    apply();
    expect(leftSize()).toBe("16rem");
  });

  it("keeps a width someone gave it, also for the next file", () => {
    const { layout, apply, leftSize } = openReading();
    const dragged = replaceLayoutTabsets(layout.model!, (tabset) =>
      tabset.id === "left" ? { ...tabset, size: 24 } : tabset,
    );
    layout.handleModelChanged(dragged, userChange("resize"));
    expect(leftSize(layout.savedModel!)).toBe(24);

    layout.endReading();
    apply();
    expect(leftSize()).toBe(24);
    layout.startReading("reference-files", 480);
    apply();
    expect(leftSize()).toBe(24);
  });
});

describe("ContentEditorLayoutStore", () => {
  it("starts a family without a saved layout from its default preset", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    expect(layout.model).toEqual(createContentEditorLayoutPreset("sidebars", "strings"));

    // Visual files start from Visual.
    const fresh = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    fresh.openFamily("visual");
    expect(fresh.model).toEqual(createContentEditorLayoutPreset("visual", "visual"));
  });

  it("opens every family on a fixed layout's preset", () => {
    const layout = new ContentEditorLayoutStore(fixedContentEditorLayoutDeps("visual"));
    expect(layout.persistent).toBe(false);

    layout.openFamily("strings");
    expect(layout.model).toEqual(createContentEditorLayoutPreset("visual", "strings"));
  });

  it("keeps panels hidden that were hidden when the layout was saved", () => {
    const saved = hideContentEditorLayoutView(createDefaultContentEditorLayout("strings"), "qa");
    const layout = new ContentEditorLayoutStore({
      readSavedLayout: () => JSON.parse(JSON.stringify(saved)),
      readHiddenViews: () => ["qa", "not-a-view"],
    });
    layout.openFamily("strings");
    expect(layout.isHidden("qa")).toBe(true);
    expect(layout.isHidden("tm")).toBe(false);
  });

  it("applies presets, Move to, Hide and Show with a toast each, and undoes from the toast", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    const opened = layout.model!;

    layout.applyPreset("review");
    expect(layout.pendingModel).toEqual(createContentEditorLayoutPreset("review", "strings"));
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.lastChange?.summary).toEqual({ kind: "preset", preset: "review" });
    const presetChange = layout.lastChange!;

    layout.moveViewToSlot("tm", "left");
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.lastChange?.summary).toEqual({ kind: "moved", view: "tm", slot: "left" });
    expect(layout.slotOf("left")).toBe("left");
    expect(layout.isVisible("tm")).toBe(true);

    // An older toast's Undo no longer applies.
    layout.undoChange(presetChange.id);
    expect(layout.pendingModel).toBeNull();

    layout.hideView("tm");
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.lastChange?.summary).toEqual({ kind: "hidden", view: "tm" });
    expect(layout.isHidden("tm")).toBe(true);

    layout.showView("tm");
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.isHidden("tm")).toBe(false);

    layout.undoChange(layout.lastChange!.id);
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.isHidden("tm")).toBe(true);
    expect(layout.lastChange).toBeNull();

    // Review was picked, so it is the starting layout Reset returns to.
    layout.resetLayout();
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.model).toEqual(createContentEditorLayoutPreset("review", "strings"));
    expect(layout.model).not.toEqual(opened);
    expect(layout.lastChange?.summary).toEqual({ kind: "reset" });
  });

  it("keeps a drag's undo toast while panels are opened and tucked away", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    const opened = layout.model!;
    const withoutQa = hideContentEditorLayoutView(opened, "qa");
    layout.handleModelChanged(withoutQa, userChange("close"));
    const change = layout.lastChange!;
    expect(change.summary).toEqual({ kind: "hidden", view: "qa" });

    // A rail click, and the header's sidebar toggle.
    layout.handleModelChanged(withRightCollapsed(withoutQa, true), userChange("collapse"));
    layout.toggleSlot("right");
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.lastChange).toBe(change);

    layout.undoChange(change.id);
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.model).toBe(opened);
  });

  it("doesn't move or add panels that are open in a popout window", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    const withoutQa = hideContentEditorLayoutView(layout.model!, "qa");
    layout.handleModelChanged(withoutQa, userChange("transfer"));
    layout.handlePopoutModelChanged("popout-1", {
      version: 1,
      root: {
        type: "tabset",
        id: "popout-qa",
        selectedId: "qa",
        tabs: [{ id: "qa", title: "qa", data: { view: "qa" } }],
      },
    });
    expect(layout.isInPopout("qa")).toBe(true);
    expect(layout.isHidden("qa")).toBe(false);

    layout.moveViewToSlot("qa", "left");
    layout.showView("qa");
    layout.openView("qa");
    expect(layout.pendingModel).toBeNull();
  });

  it("never lets the centre's last surface be hidden", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    expect(layout.canHide("grid")).toBe(false);
    expect(layout.canHide("tm")).toBe(true);
    layout.hideView("grid");
    expect(layout.pendingModel).toBeNull();
  });

  it("counts drags the lock blocks, for the Unlock toast", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    expect(isContentEditorLayoutChangeBlockedByLock("move")).toBe(true);
    expect(isContentEditorLayoutChangeBlockedByLock("close")).toBe(true);
    expect(isContentEditorLayoutChangeBlockedByLock("select")).toBe(false);
    expect(isContentEditorLayoutChangeBlockedByLock("collapse")).toBe(false);
    layout.notifyChangeBlockedByLock();
    expect(layout.blockedChangeCount).toBe(1);
  });

  it("refuses Move to and Show side by side while locked, with the Unlock toast", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    layout.setLocked(true);

    layout.moveViewToSlot("tm", "bottom");
    layout.placeViewBeside("qa", "tm");
    expect(layout.pendingModel).toBeNull();
    expect(layout.blockedChangeCount).toBe(2);

    layout.setLocked(false);
    layout.moveViewToSlot("tm", "bottom");
    expect(layout.pendingModel).not.toBeNull();
    expect(layout.blockedChangeCount).toBe(2);
  });

  it("opens a family from its saved layout, or the default", () => {
    const saved = withRightCollapsed(createDefaultContentEditorLayout("strings"), true);
    const readSavedLayout = vi.fn((family: string) => (family === "strings" ? saved : "corrupt"));
    const layout = new ContentEditorLayoutStore({ readSavedLayout });

    layout.openFamily("strings");
    expect(layout.visibleViews).toEqual(["files", "grid"]);
    expect(layout.isVisible("tm")).toBe(false);

    layout.openFamily("visual");
    expect(layout.model).toEqual(createDefaultContentEditorLayout("visual"));
    expect(layout.isVisible("file-preview")).toBe(true);
  });

  it("mirrors the host's changes and keeps an undo stack", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    const opened = layout.model!;

    const collapsed = withRightCollapsed(opened, true);
    layout.handleModelChanged(collapsed, userChange("move"));
    expect(layout.model).toBe(collapsed);
    expect(layout.isVisible("tm")).toBe(false);
    expect(layout.revision).toBe(1);

    // Selecting a tab, or opening and tucking panels, isn't something to undo.
    layout.handleModelChanged(withRightCollapsed(collapsed, true), userChange("select"));
    layout.handleModelChanged(withRightCollapsed(collapsed, false), userChange("expand"));
    layout.handleModelChanged(collapsed, userChange("collapse"));
    expect(layout.canUndo).toBe(true);

    layout.undo();
    expect(layout.pendingModel).toBe(opened);
    // The host applies it and reports back; the undo doesn't go on the stack itself.
    layout.handleModelChanged(opened, { reason: "set-model", isUserInteraction: false });
    expect(layout.pendingModel).toBeNull();
    expect(layout.isVisible("tm")).toBe(true);
    expect(layout.canUndo).toBe(false);
  });

  it("counts the selected tabs of popout windows as visible", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    layout.handleModelChanged(withRightCollapsed(layout.model!, true), userChange("collapse"));
    const revision = layout.revision;

    const popout = (selectedId: string, collapsed = false): ContentEditorLayoutModel => ({
      version: 1,
      root: {
        type: "tabset",
        id: "popout",
        selectedId,
        collapsed,
        tabs: [
          { id: "tm", title: "tm", data: { view: "tm" } },
          { id: "comments", title: "comments", data: { view: "comments" } },
        ],
      },
    });

    layout.handlePopoutModelChanged("a", popout("tm"));
    expect(layout.visibleViews).toEqual(["files", "grid", "tm"]);
    // Background tabs in a popout don't count, as in the main window.
    expect(layout.isVisible("comments")).toBe(false);

    layout.handlePopoutModelChanged("a", popout("comments"));
    expect(layout.visibleViews).toEqual(["files", "grid", "comments"]);

    layout.handlePopoutModelChanged("a", popout("comments", true));
    expect(layout.visibleViews).toEqual(["files", "grid"]);

    layout.handlePopoutClosed("a");
    expect(layout.popoutModels.size).toBe(0);
    // Popout changes aren't layout changes to undo or save.
    expect(layout.revision).toBe(revision);
  });

  it("asks the host to apply the default on reset", () => {
    const layout = new ContentEditorLayoutStore({
      readSavedLayout: () => withRightCollapsed(createDefaultContentEditorLayout("strings"), true),
    });
    layout.openFamily("strings");
    layout.resetLayout();
    expect(layout.pendingModel).toEqual(createDefaultContentEditorLayout("strings"));
  });

  it("resets to the starting layout someone picked, in this visit and the next", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    layout.applyPreset("review");
    layout.handleModelChanged(layout.pendingModel!, setModel);
    layout.handleModelChanged(
      hideContentEditorLayoutView(layout.model!, "qa"),
      userChange("close"),
    );
    layout.resetLayout();
    expect(layout.pendingModel).toEqual(createContentEditorLayoutPreset("review", "strings"));
    // Another family keeps its own.
    expect(layout.startingPresetFor("visual")).toBe("visual");

    const next = new ContentEditorLayoutStore({
      readSavedLayout: () => null,
      readStartingPreset: (family) => (family === "strings" ? "review" : null),
    });
    next.openFamily("strings");
    expect(next.model).toEqual(createContentEditorLayoutPreset("review", "strings"));
    next.resetLayout();
    expect(next.pendingModel).toEqual(createContentEditorLayoutPreset("review", "strings"));
  });

  it("tucks an area away while none of its panels apply, and saves it as it was", () => {
    const arranged = moveContentEditorLayoutViewToSlot(
      createContentEditorLayoutPreset("visual", "visual"),
      "glossary",
      "bottom",
    );
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => arranged });
    layout.openFamily("visual");
    const opened = layout.model!;

    // An image opens: Glossary doesn't apply.
    layout.setUnavailableViews(["glossary", "unicode"]);
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(findLayoutViewTabset(layout.model!, "glossary")?.collapsed).toBe(true);
    expect(layout.savedModel).toEqual(opened);
    // Not a change to undo or announce.
    expect(layout.canUndo).toBe(false);
    expect(layout.lastChange).toBeNull();

    // A Markdown file opens: Glossary is back.
    layout.setUnavailableViews([]);
    layout.handleModelChanged(layout.pendingModel!, setModel);
    expect(layout.model).toEqual(opened);
  });

  it("ignores a saved starting layout that no longer exists", () => {
    const layout = new ContentEditorLayoutStore({
      readSavedLayout: () => null,
      readStartingPreset: () => "retired-preset",
    });
    expect(layout.startingPresetFor("strings")).toBe("sidebars");
  });
});

describe("ContentEditorLayoutPersistenceController", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves the latest layout per family after the debounce, and on dispose", () => {
    vi.useFakeTimers();
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    const controller = new ContentEditorLayoutPersistenceController(
      { layout },
      { storage, debounceMs: 100 },
    );
    controller.start();
    layout.openFamily("strings");
    expect(storage.setItem).not.toHaveBeenCalled();

    const collapsed = withRightCollapsed(layout.model!, true);
    layout.handleModelChanged(withRightCollapsed(layout.model!, false), userChange("move"));
    layout.handleModelChanged(collapsed, userChange("collapse"));
    vi.advanceTimersByTime(99);
    expect(storage.setItem).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    // The layout, its hidden panels, and when it was changed.
    expect(storage.setItem).toHaveBeenCalledTimes(3);
    expect(storage.setItem).toHaveBeenCalledWith(
      "content-editor-layout:v1:strings",
      JSON.stringify(collapsed),
    );
    // Panels the default leaves out count as hidden, so loading doesn't add them.
    expect(storage.setItem).toHaveBeenCalledWith(
      "content-editor-layout-hidden:v1:strings",
      JSON.stringify(["strings", "segment", "multilingual", "file-preview"]),
    );

    layout.handleModelChanged(layout.model!, userChange("move"));
    controller.dispose();
    expect(storage.setItem).toHaveBeenCalledTimes(6);
  });

  it("saves the starting layout someone picks", () => {
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    const controller = new ContentEditorLayoutPersistenceController(
      { layout },
      { storage, debounceMs: 60_000 },
    );
    controller.start();
    layout.openFamily("strings");
    layout.applyPreset("review");
    expect(storage.setItem).toHaveBeenCalledWith(
      "content-editor-layout-starting:v1:strings",
      "review",
    );
    controller.dispose();
  });

  it("neither loads nor saves a fixed layout", () => {
    vi.useFakeTimers();
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
    const layout = new ContentEditorLayoutStore(fixedContentEditorLayoutDeps("visual"));
    const controller = new ContentEditorLayoutPersistenceController(
      { layout },
      { storage, debounceMs: 0 },
    );
    controller.start();
    layout.openFamily("strings");
    layout.handleModelChanged(withRightCollapsed(layout.model!, true), userChange("collapse"));
    layout.setLocked(true);
    vi.runAllTimers();
    controller.dispose();

    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("saves Lock layout as soon as it changes", () => {
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    const controller = new ContentEditorLayoutPersistenceController({ layout }, { storage });
    controller.start();
    layout.setLocked(true);
    expect(storage.setItem).toHaveBeenCalledWith("content-editor-layout-locked:v1", "true");
    controller.dispose();
    expect(
      new ContentEditorLayoutStore({ readSavedLayout: () => null, readLocked: () => true }).locked,
    ).toBe(true);
  });

  it("starts a family without a saved layout from the files panel's collapsed state", () => {
    const layout = new ContentEditorLayoutStore({
      readSavedLayout: () => null,
      readInitialCollapsedSidebars: () => ({ left: true }),
    });
    layout.openFamily("strings");
    expect(layout.visibleViews).toEqual(["grid", "tm"]);
    expect(layout.isSlotCollapsed("left")).toBe(true);
    expect(layout.slotOf("right")).toBe("right");
  });

  it("asks the host to open views and toggle slots, building on pending changes", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");

    layout.toggleSlot("right");
    expect(layout.pendingModel && selectVisibleLayoutViews(layout.pendingModel)).toEqual([
      "files",
      "grid",
    ]);
    layout.openView("comments");
    expect(layout.pendingModel && selectVisibleLayoutViews(layout.pendingModel)).toEqual([
      "files",
      "grid",
      "comments",
    ]);

    layout.handleModelChanged(layout.pendingModel!, userChange("move"));
    layout.toggleView("files");
    expect(layout.pendingModel && selectVisibleLayoutViews(layout.pendingModel)).toEqual([
      "grid",
      "comments",
    ]);
  });

  it("maximizes the centre and restores it through the host", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");

    layout.toggleCenterMaximized();
    expect(layout.pendingModel?.maximizedTabsetId).toBe("center");
    // A second press before the host applies the first undoes it.
    layout.toggleCenterMaximized();
    expect(layout.pendingModel?.maximizedTabsetId).toBeUndefined();

    layout.toggleCenterMaximized();
    layout.handleModelChanged(layout.pendingModel!, userChange("set-model"));
    expect(layout.visibleViews).toEqual(["grid"]);
    // Layout shortcuts go on the undo stack like any other change.
    layout.undo();
    expect(layout.pendingModel?.maximizedTabsetId).toBeUndefined();
  });

  it("makes room for the wide view of a picture, and never saves that", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    layout.setWideForPicture(true);
    layout.handleModelChanged(layout.pendingModel!, userChange("set-model"));
    expect(layout.model?.maximizedTabsetId).toBe("center");
    expect(layout.savedModel?.maximizedTabsetId).toBeUndefined();

    layout.setWideForPicture(false);
    expect(layout.pendingModel?.maximizedTabsetId).toBeUndefined();
  });

  it("leaves a centre that someone maximized as it is after the wide view", () => {
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    layout.openFamily("strings");
    layout.toggleCenterMaximized();
    layout.handleModelChanged(layout.pendingModel!, userChange("set-model"));
    layout.setWideForPicture(true);
    layout.setWideForPicture(false);
    expect(layout.pendingModel).toBeNull();
    expect(layout.model?.maximizedTabsetId).toBe("center");
  });
});
