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

import { describeContentEditorLayoutChange } from "./content-editor-layout-change-summary";
import {
  createContentEditorLayoutViewTab,
  createDefaultContentEditorLayout,
  hideContentEditorLayoutView,
  moveContentEditorLayoutViewToSlot,
  type ContentEditorLayoutModel,
} from "./content-editor-workspace-layout-model";

const base = createDefaultContentEditorLayout("strings");

/** QA dropped on the centre's right edge: a new tabset between the grid and the right sidebar. */
function qaBesideGrid(): ContentEditorLayoutModel {
  const without = hideContentEditorLayoutView(base, "qa");
  if (without.root.type !== "split") throw new Error("expected a split");
  const children = [...without.root.children];
  children.splice(2, 0, {
    type: "tabset",
    id: "qa-tabset",
    selectedId: "qa",
    tabs: [createContentEditorLayoutViewTab("qa")],
  });
  return { ...without, root: { ...without.root, children } };
}

describe("describeContentEditorLayoutChange", () => {
  it("names the panel a drag moved, next to its neighbour", () => {
    expect(describeContentEditorLayoutChange(base, qaBesideGrid(), "move")).toEqual({
      kind: "beside",
      view: "qa",
      neighbor: "grid",
    });
  });

  it("says a panel joined another as a tab", () => {
    const next = moveContentEditorLayoutViewToSlot(base, "qa", "left");
    expect(describeContentEditorLayoutChange(base, next, "move")).toEqual({
      kind: "joined",
      view: "qa",
      neighbor: "files",
    });
  });

  it("says a closed panel is hidden, and one dragged to a window popped out", () => {
    const next = hideContentEditorLayoutView(base, "qa");
    expect(describeContentEditorLayoutChange(base, next, "close")).toEqual({
      kind: "hidden",
      view: "qa",
    });
    expect(describeContentEditorLayoutChange(base, next, "transfer")).toEqual({
      kind: "popped-out",
      view: "qa",
    });
  });

  it("says a floated panel floats", () => {
    const without = hideContentEditorLayoutView(base, "qa");
    const next: ContentEditorLayoutModel = {
      ...without,
      floating: [
        {
          type: "tabset",
          id: "float-qa",
          selectedId: "qa",
          tabs: [createContentEditorLayoutViewTab("qa")],
          x: 10,
          y: 10,
          width: 200,
          height: 200,
        },
      ],
    };
    expect(describeContentEditorLayoutChange(base, next, "float")).toEqual({
      kind: "floated",
      view: "qa",
    });
  });

  it("gives no toast for collapsing, resizing or a change that moves nothing", () => {
    expect(describeContentEditorLayoutChange(base, base, "collapse")).toBeNull();
    expect(describeContentEditorLayoutChange(base, base, "resize")).toBeNull();
    expect(describeContentEditorLayoutChange(base, base, "move")).toBeNull();
  });
});
