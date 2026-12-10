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
// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  CONTENT_EDITOR_DENSITY_STORAGE_KEY,
  QUEUE_ROW_HEIGHT,
  SIDE_BY_SIDE_ROW_HEIGHT,
  readContentEditorDensity,
  writeContentEditorDensity,
} from "./content-editor-density";
import { ContentEditorWorkspaceUiStore } from "./store/content-editor-workspace-ui-store";

describe("content editor density", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defaults to Comfortable", () => {
    expect(readContentEditorDensity()).toBe("comfortable");
  });

  it("ignores a stored value it does not know", () => {
    window.localStorage.setItem(CONTENT_EDITOR_DENSITY_STORAGE_KEY, "dense");

    expect(readContentEditorDensity()).toBe("comfortable");
  });

  it("keeps the density the store sets for the next visit", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    ui.setDensity("compact");

    expect(ui.density).toBe("compact");
    expect(readContentEditorDensity()).toBe("compact");
    expect(new ContentEditorWorkspaceUiStore().density).toBe("compact");
  });

  it("reads back what was written", () => {
    writeContentEditorDensity("compact");

    expect(readContentEditorDensity()).toBe("compact");
  });

  it("estimates shorter rows in Compact", () => {
    expect(SIDE_BY_SIDE_ROW_HEIGHT.compact).toBeLessThan(SIDE_BY_SIDE_ROW_HEIGHT.comfortable);
    expect(QUEUE_ROW_HEIGHT.compact).toBeLessThan(QUEUE_ROW_HEIGHT.comfortable);
  });
});
