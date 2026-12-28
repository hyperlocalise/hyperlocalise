/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import { replaceableContentEditorMatchIds, type ContentEditorReplacePreview } from "./find-replace";

describe("replaceableContentEditorMatchIds", () => {
  const preview: ContentEditorReplacePreview = {
    matches: [
      {
        externalStringId: "a",
        key: "a",
        sourcePath: "a.json",
        sourceText: "",
        targetText: "Acme",
        replacedText: "Nova",
        matchCount: 1,
      },
      {
        externalStringId: "b",
        key: "b",
        sourcePath: "a.json",
        sourceText: "",
        targetText: "Acme",
        replacedText: "Nova",
        matchCount: 1,
        skip: "locked",
      },
      {
        externalStringId: "c",
        key: "c",
        sourcePath: "a.json",
        sourceText: "Acme",
        targetText: "",
        matchCount: 1,
      },
    ],
    stringCount: 3,
    matchCount: 3,
    replaceableCount: 1,
    skipped: { locked: 1, hidden: 0, approved: 0, qa: 0, sourceReview: 0 },
    canReplace: true,
    truncated: false,
  };

  it("lists only strings a replace would change", () => {
    expect(replaceableContentEditorMatchIds(preview)).toEqual(["a"]);
  });

  it("lists none when the person cannot replace", () => {
    expect(replaceableContentEditorMatchIds({ ...preview, canReplace: false })).toEqual([]);
  });
});
