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
  MultilingualDraft,
  multilingualCellId,
  MultilingualDrafts,
} from "./content-editor-multilingual-drafts-store";

describe("multilingual drafts", () => {
  it("hands out the newest text once, and none when it is saved already", () => {
    const draft = new MultilingualDraft("original");
    draft.change("first");
    expect(draft.requestSave()).toBe(true);
    expect(draft.startNextWrite()).toBe("first");

    draft.change("second");
    expect(draft.requestSave()).toBe(false);
    draft.finishWrite("first");
    expect(draft).toMatchObject({ savedText: "first", saving: true, dirty: true });

    expect(draft.startNextWrite()).toBe("second");
    draft.finishWrite("second");
    expect(draft.startNextWrite()).toBeNull();
    draft.finishSave();
    expect(draft.dirty).toBe(false);
  });

  it("accepts an external write as the new saved baseline", () => {
    const draft = new MultilingualDraft("original");
    draft.change("unsaved");
    draft.accept("applied");
    expect(draft.text).toBe("applied");
    expect(draft.savedText).toBe("applied");
    expect(draft.dirty).toBe(false);
    expect(draft.error).toBeNull();
  });

  it("isolates language drafts and retains unsaved text during refetch", () => {
    const drafts = new MultilingualDrafts();
    drafts.get("file:key:fr", "French").change("Bonjour");
    drafts.get("file:key:de", "German").change("Hallo");
    expect(drafts.get("file:key:fr", "stale").text).toBe("Bonjour");
    expect(drafts.get("file:key:de", "stale").text).toBe("Hallo");
    expect(drafts.dirty).toBe(true);
  });

  it("names the cells with unsaved text by string and language", () => {
    const drafts = new MultilingualDrafts();
    const cell = (locale: string) =>
      drafts.get(JSON.stringify(["project", "en.json", "key", locale]), "");
    cell("fr").change("Bonjour");
    cell("de");
    expect([...drafts.dirtyCellIds]).toEqual([multilingualCellId("key", "fr")]);
    cell("fr").accept("Bonjour");
    expect(drafts.dirtyCellIds.size).toBe(0);
  });
});

it("puts refused text back as unsaved text, unless the cell holds newer text", () => {
  const drafts = new MultilingualDrafts();
  const key = JSON.stringify(["p", "en.json", "a", "de"]);
  expect(drafts.restore(key, "Hallo", "Guten Tag")).toBe(true);
  expect(drafts.cells.get(key)).toMatchObject({ text: "Guten Tag", savedText: "Hallo" });
  expect(drafts.dirty).toBe(true);
  expect(drafts.restore(key, "Hallo", "Servus")).toBe(false);
});
