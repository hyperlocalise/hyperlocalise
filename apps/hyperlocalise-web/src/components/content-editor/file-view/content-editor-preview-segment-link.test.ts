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
// @vitest-environment happy-dom
import { describe, expect, it } from "vite-plus/test";

import {
  findPreviewSegment,
  findSegmentBlocks,
  previewTextBlocks,
  readPreviewBlockClick,
} from "./content-editor-preview-segment-link";

const rows = [
  { id: "title", texts: ["Bienvenue", "Welcome"] },
  { id: "first", texts: ["Première phrase.", "First sentence."] },
  { id: "second", texts: ["Second sentence."] },
];

describe("findSegmentBlocks", () => {
  const find = (ids: string[], blocks: string[], candidates = rows) =>
    Object.fromEntries(findSegmentBlocks(ids, candidates, blocks));

  it("finds the block of a row, by its translation or its source", () => {
    expect(find(["title", "second"], ["Bienvenue", "Second sentence."])).toEqual({
      title: 0,
      second: 1,
    });
    expect(find(["title"], ["Welcome"])).toEqual({ title: 0 });
  });

  it("finds the only paragraph that holds a sentence", () => {
    const paragraph = "Première phrase. Second sentence.";
    expect(find(["first"], ["Bienvenue", paragraph])).toEqual({ first: 1 });
    expect(find(["first"], [paragraph, paragraph])).toEqual({});
  });

  it("tells rows with the same text apart by their order", () => {
    const copies = [
      { id: "one", texts: ["Save"] },
      { id: "two", texts: ["Save"] },
    ];
    expect(find(["two"], ["Save", "Other", "Save"], copies)).toEqual({ two: 2 });
    expect(find(["two"], ["Save"], copies)).toEqual({});
  });

  it("marks nothing for text that was edited, or a row it does not know", () => {
    expect(
      find(["title", "gone"], ["Bienvenue à tous", "Autre"], [{ id: "title", texts: ["Bonjour"] }]),
    ).toEqual({});
  });

  it("reads only the innermost blocks that hold text", () => {
    const root = document.createElement("div");
    root.innerHTML = "<ul><li><p>One</p></li><li>Two</li></ul><p> </p>";
    expect(previewTextBlocks(root).map((block) => block.textContent)).toEqual(["One", "Two"]);
  });
});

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

  it("matches a word that formatting splits, and text with no spaces", () => {
    const candidates = [
      { id: "split", texts: ["An inter<strong>national</strong> team"] },
      { id: "token", texts: ["Our inter\u001eHLHTPH_0123456789AB_1\u001fnational office"] },
      { id: "cjk", texts: ["<b>你好</b>世界"] },
    ];
    expect(
      findPreviewSegment({ text: "An international team", caretOffset: null }, candidates),
    ).toBe("split");
    expect(
      findPreviewSegment({ text: "Our international office", caretOffset: null }, candidates),
    ).toBe("token");
    expect(findPreviewSegment({ text: "你好世界", caretOffset: null }, candidates)).toBe("cjk");
  });

  it("still matches where a tag stands for a line break", () => {
    const candidates = [{ id: "break", texts: ["First line<br/>second line"] }];
    expect(
      findPreviewSegment({ text: "First line second line", caretOffset: null }, candidates),
    ).toBe("break");
  });

  it("opens each copy of a repeated paragraph's own row", () => {
    const repeated = [
      { id: "intro", texts: ["Read this first."] },
      { id: "copy-1", texts: ["See the terms."] },
      { id: "copy-2", texts: ["See the terms."] },
    ];
    const click = { text: "See the terms.", caretOffset: null };
    expect(findPreviewSegment(click, repeated)).toBe("copy-1");
    expect(findPreviewSegment({ ...click, occurrence: 1 }, repeated)).toBe("copy-2");
    // More copies on the page than rows: the last row.
    expect(findPreviewSegment({ ...click, occurrence: 5 }, repeated)).toBe("copy-2");
  });

  it("finds nothing for text no row has, or an empty block", () => {
    expect(findPreviewSegment({ text: "Footer", caretOffset: null }, rows)).toBeNull();
    expect(findPreviewSegment({ text: "  ", caretOffset: null }, rows)).toBeNull();
  });
});

describe("readPreviewBlockClick", () => {
  it("counts the copies of a clicked paragraph before it, not its wrappers", () => {
    document.body.innerHTML = `
      <div><p>See the terms.</p></div>
      <p>Something else.</p>
      <div><p id="second">See the <b>terms</b>.</p></div>
    `;
    const second = document.getElementById("second")!.querySelector("b")!;
    const click = readPreviewBlockClick({
      target: second,
      clientX: 0,
      clientY: 0,
    } as unknown as MouseEvent);
    expect(click).toMatchObject({ text: "See the terms.", occurrence: 1 });
  });
});
