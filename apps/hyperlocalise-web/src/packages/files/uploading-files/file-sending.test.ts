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

import { bytesToSend, fileProgress } from "./file-sending";
import { fileKey } from "./picked-files";

const sized = (name: string, bytes: number) => new File(["x".repeat(bytes)], name);

describe("bytesToSend", () => {
  it("adds up what was sent, and leaves out a file that failed", () => {
    const [done, half, waiting, failed] = [
      sized("done.json", 10),
      sized("half.json", 20),
      sized("waiting.json", 30),
      sized("failed.json", 40),
    ];
    const sending = new Map([
      [fileKey(done!), { state: "uploaded" as const }],
      [fileKey(half!), { state: "sending" as const, sent: 10 }],
      [fileKey(failed!), { state: "failed" as const, reason: null }],
    ]);
    expect(bytesToSend([done!, half!, waiting!, failed!], sending)).toEqual({
      sent: 20,
      total: 60,
    });
  });
});

describe("fileProgress", () => {
  const file = sized("home.json", 40);

  it("follows the bytes while the upload runs", () => {
    expect(fileProgress(file, undefined, true)).toEqual({ state: "waiting" });
    expect(fileProgress(file, { state: "sending", sent: 10 }, true)).toEqual({
      state: "sending",
      sent: 0.25,
    });
    expect(fileProgress(file, { state: "uploaded" }, true)).toEqual({ state: "done" });
  });

  it("keeps only a failure once the upload has ended", () => {
    expect(fileProgress(file, { state: "failed", reason: null }, false)).toEqual({
      state: "failed",
    });
    expect(fileProgress(file, { state: "uploaded" }, false)).toEqual({ state: "picked" });
  });
});
