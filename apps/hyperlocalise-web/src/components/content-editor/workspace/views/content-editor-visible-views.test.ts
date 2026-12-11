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
  resolveContentEditorCompactVisibleViews,
  type ContentEditorCompactVisibleViewsLayout,
} from "./content-editor-visible-views";

const editing: ContentEditorCompactVisibleViewsLayout = {
  hasSelectedSegment: true,
  showsFilePane: false,
  compactPanel: "edit",
};

function visible(overrides: Partial<ContentEditorCompactVisibleViewsLayout> = {}) {
  return [...resolveContentEditorCompactVisibleViews({ ...editing, ...overrides })];
}

describe("resolveContentEditorCompactVisibleViews", () => {
  it("shows only the strings list when no string is selected", () => {
    expect(visible({ hasSelectedSegment: false })).toEqual(["strings"]);
    expect(visible({ hasSelectedSegment: false, showsFilePane: true })).toEqual(["strings"]);
  });

  it("shows only the selected tab of the narrow workspace", () => {
    expect(visible({ compactPanel: "edit" })).toEqual(["segment"]);
    expect(visible({ compactPanel: "queue" })).toEqual(["strings"]);
    expect(visible({ compactPanel: "ai" })).toEqual(CONTENT_EDITOR_DETAILS_VIEW_IDS);
  });

  it("shows only the file preview for visual files", () => {
    expect(visible({ showsFilePane: true, compactPanel: "ai" })).toEqual(["file-preview"]);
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
