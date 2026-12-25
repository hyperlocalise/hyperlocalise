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

import { MultilingualDrafts } from "@/components/content-editor/multilingual/store/content-editor-multilingual-drafts-store";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorPanelLocaleStore } from "./content-editor-panel-locale-store";

const spacing: ContentEditorFormatCheck = {
  id: "qa-1",
  label: "Spacing",
  status: "warn",
  message: "Check spacing",
};

function focusedStore() {
  const drafts = new MultilingualDrafts();
  const store = new ContentEditorPanelLocaleStore(drafts);
  store.setFocus({ segmentId: "seg-1", locale: "fr-FR", cellKey: "cell", text: "Bonjour" });
  return { drafts, store };
}

describe("panel locale store", () => {
  it("shows the followed cell's results and keeps other languages apart", () => {
    const { store } = focusedStore();
    store.startLookup("seg-1", "fr-FR");
    store.startCheck("seg-1", "de-DE");
    expect(store.entry).toMatchObject({ concordanceLoading: true, checking: false });

    store.finishLookup("seg-1", "fr-FR", { glossaryTerms: [], translationMemoryMatches: [] });
    expect(store.entry).toMatchObject({
      concordanceLoading: false,
      concordance: { glossaryTerms: [] },
    });
    expect(store.entryFor("seg-1", "de-DE")?.checking).toBe(true);
  });

  it("keeps the last checks when a check fails", () => {
    const { store } = focusedStore();
    store.finishCheck("seg-1", "fr-FR", [spacing]);
    store.startCheck("seg-1", "fr-FR");
    store.finishCheck("seg-1", "fr-FR");

    expect(store.entry?.checking).toBe(false);
    expect(store.entry?.formatChecks?.[0]?.id).toBe("qa-1");
  });

  it("puts text in the cell's draft without saving it", () => {
    const { drafts, store } = focusedStore();
    store.changeText("Salut");

    expect(store.text).toBe("Salut");
    expect(store.savedText).toBe("Bonjour");
    expect(drafts.cells.get("cell")?.dirty).toBe(true);
  });

  it("changes nothing when no cell is followed", () => {
    const { drafts, store } = focusedStore();
    store.setFocus(null);

    expect(store.changeText("Salut")).toBeNull();
    expect(drafts.cells.size).toBe(0);
  });

  it("forgets the cell and its results when the file changes", () => {
    const { store } = focusedStore();
    store.setCommentCount("seg-1", "fr-FR", 2);
    store.resetForFileScope();

    expect(store.focus).toBeNull();
    expect(store.entries.size).toBe(0);
  });
});
