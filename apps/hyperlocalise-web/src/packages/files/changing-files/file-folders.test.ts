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

import { folderOfPath, foldersOfPaths, pathInFolder } from "./file-folders";

describe("file folders", () => {
  it("reads the folder of a file", () => {
    expect(folderOfPath("apps/web/en.json")).toBe("apps/web");
    expect(folderOfPath("en.json")).toBe("");
  });

  it("keeps the name of a file in another folder", () => {
    expect(pathInFolder("apps/web/en.json", "archive")).toBe("archive/en.json");
    expect(pathInFolder("apps/web/en.json", "")).toBe("en.json");
  });

  it("lists each folder once, with the folders above it", () => {
    expect(foldersOfPaths(["apps/web/en.json", "apps/web/fr.json", "emails/a.html"])).toEqual([
      "",
      "apps",
      "apps/web",
      "emails",
    ]);
  });
});
