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
import { describe, expect, it, vi } from "vite-plus/test";

import { MultilingualDrafts } from "@/components/content-editor/multilingual/content-editor-multilingual-drafts";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/components/content-editor/shared/types";

import { ContentEditorPanelLocaleStore } from "./content-editor-panel-locale-store";

const segment = {
  id: "seg-1",
  key: "greeting",
  sourceText: "Hello",
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  targetText: "Bonjour",
} as ContentEditorSegment;

function focusedStore() {
  const drafts = new MultilingualDrafts();
  const store = new ContentEditorPanelLocaleStore(drafts);
  store.setFocus({ segmentId: "seg-1", locale: "fr-FR", cellKey: "cell", text: "Bonjour" });
  return { drafts, store };
}

describe("panel locale store", () => {
  it("loads TM and QA for the cell's language once", async () => {
    const { store } = focusedStore();
    const lookupSegmentConcordance = vi.fn(async () => ({
      glossaryTerms: [],
      translationMemoryMatches: [
        { id: "tm-1", sourceText: "Hello", targetText: "Salut", matchPercent: 90 },
      ],
    }));
    const validateFormat = vi.fn(
      async () =>
        [
          { id: "qa-1", label: "Spacing", status: "warning", message: "Check spacing" },
        ] as unknown as ContentEditorFormatCheck[],
    );
    await store.load(segment, { lookupSegmentConcordance, validateFormat });
    await store.load(segment, { lookupSegmentConcordance, validateFormat });

    expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1);
    expect(lookupSegmentConcordance).toHaveBeenCalledWith(segment);
    expect(store.entry?.concordance?.translationMemoryMatches[0]?.targetText).toBe("Salut");
    expect(store.entry?.formatChecks?.[0]?.id).toBe("qa-1");
  });

  it("writes into the cell's draft and saves it", async () => {
    const { drafts, store } = focusedStore();
    const save = vi.fn(async () => {});
    await store.writeText("Salut", save);

    expect(save).toHaveBeenCalledWith("Salut");
    expect(drafts.cells.get("cell")?.savedText).toBe("Salut");
    expect(store.text).toBe("Salut");
  });

  it("forgets the cell when the file changes", () => {
    const { store } = focusedStore();
    store.resetForFileScope();
    expect(store.focus).toBeNull();
  });
});
