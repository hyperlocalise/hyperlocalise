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
  CONTENT_EDITOR_LAYOUT_PRESET_IDS,
  CONTENT_EDITOR_LAYOUT_SEGMENT_TABSET_ID,
  contentEditorLayoutDefaultPreset,
  createContentEditorLayoutPreset,
} from "./content-editor-layout-presets";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS,
  CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS,
  collectLayoutViewIds,
  normalizeContentEditorLayout,
  selectVisibleLayoutViews,
} from "./content-editor-workspace-layout-model";
import {
  listLayoutTabsets,
  selectLayoutSlotOf,
  setLayoutSlotCollapsed,
} from "./content-editor-workspace-layout-slots";

describe("content editor layout presets", () => {
  it.each(CONTENT_EDITOR_LAYOUT_PRESET_IDS)(
    "%s places every tool, keeps a centre and survives a save",
    (preset) => {
      for (const family of ["strings", "visual"] as const) {
        const model = createContentEditorLayoutPreset(preset, family);
        const ids = collectLayoutViewIds(model);
        for (const view of [
          ...CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS,
          ...CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS,
        ]) {
          expect(ids.has(view)).toBe(true);
        }
        const tabsets = listLayoutTabsets(model.root);
        expect(new Set(tabsets.map((tabset) => tabset.id)).size).toBe(tabsets.length);
        expect(tabsets.some((tabset) => tabset.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID)).toBe(
          true,
        );
        const saved = normalizeContentEditorLayout(JSON.parse(JSON.stringify(model)), family);
        expect(selectVisibleLayoutViews(saved)).toEqual(selectVisibleLayoutViews(model));
      }
    },
  );

  it("arranges each preset as described", () => {
    const visible = (preset: (typeof CONTENT_EDITOR_LAYOUT_PRESET_IDS)[number]) =>
      selectVisibleLayoutViews(createContentEditorLayoutPreset(preset, "strings"));
    expect(visible("sidebars")).toEqual(["files", "grid", "tm"]);
    expect(visible("focus")).toEqual(["segment", "tm"]);
    expect(visible("grid-context")).toEqual(["context", "grid", "tm", "qa"]);
    expect(visible("review")).toEqual(["grid", "qa", "comments"]);
    expect(visible("visual")).toEqual(["file-preview", "segment"]);
    expect(visible("all-languages")).toEqual(["multilingual", "tm"]);

    const gridContext = createContentEditorLayoutPreset("grid-context", "strings");
    expect(selectLayoutSlotOf(gridContext, "top")).toBe("top");
    expect(selectLayoutSlotOf(gridContext, "right-checks")).toBe("right");
    const visual = createContentEditorLayoutPreset("visual", "visual");
    // The segment editor is docked on the right, and tucks away with the right sidebar.
    expect(selectLayoutSlotOf(visual, CONTENT_EDITOR_LAYOUT_SEGMENT_TABSET_ID)).toBe("right");
    expect(selectVisibleLayoutViews(setLayoutSlotCollapsed(visual, "right", true))).toEqual([
      "file-preview",
    ]);
    const review = createContentEditorLayoutPreset("review", "strings");
    expect(selectLayoutSlotOf(review, "bottom-comments")).toBe("bottom");
  });

  it("keeps the old panels' collapsed state for Sidebars", () => {
    const model = createContentEditorLayoutPreset("sidebars", "strings", { left: true });
    expect(selectVisibleLayoutViews(model)).toEqual(["grid", "tm"]);
  });

  it("starts each family on its default preset", () => {
    expect(contentEditorLayoutDefaultPreset("strings")).toBe("sidebars");
    expect(contentEditorLayoutDefaultPreset("visual")).toBe("visual");
  });
});
