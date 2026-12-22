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
import {
  MultilingualDraft,
  multilingualCellId,
  MultilingualDrafts,
} from "./content-editor-multilingual-drafts";

describe("multilingual drafts", () => {
  it("serializes writes and retains newer typing while an earlier save completes", async () => {
    const draft = new MultilingualDraft("original");
    let finish!: () => void;
    const write = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    draft.change("first");
    const saving = draft.save(write);
    draft.change("second");
    await draft.save(write);
    expect(write).toHaveBeenCalledTimes(1);
    finish();
    await saving;
    expect(write.mock.calls.map(([text]) => text)).toEqual(["first", "second"]);
    expect(draft.text).toBe("second");
    expect(draft.dirty).toBe(false);
  });
  it("keeps failed drafts dirty and retries without losing text", async () => {
    const draft = new MultilingualDraft("original");
    draft.change("new");
    await draft.save(() => Promise.reject(new Error("offline")));
    expect(draft.error).toBe("offline");
    expect(draft.dirty).toBe(true);
    await draft.save(() => Promise.resolve());
    expect(draft.error).toBeNull();
    expect(draft.dirty).toBe(false);
  });
  it("cancels to the in-flight submitted text instead of the pre-save baseline", async () => {
    const draft = new MultilingualDraft("original");
    let finish!: () => void;
    const write = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    draft.change("saved");
    const saving = draft.save(write);
    draft.change("unsaved");
    draft.cancel();
    expect(draft.text).toBe("saved");
    finish();
    await saving;
    expect(draft.text).toBe("saved");
    expect(draft.savedText).toBe("saved");
    expect(draft.dirty).toBe(false);
  });

  it("reverts to the last saved text when a cancelled in-flight save fails", async () => {
    const draft = new MultilingualDraft("original");
    let fail!: (error: Error) => void;
    const write = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          fail = reject;
        }),
    );
    draft.change("saved");
    const saving = draft.save(write);
    draft.cancel();
    fail(new Error("offline"));
    await saving;
    expect(draft.text).toBe("original");
    expect(draft.error).toBeNull();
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

  it("names the cells with unsaved text by string and language", async () => {
    const drafts = new MultilingualDrafts();
    const cell = (locale: string) =>
      drafts.get(JSON.stringify(["project", "en.json", "key", locale]), "");
    cell("fr").change("Bonjour");
    cell("de");
    expect([...drafts.dirtyCellIds]).toEqual([multilingualCellId("key", "fr")]);
    await cell("fr").save(() => Promise.resolve());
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
