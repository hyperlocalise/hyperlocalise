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
import { describe, expect, it } from "vite-plus/test";

import { CONTENT_EDITOR_DETAILS_VIEW_IDS } from "./content-editor-view-layouts";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS,
  contentEditorLayoutFamilyForFileFamily,
  contentEditorLayoutStorageKey,
  createDefaultContentEditorLayout,
  contentEditorLayoutSlotOf,
  normalizeContentEditorLayout,
  selectVisibleLayoutViews,
  toggleContentEditorLayoutCenterMaximized,
  toggleContentEditorLayoutSlot,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutTabset,
} from "./content-editor-workspace-layout-model";

function tabsets(model: ContentEditorLayoutModel): ContentEditorLayoutTabset[] {
  const found: ContentEditorLayoutTabset[] = [];
  const visit = (node: ContentEditorLayoutModel["root"]) => {
    if (node.type === "tabset") {
      found.push(node);
    } else {
      node.children.forEach(visit);
    }
  };
  visit(model.root);
  return found;
}

function center(model: ContentEditorLayoutModel) {
  return tabsets(model).find((tabset) => tabset.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID);
}

describe("content editor layout model", () => {
  it("maps file families to layout families", () => {
    expect(contentEditorLayoutFamilyForFileFamily("text")).toBe("strings");
    expect(contentEditorLayoutFamilyForFileFamily("pdf-segments")).toBe("strings");
    expect(contentEditorLayoutFamilyForFileFamily("image")).toBe("visual");
    expect(contentEditorLayoutFamilyForFileFamily("document")).toBe("visual");
  });

  it("keys saved layouts by family", () => {
    expect(contentEditorLayoutStorageKey("strings")).toBe("content-editor-layout:v1:strings");
  });

  it("puts every Details tool, QA checks and comments in the sidebar, TM first", () => {
    expect([...CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS].sort()).toEqual(
      [...CONTENT_EDITOR_DETAILS_VIEW_IDS, "qa", "comments"].sort(),
    );
    expect(CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS[0]).toBe("tm");
  });

  it("starts with today's side-by-side arrangement", () => {
    const model = createDefaultContentEditorLayout("strings");
    expect(center(model)?.tabs.map((tab) => tab.id)).toEqual(["grid"]);
    expect(selectVisibleLayoutViews(model)).toEqual(["grid", "tm"]);
    const right = tabsets(model).find((tabset) => tabset.id === "right");
    expect(right?.tabs.map((tab) => tab.id)).toEqual(CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS);
    expect(right?.collapsible).toBe(true);
    expect(right?.tabPlacement).toBe("right");
  });

  it("keeps the centre's surfaces from being closed or dragged", () => {
    for (const tab of center(createDefaultContentEditorLayout("visual"))!.tabs) {
      expect(tab.disableClose).toBe(true);
      expect(tab.disableDrag).toBe(true);
    }
  });

  it("keeps every tool from being closed, so none can be lost", () => {
    for (const tabset of tabsets(createDefaultContentEditorLayout("strings"))) {
      for (const tab of tabset.tabs) {
        expect(tab.disableClose).toBe(true);
      }
    }
  });

  it("puts back tools a saved layout is missing", () => {
    const saved = createDefaultContentEditorLayout("strings");
    const right = tabsets(saved).find((tabset) => tabset.id === "right")!;
    right.tabs = right.tabs.filter((tab) => tab.id !== "context" && tab.id !== "comments");
    const model = normalizeContentEditorLayout(JSON.parse(JSON.stringify(saved)), "strings");
    const restored = tabsets(model).find((tabset) => tabset.id === "right")!;
    expect(restored.tabs.map((tab) => tab.id)).toEqual(
      expect.arrayContaining(["context", "comments"]),
    );
    expect(restored.tabs.every((tab) => tab.disableClose)).toBe(true);
  });

  it("falls back to the default for a corrupt or missing saved layout", () => {
    const fallback = createDefaultContentEditorLayout("strings");
    expect(normalizeContentEditorLayout(null, "strings")).toEqual(fallback);
    expect(normalizeContentEditorLayout("not json", "strings")).toEqual(fallback);
    expect(normalizeContentEditorLayout({ version: 99, root: {} }, "strings")).toEqual(fallback);
  });

  it("round-trips a saved layout", () => {
    const saved = JSON.parse(JSON.stringify(createDefaultContentEditorLayout("visual")));
    expect(selectVisibleLayoutViews(normalizeContentEditorLayout(saved, "visual"))).toEqual(
      selectVisibleLayoutViews(createDefaultContentEditorLayout("visual")),
    );
  });

  it("drops views that no longer exist", () => {
    const saved = createDefaultContentEditorLayout("strings");
    const right = tabsets(saved).find((tabset) => tabset.id === "right")!;
    right.tabs.push({ id: "retired-view", data: { view: "retired-view" as never } });
    const model = normalizeContentEditorLayout(saved, "strings");
    const ids = tabsets(model).flatMap((tabset) => tabset.tabs.map((tab) => tab.id));
    expect(ids).not.toContain("retired-view");
    expect(ids).toContain("tm");
  });

  it("falls back to the default when the centre is missing", () => {
    const saved = {
      version: 1,
      root: { type: "tabset", id: "right", tabs: [{ id: "tm", data: { view: "tm" } }] },
    };
    expect(normalizeContentEditorLayout(saved, "strings")).toEqual(
      createDefaultContentEditorLayout("strings"),
    );
  });

  it("gives an emptied centre its surfaces back", () => {
    const saved = createDefaultContentEditorLayout("strings");
    const savedCenter = center(saved)!;
    savedCenter.tabs = [{ id: "retired-surface", data: { view: "retired-surface" as never } }];
    savedCenter.keepWhenEmpty = true;
    const model = normalizeContentEditorLayout(saved, "strings");
    expect(center(model)?.tabs.map((tab) => tab.id)).toEqual(["grid"]);
  });

  it("leaves out collapsed tabsets and those under a maximized one", () => {
    const model = createDefaultContentEditorLayout("strings");
    tabsets(model).find((tabset) => tabset.id === "right")!.collapsed = true;
    expect(selectVisibleLayoutViews(model)).toEqual(["grid"]);

    const maximized = createDefaultContentEditorLayout("strings");
    maximized.maximizedTabsetId = "right";
    expect(selectVisibleLayoutViews(maximized)).toEqual(["tm"]);
  });

  describe("slots", () => {
    /** Files on the left, Grid above QA in the middle, the Details tools on the right. */
    function fourSlotLayout(): ContentEditorLayoutModel {
      const model = createDefaultContentEditorLayout("strings");
      if (model.root.type !== "split") throw new Error("expected a split");
      const [centerTabset, right] = model.root.children;
      model.root.children = [
        {
          type: "tabset",
          id: "left",
          collapsible: true,
          tabPlacement: "left",
          tabs: [{ id: "files", data: { view: "files" } }],
        },
        {
          type: "split",
          id: "middle",
          orientation: "vertical",
          children: [
            centerTabset!,
            {
              type: "tabset",
              id: "bottom",
              collapsible: true,
              tabs: [{ id: "qa", data: { view: "qa" } }],
            },
          ],
        },
        right!,
      ];
      return model;
    }

    it("names each area by its side of the centre", () => {
      const model = fourSlotLayout();
      expect(contentEditorLayoutSlotOf(model, "left")).toBe("left");
      expect(contentEditorLayoutSlotOf(model, "right")).toBe("right");
      expect(contentEditorLayoutSlotOf(model, "bottom")).toBe("bottom");
      expect(contentEditorLayoutSlotOf(model, CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID)).toBeNull();
      expect(contentEditorLayoutSlotOf(model, "missing")).toBeNull();
    });

    it("reads left as after the centre in a right-to-left layout", () => {
      const model = fourSlotLayout();
      expect(contentEditorLayoutSlotOf(model, "left", { isRtl: true })).toBe("right");
      expect(contentEditorLayoutSlotOf(model, "right", { isRtl: true })).toBe("left");
      expect(contentEditorLayoutSlotOf(model, "bottom", { isRtl: true })).toBe("bottom");
    });

    it("collapses an area's panels, then opens them again", () => {
      const model = fourSlotLayout();
      const collapsed = toggleContentEditorLayoutSlot(model, "bottom")!;
      expect(tabsets(collapsed).find((tabset) => tabset.id === "bottom")?.collapsed).toBe(true);
      expect(selectVisibleLayoutViews(collapsed)).not.toContain("qa");

      const opened = toggleContentEditorLayoutSlot(collapsed, "bottom")!;
      expect(tabsets(opened).find((tabset) => tabset.id === "bottom")?.collapsed).toBe(false);
      expect(selectVisibleLayoutViews(opened)).toContain("qa");
    });

    it("toggles the area on the person's left in a right-to-left layout", () => {
      const model = fourSlotLayout();
      const toggled = toggleContentEditorLayoutSlot(model, "left", { isRtl: true })!;
      expect(tabsets(toggled).find((tabset) => tabset.id === "right")?.collapsed).toBe(true);
      expect(tabsets(toggled).find((tabset) => tabset.id === "left")?.collapsed).toBeFalsy();
    });

    it("has nothing to toggle where there's no area", () => {
      const model = createDefaultContentEditorLayout("strings");
      expect(toggleContentEditorLayoutSlot(model, "left")).toBeNull();
      expect(toggleContentEditorLayoutSlot(model, "bottom")).toBeNull();
    });

    it("maximizes the centre and restores it", () => {
      const model = createDefaultContentEditorLayout("strings");
      const maximized = toggleContentEditorLayoutCenterMaximized(model);
      expect(maximized.maximizedTabsetId).toBe(CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID);
      expect(selectVisibleLayoutViews(maximized)).toEqual(["grid"]);
      expect(toggleContentEditorLayoutCenterMaximized(maximized)).toEqual(model);
    });
  });
});
