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

import { findPreviewSegment } from "./content-editor-preview-segment-link";

const rows = [
  { id: "title", texts: ["Bienvenue", "Welcome"] },
  { id: "first", texts: ["Première phrase.", "First sentence."] },
  { id: "second", texts: ["Second sentence."] },
];

describe("findPreviewSegment", () => {
  it("finds the row a paragraph shows, by its translation or its source", () => {
    expect(findPreviewSegment({ text: "Bienvenue", caretOffset: null }, rows)).toBe("title");
    expect(findPreviewSegment({ text: "Welcome", caretOffset: null }, rows)).toBe("title");
  });

  it("picks the sentence under the caret in a paragraph of several rows", () => {
    const text = "Première phrase. Second sentence.";
    expect(findPreviewSegment({ text, caretOffset: 3 }, rows)).toBe("first");
    expect(findPreviewSegment({ text, caretOffset: 20 }, rows)).toBe("second");
  });

  it("ignores tags, hidden placeholders, case and punctuation", () => {
    const candidates = [
      { id: "link", texts: ["Read the <a>guide</a> now!"] },
      { id: "html", texts: ["Click \u001eHLHTPH_0123456789AB_1\u001fhere\u001e now"] },
      { id: "markdown", texts: ["See [the docs](https://example.com/docs) for {count} items"] },
    ];
    expect(findPreviewSegment({ text: "read the GUIDE now", caretOffset: null }, candidates)).toBe(
      "link",
    );
    expect(findPreviewSegment({ text: "Click here now", caretOffset: null }, candidates)).toBe(
      "html",
    );
    expect(
      findPreviewSegment({ text: "See the docs for items", caretOffset: null }, candidates),
    ).toBe("markdown");
  });

  it("finds a row joined from several paragraphs by any one of them", () => {
    const joined = [{ id: "joined", texts: ["The quick brown fox jumps over the lazy dog."] }];
    expect(findPreviewSegment({ text: "jumps over the lazy dog.", caretOffset: 2 }, joined)).toBe(
      "joined",
    );
  });

  it("finds nothing for text no row has, or an empty block", () => {
    expect(findPreviewSegment({ text: "Footer", caretOffset: null }, rows)).toBeNull();
    expect(findPreviewSegment({ text: "  ", caretOffset: null }, rows)).toBeNull();
  });
});
