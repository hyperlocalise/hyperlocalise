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

import {
  createDefaultContentEditorLayout,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutNode,
  type ContentEditorLayoutTabset,
} from "./content-editor-workspace-layout-model";
import {
  findLayoutTabset,
  insertLayoutTabsetAtEdge,
  isLayoutSlotCollapsed,
  selectLayoutSlotOf,
  selectLayoutSlotTabsets,
  setLayoutSlotCollapsed,
} from "./content-editor-workspace-layout-slots";

function tabset(id: string, extra: Partial<ContentEditorLayoutTabset> = {}) {
  return { type: "tabset", id, tabs: [], ...extra } as ContentEditorLayoutTabset;
}

function split(
  id: string,
  orientation: "horizontal" | "vertical",
  children: ContentEditorLayoutNode[],
): ContentEditorLayoutNode {
  return { type: "split", id, orientation, children };
}

function model(root: ContentEditorLayoutNode, floating?: ContentEditorLayoutTabset[]) {
  return { version: 1, root, ...(floating ? { floating } : {}) } as ContentEditorLayoutModel;
}

describe("content editor layout slots", () => {
  it("puts the default sidebars left and right of the centre", () => {
    const layout = createDefaultContentEditorLayout("strings");
    expect(selectLayoutSlotOf(layout, "left")).toBe("left");
    expect(selectLayoutSlotOf(layout, "center")).toBe("center");
    expect(selectLayoutSlotOf(layout, "right")).toBe("right");
  });

  it("derives top and bottom from a vertical split", () => {
    const layout = model(split("root", "vertical", [tabset("a"), tabset("center"), tabset("b")]));
    expect(selectLayoutSlotOf(layout, "a")).toBe("top");
    expect(selectLayoutSlotOf(layout, "b")).toBe("bottom");
  });

  it("uses the first split shared with the centre, not the tabset's own split", () => {
    // A bottom panel under the centre, inside a row with a right sidebar.
    const layout = model(
      split("root", "horizontal", [
        split("main", "vertical", [tabset("center"), tabset("bottom-panel")]),
        split("side", "vertical", [tabset("upper"), tabset("lower")]),
      ]),
    );
    expect(selectLayoutSlotOf(layout, "bottom-panel")).toBe("bottom");
    expect(selectLayoutSlotOf(layout, "upper")).toBe("right");
    expect(selectLayoutSlotOf(layout, "lower")).toBe("right");
  });

  it("has no slot for floating tabsets and unknown ids", () => {
    const layout = model(split("root", "horizontal", [tabset("center"), tabset("right")]), [
      tabset("floating"),
    ]);
    expect(selectLayoutSlotOf(layout, "floating")).toBeNull();
    expect(selectLayoutSlotOf(layout, "missing")).toBeNull();
  });

  it("is collapsed when every tabset in the slot is, or there is none", () => {
    const layout = createDefaultContentEditorLayout("strings", { right: true });
    expect(isLayoutSlotCollapsed(layout, "right")).toBe(true);
    expect(isLayoutSlotCollapsed(layout, "left")).toBe(false);
    expect(isLayoutSlotCollapsed(layout, "bottom")).toBe(true);
  });

  it("collapses and expands only the collapsible tabsets in a slot", () => {
    const layout = model(
      split("root", "horizontal", [
        tabset("center"),
        split("side", "vertical", [tabset("a", { collapsible: true }), tabset("b")]),
      ]),
    );
    const collapsed = setLayoutSlotCollapsed(layout, "right", true);
    expect(findLayoutTabset(collapsed.root, "a")?.collapsed).toBe(true);
    expect(findLayoutTabset(collapsed.root, "b")?.collapsed).toBeUndefined();
    expect(setLayoutSlotCollapsed(layout, "left", true)).toBe(layout);
  });

  it("adds a tabset at an edge, beside everything else", () => {
    const layout = createDefaultContentEditorLayout("strings");
    const withBottom = insertLayoutTabsetAtEdge(layout, tabset("panel"), "bottom");
    expect(withBottom.root.type === "split" && withBottom.root.orientation).toBe("vertical");
    expect(selectLayoutSlotOf(withBottom, "panel")).toBe("bottom");
    expect(selectLayoutSlotOf(withBottom, "left")).toBe("left");

    const withLeft = insertLayoutTabsetAtEdge(layout, tabset("panel"), "left");
    expect(selectLayoutSlotTabsets(withLeft, "left").map((found) => found.id)).toEqual([
      "panel",
      "left",
    ]);
  });
});
