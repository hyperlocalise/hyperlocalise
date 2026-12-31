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
  addPickedFiles,
  fileKey,
  filesOverLimit,
  MAX_PICKED_FILES,
  sourcePathForFile,
} from "./picked-files";

const picked = (name: string) => new File(["body"], name, { lastModified: 1 });

describe("addPickedFiles", () => {
  it("leaves out a file that is picked already", () => {
    const home = picked("home.json");
    expect(addPickedFiles([home], [picked("home.json"), picked("pricing.json")])).toEqual([
      home,
      picked("pricing.json"),
    ]);
  });

  it("stops at the most files that one upload takes", () => {
    const many = Array.from({ length: MAX_PICKED_FILES + 3 }, (_, index) =>
      picked(`${index}.json`),
    );
    expect(addPickedFiles([], many).map(({ name }) => name)).toEqual(
      many.slice(0, MAX_PICKED_FILES).map(({ name }) => name),
    );
    expect(filesOverLimit([], many)).toEqual(many.slice(MAX_PICKED_FILES));
    expect(filesOverLimit(many.slice(0, MAX_PICKED_FILES), [many[0]!])).toEqual([]);
  });
});

describe("fileKey", () => {
  it("tells apart files with one name in two folders", () => {
    const file = picked("home.json");
    const inFolder = picked("home.json");
    Object.defineProperty(inFolder, "webkitRelativePath", { value: "marketing/home.json" });
    expect(sourcePathForFile(inFolder)).toBe("marketing/home.json");
    expect(fileKey(inFolder)).not.toBe(fileKey(file));
  });
});
