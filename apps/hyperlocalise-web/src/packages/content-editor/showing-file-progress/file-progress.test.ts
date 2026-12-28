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

import { fileCountsFromProgress } from "./file-progress";

const home = {
  sourcePath: "home.json",
  phrases: { total: 50, translated: 40, approved: 32 },
  words: { total: 400, translated: 300, approved: 252 },
};
const about = {
  sourcePath: "about.json",
  phrases: { total: 10, translated: 10, approved: 10 },
  words: { total: 90, translated: 90, approved: 90 },
};

describe("fileCountsFromProgress", () => {
  it("counts the open file", () => {
    expect(fileCountsFromProgress([about, home], { sourcePaths: ["home.json"] })).toEqual({
      total: 50,
      untranslated: 10,
      needsReview: 8,
      approved: 32,
      wordsLeft: 148,
    });
  });

  it("adds up every file", () => {
    expect(fileCountsFromProgress([about, home], { sourcePaths: null })).toMatchObject({
      total: 60,
      approved: 42,
      wordsLeft: 148,
    });
  });

  it("finds a file of a connected tool by its id", () => {
    const files = [
      { ...home, externalResourceId: "7" },
      { ...about, sourcePath: "home.json", externalResourceId: "8" },
    ];
    expect(
      fileCountsFromProgress(files, { sourcePaths: ["home.json"], externalResourceId: "8" })?.total,
    ).toBe(10);
  });

  it("leaves words out when a file has none counted", () => {
    const { words: _, ...uncounted } = about;
    expect(
      fileCountsFromProgress([home, uncounted], { sourcePaths: null })?.wordsLeft,
    ).toBeUndefined();
  });

  it("is null for a file that is not counted", () => {
    expect(fileCountsFromProgress([home], { sourcePaths: ["new.json"] })).toBeNull();
  });
});
