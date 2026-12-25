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

import { CONTENT_EDITOR_DETAILS_SECTION_ORDER } from "@/packages/content-editor/describing-keys/details-sections-store";

import {
  CONTENT_EDITOR_COMPACT_LAYOUT,
  CONTENT_EDITOR_DETAILS_VIEW_IDS,
  CONTENT_EDITOR_FILE_LAYOUT,
  CONTENT_EDITOR_FILES_LAYOUT,
} from "@/packages/content-editor/arranging-panels/fixed-layouts";
import { CONTENT_EDITOR_VIEW_MODULES } from "./content-editor-view-modules";
import { CONTENT_EDITOR_BUNDLED_VIEWS } from "./content-editor-view-outlet";
import {
  CONTENT_EDITOR_VIEWS,
  getContentEditorView,
} from "@/packages/content-editor/arranging-panels/panels";

describe("content editor view registry", () => {
  it("registers each view once", () => {
    const ids = CONTENT_EDITOR_VIEWS.map((view) => view.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("registers every Details section as a tool view", () => {
    for (const id of CONTENT_EDITOR_DETAILS_SECTION_ORDER) {
      expect(getContentEditorView(id).kind).toBe("tool");
    }
  });

  it("keeps work surfaces in the centre", () => {
    for (const id of ["segment", "grid", "multilingual", "file-preview"] as const) {
      const view = getContentEditorView(id);
      expect(view.kind).toBe("surface");
      expect(view.defaultSlot).toBe("center");
    }
  });

  it("loads each view as a component module", async () => {
    for (const view of CONTENT_EDITOR_VIEWS) {
      const module = await CONTENT_EDITOR_VIEW_MODULES[view.id]();
      // Observer views are memo objects; plain views are functions.
      expect(["function", "object"]).toContain(typeof module.default);
      expect(module.default).toBeTruthy();
    }
  });

  it("bundles the same components the registry loads", async () => {
    for (const [id, component] of Object.entries(CONTENT_EDITOR_BUNDLED_VIEWS)) {
      const module =
        await CONTENT_EDITOR_VIEW_MODULES[id as keyof typeof CONTENT_EDITOR_BUNDLED_VIEWS]();
      expect(module.default).toBe(component);
    }
  });

  it("describes the fixed panes with registered views", () => {
    const panes = [
      ...Object.values(CONTENT_EDITOR_COMPACT_LAYOUT.panes),
      ...Object.values(CONTENT_EDITOR_FILE_LAYOUT.panes),
      ...Object.values(CONTENT_EDITOR_FILES_LAYOUT.panes),
    ];
    for (const ids of panes) {
      for (const id of ids) {
        expect(getContentEditorView(id).id).toBe(id);
      }
    }
    expect(CONTENT_EDITOR_COMPACT_LAYOUT.panes.intelligence).toEqual(
      CONTENT_EDITOR_DETAILS_VIEW_IDS,
    );
  });

  it("marks text-only tools unavailable for images and videos", () => {
    for (const fileFamily of ["image", "video"] as const) {
      expect(getContentEditorView("source").availableFor({ fileFamily })).toBe(false);
      expect(getContentEditorView("glossary").availableFor({ fileFamily })).toBe(false);
      expect(getContentEditorView("unicode").availableFor({ fileFamily })).toBe(false);
      expect(getContentEditorView("tm").availableFor({ fileFamily })).toBe(true);
      expect(getContentEditorView("activity").availableFor({ fileFamily })).toBe(true);
    }
    expect(getContentEditorView("glossary").availableFor({ fileFamily: "text" })).toBe(true);
    expect(getContentEditorView("unicode").availableFor({ fileFamily: "text" })).toBe(true);
  });

  it("offers Source text only where the source can be edited", () => {
    const source = getContentEditorView("source");

    expect(source.availableFor({ fileFamily: "text", canEditSourceText: true })).toBe(true);
    expect(source.availableFor({ fileFamily: "text", canEditSourceText: false })).toBe(false);
    // Before a string loads nothing is known, so nothing is hidden yet.
    expect(source.availableFor({ fileFamily: "text" })).toBe(true);
  });
});
