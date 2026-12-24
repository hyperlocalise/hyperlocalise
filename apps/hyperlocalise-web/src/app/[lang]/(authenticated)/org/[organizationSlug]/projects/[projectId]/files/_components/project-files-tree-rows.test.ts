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

import { createProjectFileRecord } from "./project-files.fixture";
import {
  arrangeProjectFiles,
  cutFileName,
  matchesProjectFileSearch,
  shortFolderPath,
} from "./project-files-tree-rows";

function arrange(...paths: string[]) {
  const rows = arrangeProjectFiles(
    paths.map((sourcePath) => createProjectFileRecord({ sourcePath })),
  );
  return [...rows].map(([treePath, { file, place }]) => [file.sourcePath, treePath, place]);
}

describe("arrangeProjectFiles", () => {
  it("moves a file out of folders that hold nothing else", () => {
    expect(arrange("web/a.po", "web/b.po", "web/deep/er/c.po", "ios/App/en.strings")).toEqual([
      ["web/a.po", "web/a.po", []],
      ["web/b.po", "web/b.po", []],
      ["web/deep/er/c.po", "web/c.po", ["deep", "er"]],
      ["ios/App/en.strings", "en.strings", ["ios", "App"]],
    ]);
  });

  it("keeps the folders of files that would become the same row", () => {
    expect(arrange("de/messages.json", "fr/messages.json", "guide.md")).toEqual([
      ["de/messages.json", "de/messages.json", []],
      ["fr/messages.json", "fr/messages.json", []],
      ["guide.md", "guide.md", []],
    ]);
  });

  it("never gives a file the row of a folder", () => {
    expect(arrange("docs/a.md", "docs/b.md", "old/docs")).toEqual([
      ["docs/a.md", "docs/a.md", []],
      ["docs/b.md", "docs/b.md", []],
      ["old/docs", "old/docs", []],
    ]);
  });
});

describe("matchesProjectFileSearch", () => {
  it("finds a file by its folders and by several words", () => {
    expect(matchesProjectFileSearch("apps/Storefront/en.json", "storefront")).toBe(true);
    expect(matchesProjectFileSearch("apps/Storefront/en.json", "en store")).toBe(true);
    expect(matchesProjectFileSearch("apps/Storefront/en.json", "store fr.json")).toBe(false);
  });
});

describe("names", () => {
  it("keeps the end of a long name, and whole letters", () => {
    expect(cutFileName("home.json")).toEqual(["home.json", ""]);
    expect(cutFileName("checkout-payment-confirmation-errors.json")).toEqual([
      "checkout-payment-confirmati",
      "on-errors.json",
    ]);
    expect(cutFileName(`${"\u{1F600}".repeat(20)}.docx`)[1]).toBe(`${"\u{1F600}".repeat(9)}.docx`);
  });

  it("shows the first and last of many folders", () => {
    expect(shortFolderPath(["web", "messages"])).toBe("web / messages");
    expect(shortFolderPath(["apps", "storefront", "src", "en"])).toBe("apps / \u2026 / en");
  });
});
