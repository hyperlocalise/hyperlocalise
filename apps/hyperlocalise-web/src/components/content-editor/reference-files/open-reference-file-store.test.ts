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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { OpenReferenceFileStore } from "./open-reference-file-store";

const brief = { id: "file_1", filename: "brief.pdf", byteSize: 10 };
const photo = { id: "file_2", filename: "photo.png", byteSize: 10 };

describe("OpenReferenceFileStore", () => {
  const revoked: string[] = [];
  beforeEach(() => {
    let made = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++made}`);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void revoked.push(url));
  });
  afterEach(() => {
    revoked.length = 0;
    vi.restoreAllMocks();
  });

  it("opens a file, and lets go of it when it is closed", async () => {
    const store = new OpenReferenceFileStore();
    const opening = store.openFile(brief, async () => new Blob(["x"]));
    expect(store.open).toMatchObject({ fileId: "file_1", status: "opening" });
    await opening;
    expect(store.open).toMatchObject({ status: "ready", content: { url: "blob:1" } });
    store.close();
    expect(store.open).toBeNull();
    expect(revoked).toEqual(["blob:1"]);
  });

  it("keeps the file that was opened last when an earlier one arrives after it", async () => {
    const store = new OpenReferenceFileStore();
    let sendBrief = (_blob: Blob) => {};
    const slow = store.openFile(brief, () => new Promise((resolve) => (sendBrief = resolve)));
    await store.openFile(photo, async () => new Blob(["x"]));
    sendBrief(new Blob(["x"]));
    await slow;
    expect(store.open).toMatchObject({ fileId: "file_2", content: { url: "blob:1" } });
    expect(revoked).toEqual(["blob:2"]);
  });

  it("says when a file did not load", async () => {
    const store = new OpenReferenceFileStore();
    await store.openFile(brief, () => Promise.reject(new Error("offline")));
    expect(store.open).toMatchObject({ fileId: "file_1", status: "failed" });
  });

  it("does not download a file that has no viewer", async () => {
    const store = new OpenReferenceFileStore();
    const load = vi.fn();
    await store.openFile({ ...brief, filename: "fonts.zip" }, load);
    expect(load).not.toHaveBeenCalled();
    expect(store.open).toMatchObject({ status: "ready", content: null });
  });
});
