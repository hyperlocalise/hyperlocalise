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

import { MultilingualDraft } from "./content-editor-multilingual-drafts-store";
import { saveMultilingualDraft } from "./save-multilingual-draft";

describe("saveMultilingualDraft", () => {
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
    const saving = saveMultilingualDraft(draft, write);
    draft.change("second");
    await saveMultilingualDraft(draft, write);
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
    await saveMultilingualDraft(draft, () => Promise.reject(new Error("offline")));
    expect(draft.error).toBe("offline");
    expect(draft.dirty).toBe(true);
    await saveMultilingualDraft(draft, () => Promise.resolve());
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
    const saving = saveMultilingualDraft(draft, write);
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
    const saving = saveMultilingualDraft(draft, write);
    draft.cancel();
    fail(new Error("offline"));
    await saving;
    expect(draft.text).toBe("original");
    expect(draft.error).toBeNull();
    expect(draft.dirty).toBe(false);
  });

  it("keeps text typed after a cancel when the save under way then fails", async () => {
    const draft = new MultilingualDraft("original");
    let fail!: (error: Error) => void;
    const write = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          fail = reject;
        }),
    );
    draft.change("saved");
    const saving = saveMultilingualDraft(draft, write);
    draft.cancel();
    draft.change("newer");
    fail(new Error("offline"));
    await saving;
    expect(draft.text).toBe("newer");
    expect(draft.error).toBe("offline");
    expect(draft.dirty).toBe(true);
  });

  it("writes nothing when the text is already saved", async () => {
    const draft = new MultilingualDraft("original");
    const write = vi.fn(() => Promise.resolve());
    await saveMultilingualDraft(draft, write);
    expect(write).not.toHaveBeenCalled();
    expect(draft.dirty).toBe(false);
  });
});
