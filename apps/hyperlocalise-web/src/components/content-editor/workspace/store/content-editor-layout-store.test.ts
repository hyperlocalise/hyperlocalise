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
import {
  createDefaultContentEditorLayout,
  selectVisibleLayoutViews,
  type ContentEditorLayoutModel,
} from "../views/content-editor-workspace-layout-model";
import { ContentEditorLayoutStore } from "./content-editor-layout-store";

function withRightCollapsed(model: ContentEditorLayoutModel, collapsed: boolean) {
  const copy: ContentEditorLayoutModel = JSON.parse(JSON.stringify(model));
  if (copy.root.type === "split") {
    const right = copy.root.children.find((child) => child.id === "right");
    if (right?.type === "tabset") right.collapsed = collapsed;
  }
  return copy;
}

const userChange = (reason: string) => ({ reason, isUserInteraction: true });

describe("ContentEditorLayoutStore", () => {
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
    layout.handleModelChanged(collapsed, userChange("collapse"));
    expect(layout.model).toBe(collapsed);
    expect(layout.isVisible("tm")).toBe(false);
    expect(layout.revision).toBe(1);

    // Selecting a tab isn't something to undo.
    layout.handleModelChanged(withRightCollapsed(collapsed, true), userChange("select"));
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
});

describe("ContentEditorLayoutPersistenceController", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves the latest layout per family after the debounce, and on dispose", () => {
    vi.useFakeTimers();
    const storage = { setItem: vi.fn() };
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
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(storage.setItem).toHaveBeenCalledWith(
      "content-editor-layout:v1:strings",
      JSON.stringify(collapsed),
    );

    layout.handleModelChanged(layout.model!, userChange("move"));
    controller.dispose();
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it("starts a family without a saved layout from the old panels' collapsed state", () => {
    const layout = new ContentEditorLayoutStore({
      readSavedLayout: () => null,
      readInitialCollapsedSidebars: () => ({ left: true, right: false }),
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
});
