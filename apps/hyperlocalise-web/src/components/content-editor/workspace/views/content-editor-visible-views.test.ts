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
  contentEditorVisibleViewsEqual,
  resolveContentEditorVisibleViews,
  type ContentEditorVisibleViewsLayout,
} from "./content-editor-visible-views";

const comfortable: ContentEditorVisibleViewsLayout = {
  viewMode: "comfortable",
  isCompact: false,
  compactPanel: "edit",
  multilingualViewAvailable: false,
  hasSelectedSegment: true,
  detailsPanelCollapsed: false,
  detailsTab: "details",
  hasUnicodeTab: true,
};

function visible(overrides: Partial<ContentEditorVisibleViewsLayout> = {}) {
  return [...resolveContentEditorVisibleViews({ ...comfortable, ...overrides })];
}

describe("resolveContentEditorVisibleViews", () => {
  it("shows strings, the editor and the Details stack in Comfortable", () => {
    expect(visible()).toEqual(["strings", "segment", ...CONTENT_EDITOR_DETAILS_VIEW_IDS]);
  });

  it("hides the Details stack when the Details panel is collapsed", () => {
    expect(visible({ detailsPanelCollapsed: true })).toEqual(["strings", "segment"]);
  });

  it("shows only the strings list when no string is selected", () => {
    expect(visible({ hasSelectedSegment: false })).toEqual(["strings"]);
  });

  it("shows only the selected tab of the narrow workspace", () => {
    expect(visible({ isCompact: true, compactPanel: "edit" })).toEqual(["segment"]);
    expect(visible({ isCompact: true, compactPanel: "queue" })).toEqual(["strings"]);
    expect(visible({ isCompact: true, compactPanel: "ai" })).toEqual(
      CONTENT_EDITOR_DETAILS_VIEW_IDS,
    );
  });

  it("shows the Details stack beside the grid only on the Details tab", () => {
    const sideBySide = { viewMode: "side-by-side" } as const;
    expect(visible(sideBySide)).toEqual(["grid", ...CONTENT_EDITOR_DETAILS_VIEW_IDS]);
    expect(visible({ ...sideBySide, detailsTab: "qa" })).toEqual(["grid"]);
    expect(visible({ ...sideBySide, detailsTab: "comments" })).toEqual(["grid"]);
    expect(visible({ ...sideBySide, detailsTab: "unicode" })).toEqual(["grid"]);
    expect(visible({ ...sideBySide, detailsPanelCollapsed: true })).toEqual(["grid"]);
  });

  it("counts a side-by-side tab the string doesn't offer as Details", () => {
    expect(
      visible({ viewMode: "side-by-side", detailsTab: "unicode", hasUnicodeTab: false }),
    ).toEqual(["grid", ...CONTENT_EDITOR_DETAILS_VIEW_IDS]);
  });

  it("shows only the file preview in the file view", () => {
    expect(visible({ viewMode: "file" })).toEqual(["file-preview"]);
    expect(visible({ viewMode: "file", isCompact: true, compactPanel: "ai" })).toEqual([
      "file-preview",
    ]);
  });

  it("shows only the multilingual grid in All languages", () => {
    expect(visible({ viewMode: "multilingual", multilingualViewAvailable: true })).toEqual([
      "multilingual",
    ]);
  });
});

describe("contentEditorVisibleViewsEqual", () => {
  it("compares views regardless of order", () => {
    expect(contentEditorVisibleViewsEqual(new Set(["tm", "key"]), new Set(["key", "tm"]))).toBe(
      true,
    );
    expect(contentEditorVisibleViewsEqual(new Set(["tm"]), new Set(["tm", "key"]))).toBe(false);
  });
});
