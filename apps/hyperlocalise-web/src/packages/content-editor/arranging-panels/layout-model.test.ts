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

import { CONTENT_EDITOR_DETAILS_VIEW_IDS } from "./fixed-layouts";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS,
  contentEditorLayoutFamilyForFileFamily,
  contentEditorLayoutStorageKey,
  collapseContentEditorLayoutView,
  collectLayoutViewIds,
  createDefaultContentEditorLayout,
  hideContentEditorLayoutView,
  moveContentEditorLayoutViewToSlot,
  normalizeContentEditorLayout,
  openContentEditorLayoutView,
  placeContentEditorLayoutViewBeside,
  resizeContentEditorLayoutSide,
  selectVisibleLayoutViews,
  syncContentEditorEditorWithPreview,
  toggleContentEditorLayoutCenterMaximized,
  tuckUnavailableContentEditorLayoutAreas,
  untuckContentEditorLayoutAreas,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutTabset,
} from "./layout-model";
import { createContentEditorLayoutPreset } from "./starting-layouts";
import { findLayoutViewTabset, replaceLayoutTabsets, selectLayoutSlotOf } from "./layout-slots";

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

  it("puts every tool in the sidebar, TM first and glossary, guidelines, Unicode and activity last", () => {
    expect([...CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS].sort()).toEqual(
      [
        ...CONTENT_EDITOR_DETAILS_VIEW_IDS,
        "qa",
        "comments",
        "queries",
        "how-translated",
        "glossary",
        "guideline",
        "style-guide",
        "unicode",
        "activity",
      ].sort(),
    );
    expect(CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS[0]).toBe("tm");
    expect(CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS.slice(-5)).toEqual([
      "glossary",
      "guideline",
      "style-guide",
      "unicode",
      "activity",
    ]);
  });

  it("starts with today's side-by-side arrangement", () => {
    const model = createDefaultContentEditorLayout("strings");
    expect(center(model)?.tabs.map((tab) => tab.id)).toEqual(["grid"]);
    expect(selectVisibleLayoutViews(model)).toEqual(["files", "grid", "tm"]);
    const left = tabsets(model).find((tabset) => tabset.id === "left");
    expect(left?.tabs.map((tab) => tab.id)).toEqual(["files", "reference-files"]);
    expect(left?.collapsible).toBe(true);
    expect(left?.tabPlacement).toBe("left");
    expect(left?.keepWhenEmpty).toBe(true);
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

  it("lets tools be closed (hidden) but keeps surfaces in the centre", () => {
    for (const tabset of tabsets(createDefaultContentEditorLayout("visual"))) {
      for (const tab of tabset.tabs) {
        const isSurface = tabset.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID;
        expect(Boolean(tab.disableClose)).toBe(isSurface);
        expect(Boolean(tab.disableDrag)).toBe(isSurface);
      }
    }
  });

  it("puts back tools a saved layout is missing", () => {
    const saved = createDefaultContentEditorLayout("strings");
    const right = tabsets(saved).find((tabset) => tabset.id === "right")!;
    right.tabs = right.tabs.filter((tab) => tab.id !== "key" && tab.id !== "comments");
    const model = normalizeContentEditorLayout(JSON.parse(JSON.stringify(saved)), "strings");
    const restored = tabsets(model).find((tabset) => tabset.id === "right")!;
    expect(restored.tabs.map((tab) => tab.id)).toEqual(expect.arrayContaining(["key", "comments"]));
    expect(restored.tabs.some((tab) => tab.disableClose)).toBe(false);
  });

  it("doesn't put back tools that were hidden when the layout was saved", () => {
    const saved = hideContentEditorLayoutView(createDefaultContentEditorLayout("strings"), "qa");
    const model = normalizeContentEditorLayout(JSON.parse(JSON.stringify(saved)), "strings", {
      hiddenViews: ["qa"],
    });
    expect(collectLayoutViewIds(model).has("qa")).toBe(false);
    expect(collectLayoutViewIds(model).has("tm")).toBe(true);
  });

  it("hides a tool, pruning the tabset and split it empties", () => {
    const moved = moveContentEditorLayoutViewToSlot(
      createDefaultContentEditorLayout("strings"),
      "qa",
      "bottom",
    );
    expect(
      tabsets(moved)
        .find((tabset) => tabset.id === "bottom")
        ?.tabs.map((t) => t.id),
    ).toEqual(["qa"]);
    const hidden = hideContentEditorLayoutView(moved, "qa");
    expect(collectLayoutViewIds(hidden).has("qa")).toBe(false);
    expect(tabsets(hidden).map((tabset) => tabset.id)).toEqual(["left", "center", "right"]);
    expect(hidden.root.type === "split" && hidden.root.orientation).toBe("horizontal");
  });

  it("keeps the left sidebar as a drop target and the centre's last surface", () => {
    const base = createDefaultContentEditorLayout("strings");
    const noFiles = hideContentEditorLayoutView(
      hideContentEditorLayoutView(base, "files"),
      "reference-files",
    );
    expect(tabsets(noFiles).find((tabset) => tabset.id === "left")?.tabs).toEqual([]);
    expect(hideContentEditorLayoutView(base, "grid")).toBe(base);
    const visual = createDefaultContentEditorLayout("visual");
    const center = (model: typeof visual) =>
      tabsets(model).find((tabset) => tabset.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID)!;
    const withoutPreview = hideContentEditorLayoutView(visual, "file-preview");
    expect(center(withoutPreview).tabs.map((tab) => tab.id)).toEqual(["grid"]);
    expect(center(withoutPreview).selectedId).toBe("grid");
  });

  it("moves a tool to a slot and shows it there; surfaces don't move", () => {
    const base = createDefaultContentEditorLayout("strings");
    const moved = moveContentEditorLayoutViewToSlot(base, "comments", "left");
    const left = tabsets(moved).find((tabset) => tabset.id === "left")!;
    expect(left.tabs.map((tab) => tab.id)).toEqual(["files", "reference-files", "comments"]);
    expect(left.selectedId).toBe("comments");
    expect(
      tabsets(moved)
        .find((tabset) => tabset.id === "right")!
        .tabs.some((tab) => tab.id === "comments"),
    ).toBe(false);
    expect(moveContentEditorLayoutViewToSlot(moved, "comments", "left")).toBe(moved);
    expect(moveContentEditorLayoutViewToSlot(base, "grid", "left")).toBe(base);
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
    expect(selectVisibleLayoutViews(model)).toEqual(["files", "grid"]);

    const maximized = createDefaultContentEditorLayout("strings");
    maximized.maximizedTabsetId = "right";
    expect(selectVisibleLayoutViews(maximized)).toEqual(["tm"]);
  });

  it("starts each sidebar collapsed as asked", () => {
    const model = createDefaultContentEditorLayout("strings", { left: true, right: true });
    expect(selectVisibleLayoutViews(model)).toEqual(["grid"]);
  });

  it("gives a layout saved without the files panel a left sidebar for it", () => {
    const saved = createDefaultContentEditorLayout("strings");
    if (saved.root.type === "split") {
      saved.root.children = saved.root.children.filter((child) => child.id !== "left");
    }
    const model = normalizeContentEditorLayout(JSON.parse(JSON.stringify(saved)), "strings");
    const left = tabsets(model).find((tabset) => tabset.id === "left");
    expect(left?.tabs.map((tab) => tab.id)).toEqual(["files", "reference-files"]);
    expect(selectLayoutSlotOf(model, "left")).toBe("left");
  });

  it("adds only the panels a layout without a left sidebar doesn't have", () => {
    const saved = moveContentEditorLayoutViewToSlot(
      createDefaultContentEditorLayout("strings"),
      "files",
      "right",
    );
    if (saved.root.type === "split") {
      saved.root.children = saved.root.children.filter((child) => child.id !== "left");
    }
    const model = normalizeContentEditorLayout(JSON.parse(JSON.stringify(saved)), "strings");
    const placed = tabsets(model).flatMap((tabset) => tabset.tabs.map((tab) => tab.id));
    expect(placed.filter((id) => id === "files")).toHaveLength(1);
    expect(findLayoutViewTabset(model, "reference-files")?.id).toBe("left");
  });

  it("restores the sidebars' rail flags from a saved layout", () => {
    const saved = JSON.parse(JSON.stringify(createDefaultContentEditorLayout("strings")));
    for (const child of saved.root.children) {
      delete child.keepWhenEmpty;
      delete child.tabPlacement;
      delete child.collapsible;
    }
    const model = normalizeContentEditorLayout(saved, "strings");
    const left = tabsets(model).find((tabset) => tabset.id === "left");
    const right = tabsets(model).find((tabset) => tabset.id === "right");
    expect(left).toMatchObject({ collapsible: true, tabPlacement: "left", keepWhenEmpty: true });
    expect(right).toMatchObject({ collapsible: true, tabPlacement: "right" });
  });

  it("opens a view by selecting its tab and expanding its sidebar", () => {
    const model = createDefaultContentEditorLayout("strings", { right: true });
    const opened = openContentEditorLayoutView(model, "qa");
    const right = tabsets(opened).find((tabset) => tabset.id === "right");
    expect(right?.collapsed).toBe(false);
    expect(right?.selectedId).toBe("qa");
    expect(selectVisibleLayoutViews(opened)).toContain("qa");
  });

  it("puts a view the layout lacks in its default slot, joining a collapsed rail", () => {
    const model = createDefaultContentEditorLayout("strings", { right: true });
    const right = tabsets(model).find((tabset) => tabset.id === "right")!;
    right.tabs = right.tabs.filter((tab) => tab.id !== "key");
    const opened = openContentEditorLayoutView(model, "key");
    const joined = tabsets(opened).find((tabset) => tabset.id === "right");
    expect(joined?.tabs.at(-1)?.id).toBe("key");
    expect(joined?.selectedId).toBe("key");
    expect(joined?.collapsed).toBe(false);
  });

  it("opens a new panel at the edge when the default slot has none", () => {
    const model = createDefaultContentEditorLayout("strings");
    if (model.root.type === "split") {
      model.root.children = model.root.children.filter((child) => child.id !== "right");
    }
    // Key details' default slot is the right sidebar, which was removed above.
    const opened = openContentEditorLayoutView(model, "key");
    const right = tabsets(opened).find((tabset) => tabset.tabs.some((tab) => tab.id === "key"));
    expect(right && selectLayoutSlotOf(opened, right.id)).toBe("right");
    expect(right?.collapsible).toBe(true);
    expect(selectVisibleLayoutViews(opened)).toContain("key");
  });

  it("tucks a view's sidebar into its rail", () => {
    const model = createDefaultContentEditorLayout("strings");
    const collapsed = collapseContentEditorLayoutView(model, "files");
    expect(selectVisibleLayoutViews(collapsed)).toEqual(["grid", "tm"]);
    // The centre can't collapse.
    expect(collapseContentEditorLayoutView(model, "grid")).toBe(model);
  });

  it("maximizes the centre and restores it", () => {
    const model = createDefaultContentEditorLayout("strings");
    const maximized = toggleContentEditorLayoutCenterMaximized(model);
    expect(maximized.maximizedTabsetId).toBe(CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID);
    expect(selectVisibleLayoutViews(maximized)).toEqual(["grid"]);
    expect(toggleContentEditorLayoutCenterMaximized(maximized)).toEqual(model);
  });

  it("stacks two sidebar tools to show them at once, in the sidebar's place", () => {
    const base = createDefaultContentEditorLayout("strings");
    const placed = placeContentEditorLayoutViewBeside(base, "qa", "tm");

    expect(selectVisibleLayoutViews(placed)).toEqual(expect.arrayContaining(["tm", "qa"]));
    const right = tabsets(placed).find((tabset) => tabset.id === "right");
    expect(right?.tabs.map((tab) => tab.id)).not.toContain("qa");
    expect(right?.selectedId).toBe("tm");
    const qa = tabsets(placed).find((tabset) => tabset.tabs.some((tab) => tab.id === "qa"));
    expect(qa?.tabs).toHaveLength(1);
    expect(selectLayoutSlotOf(placed, qa!.id)).toBe("right");
    // Normalizing keeps it, so it saves and reloads.
    expect(collectLayoutViewIds(normalizeContentEditorLayout(placed, "strings"))).toEqual(
      collectLayoutViewIds(base),
    );
  });

  it("puts bottom panel tools next to each other", () => {
    const base = moveContentEditorLayoutViewToSlot(
      moveContentEditorLayoutViewToSlot(
        createDefaultContentEditorLayout("strings"),
        "qa",
        "bottom",
      ),
      "comments",
      "bottom",
    );
    const placed = placeContentEditorLayoutViewBeside(base, "comments", "qa");
    const qa = tabsets(placed).find((tabset) => tabset.tabs.some((tab) => tab.id === "qa"))!;
    const comments = tabsets(placed).find((tabset) =>
      tabset.tabs.some((tab) => tab.id === "comments"),
    )!;

    expect(qa.id).not.toBe(comments.id);
    expect(selectLayoutSlotOf(placed, comments.id)).toBe("bottom");
    expect(selectVisibleLayoutViews(placed)).toEqual(expect.arrayContaining(["qa", "comments"]));
  });

  it("leaves surfaces and a panel beside itself alone", () => {
    const base = createDefaultContentEditorLayout("strings");
    expect(placeContentEditorLayoutViewBeside(base, "grid", "tm")).toBe(base);
    expect(placeContentEditorLayoutViewBeside(base, "tm", "tm")).toBe(base);
  });

  it("opens the string editor with the file preview and tucks it away with the grid", () => {
    const visual = createContentEditorLayoutPreset("visual", "visual");
    const selectCentre = (model: ContentEditorLayoutModel, view: "grid" | "file-preview") =>
      replaceLayoutTabsets(model, (tabset) =>
        tabset.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID
          ? { ...tabset, selectedId: view }
          : tabset,
      );
    const editorCollapsed = (model: ContentEditorLayoutModel) =>
      Boolean(findLayoutViewTabset(model, "segment")?.collapsed);

    // The preset starts on the preview, with the editor open: nothing to change.
    expect(syncContentEditorEditorWithPreview(visual)).toBe(visual);

    const onGrid = syncContentEditorEditorWithPreview(selectCentre(visual, "grid"));
    expect(editorCollapsed(onGrid)).toBe(true);

    const backOnPreview = syncContentEditorEditorWithPreview(selectCentre(onGrid, "file-preview"));
    expect(editorCollapsed(backOnPreview)).toBe(false);
  });

  it("leaves layouts without the editor beside the preview alone", () => {
    const strings = createDefaultContentEditorLayout("strings");
    expect(syncContentEditorEditorWithPreview(strings)).toBe(strings);
  });
});

describe("tucking areas that don't apply to the open file", () => {
  // The Visual layout with Glossary alone at the bottom, the way someone might arrange it.
  const arranged = moveContentEditorLayoutViewToSlot(
    createContentEditorLayoutPreset("visual", "visual"),
    "glossary",
    "bottom",
  );
  const onImage = new Set(["glossary", "unicode"] as const);

  it("tucks an area whose panels all don't apply, and leaves the rest", () => {
    const tucked = tuckUnavailableContentEditorLayoutAreas(arranged, onImage);
    const bottom = findLayoutViewTabset(tucked, "glossary")!;
    expect(bottom.collapsed).toBe(true);
    expect(bottom.data?.autoTucked).toBe(true);
    // The right sidebar still has panels that apply, Unicode among them.
    expect(findLayoutViewTabset(tucked, "tm")).toEqual(findLayoutViewTabset(arranged, "tm"));
    // Nothing more to do: the same model back.
    expect(tuckUnavailableContentEditorLayoutAreas(tucked, onImage)).toBe(tucked);
  });

  it("opens the area again once a panel applies, as it was", () => {
    const tucked = tuckUnavailableContentEditorLayoutAreas(arranged, onImage);
    const back = tuckUnavailableContentEditorLayoutAreas(tucked, new Set());
    expect(back).toEqual(arranged);
    expect(untuckContentEditorLayoutAreas(tucked)).toEqual(arranged);
    expect(untuckContentEditorLayoutAreas(arranged)).toBe(arranged);
  });

  it("leaves an area someone tucked away themselves, and never tucks the centre", () => {
    const collapsed = replaceLayoutTabsets(arranged, (tabset) =>
      tabset.tabs.some((tab) => tab.data?.view === "glossary")
        ? { ...tabset, collapsed: true }
        : tabset,
    );
    expect(tuckUnavailableContentEditorLayoutAreas(collapsed, onImage)).toBe(collapsed);
    expect(
      tuckUnavailableContentEditorLayoutAreas(arranged, new Set(["file-preview", "grid"] as const)),
    ).toBe(arranged);
  });
});

describe("the job's reference files", () => {
  const none = new Set(["reference-files"] as const);
  const reading = openContentEditorLayoutView(
    createDefaultContentEditorLayout("strings"),
    "reference-files",
  );

  it("shows the files list in their place on a page without a job, and goes back", () => {
    const elsewhere = tuckUnavailableContentEditorLayoutAreas(reading, none);
    expect(selectVisibleLayoutViews(elsewhere)).toEqual(["files", "grid", "tm"]);
    expect(tuckUnavailableContentEditorLayoutAreas(elsewhere, none)).toBe(elsewhere);
    // The saved layout still has them open.
    expect(untuckContentEditorLayoutAreas(elsewhere)).toEqual(reading);
    expect(tuckUnavailableContentEditorLayoutAreas(elsewhere, new Set())).toEqual(reading);
  });

  it("stays on a panel someone picked meanwhile", () => {
    const elsewhere = tuckUnavailableContentEditorLayoutAreas(
      moveContentEditorLayoutViewToSlot(reading, "comments", "left"),
      none,
    );
    expect(selectVisibleLayoutViews(elsewhere)).toContain("comments");
    const back = tuckUnavailableContentEditorLayoutAreas(elsewhere, new Set());
    expect(selectVisibleLayoutViews(back)).toContain("comments");
  });

  it("widens their side at the cost of the centre", () => {
    const wide = { side: "480px", center: undefined };
    const sized = (model: ContentEditorLayoutModel) =>
      Object.fromEntries(tabsets(model).map((tabset) => [tabset.id, tabset.size]));
    const resized = { ...reading };
    if (resized.root.type === "split") {
      const sizes = [18, 60, 22];
      resized.root = {
        ...resized.root,
        children: resized.root.children.map((child, index) => ({ ...child, size: sizes[index] })),
      };
    }
    expect(sized(resizeContentEditorLayoutSide(resized, "reference-files", wide))).toEqual({
      left: "480px",
      center: undefined,
      right: 22,
    });
    const below = moveContentEditorLayoutViewToSlot(reading, "reference-files", "bottom");
    expect(resizeContentEditorLayoutSide(below, "reference-files", wide)).toBe(below);
  });
});
