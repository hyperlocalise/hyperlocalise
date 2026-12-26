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

import { FollowedUploadsStore, UPLOADED_SHOWN_MS, uploadsTogether } from "./followed-uploads-store";

const info = { page: "files", href: "/org/acme/projects/p1/files" } as const;
const files = [
  { key: "a", name: "a.json", size: 100 },
  { key: "b", name: "b.json", size: 300 },
];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("FollowedUploadsStore", () => {
  it("shows an upload only while its page is away", () => {
    const store = new FollowedUploadsStore();
    const upload = store.start(info, files);
    expect(store.shown).toEqual([]);
    store.setAway(upload, true);
    expect(store.shown).toEqual([upload]);
    store.setAway(upload, false);
    expect(store.shown).toEqual([]);
  });

  it("forgets an upload that ends while its page is open", () => {
    const store = new FollowedUploadsStore();
    const upload = store.start(info, files);
    upload.update("a", { state: "failed" }, "Too large");
    store.end(upload);
    expect(store.uploads).toEqual([]);
  });

  it("takes an upload that went well away after a while, but not while someone reads it", () => {
    const store = new FollowedUploadsStore();
    const upload = store.start(info, files);
    store.setAway(upload, true);
    for (const { key } of files) upload.update(key, { state: "done" });
    store.setReading(true);
    store.end(upload);
    vi.advanceTimersByTime(UPLOADED_SHOWN_MS);
    expect(store.shown).toEqual([upload]);
    store.setReading(false);
    expect(store.shown).toEqual([]);
  });

  it("keeps a failed file, and drops the ones that were stopped before they were sent", () => {
    const store = new FollowedUploadsStore();
    const upload = store.start(info, files);
    store.setAway(upload, true);
    upload.update("a", { state: "failed" }, "Too large");
    store.end(upload);
    vi.advanceTimersByTime(UPLOADED_SHOWN_MS);
    expect(store.files).toMatchObject([{ key: "a", problem: "Too large" }]);
    store.dismiss(upload);
    expect(store.shown).toEqual([]);
  });
});

describe("uploadsTogether", () => {
  const [a, b] = files as [(typeof files)[0], (typeof files)[0]];

  it("counts bytes, not files, and shows the file on its way", () => {
    expect(
      uploadsTogether([
        { ...a, progress: { state: "done" } },
        { ...b, progress: { state: "sending", sent: 0.5 } },
      ]),
    ).toEqual({ progress: { state: "sending", sent: 0.625 }, failed: 0, name: "b.json" });
  });

  it("finishes while the server still works, and is only done after every file", () => {
    const sent = [
      { ...a, progress: { state: "done" } as const },
      { ...b, progress: { state: "finishing" } as const },
    ];
    expect(uploadsTogether(sent).progress).toEqual({ state: "finishing" });
    expect(uploadsTogether([sent[0]!, { ...b, progress: { state: "failed" } }])).toEqual({
      progress: { state: "failed" },
      failed: 1,
      name: "b.json",
    });
  });
});
