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
  displacedDocumentKey,
  documentKeyLayoutForSourcePath,
  planDocumentKeyRenames,
  type DocumentKeyLayout,
} from "./document-key-follow";

const row = (id: string, key: string, sourceText: string) => ({ id, key, sourceText });

function layoutFor(sourcePath: string): DocumentKeyLayout {
  const layout = documentKeyLayoutForSourcePath(sourcePath);
  if (!layout) throw new Error(`no layout for ${sourcePath}`);
  return layout;
}

describe("documentKeyLayoutForSourcePath", () => {
  it("covers the positional document formats other than HTML", () => {
    for (const path of ["docs/a.md", "docs/a.mdx", "docs/a.adoc", "notes.txt", "brochure.pdf"]) {
      expect(documentKeyLayoutForSourcePath(path)).toBeDefined();
    }
    for (const path of ["page.html", "en.json", "messages.po", "deck.docx"]) {
      expect(documentKeyLayoutForSourcePath(path)).toBeUndefined();
    }
  });
});

describe("planDocumentKeyRenames", () => {
  it("moves every Markdown paragraph down when one is inserted at the top", () => {
    const renames = planDocumentKeyRenames(
      [
        row("a", "md.paragraph", "One"),
        row("b", "md.paragraph.2", "Two"),
        row("c", "md.paragraph.3", "Three"),
      ],
      [
        { key: "md.paragraph", text: "New" },
        { key: "md.paragraph.2", text: "One" },
        { key: "md.paragraph.3", text: "Two" },
        { key: "md.paragraph.4", text: "Three" },
      ],
      layoutFor("docs/guide.md"),
    );
    expect(renames).toEqual([
      { id: "a", from: "md.paragraph", to: "md.paragraph.2" },
      { id: "b", from: "md.paragraph.2", to: "md.paragraph.3" },
      { id: "c", from: "md.paragraph.3", to: "md.paragraph.4" },
    ]);
  });

  it("leaves Markdown headings and frontmatter on their own paths", () => {
    expect(
      planDocumentKeyRenames(
        [row("t", "md.frontmatter/title", "Guide"), row("h", "md.heading", "Intro")],
        [
          { key: "md.frontmatter/title", text: "Guide" },
          { key: "md.heading", text: "Intro" },
          { key: "md.paragraph", text: "New" },
        ],
        layoutFor("docs/guide.mdx"),
      ),
    ).toEqual([]);
  });

  it("follows AsciiDoc paragraphs", () => {
    expect(
      planDocumentKeyRenames(
        [row("a", "adoc.paragraph", "One"), row("b", "adoc.paragraph.2", "Two")],
        [{ key: "adoc.paragraph", text: "Two" }],
        layoutFor("docs/guide.adoc"),
      ),
    ).toEqual([
      { id: "b", from: "adoc.paragraph.2", to: "adoc.paragraph" },
      {
        id: "a",
        from: "adoc.paragraph",
        to: displacedDocumentKey({ id: "a", key: "adoc.paragraph" }),
      },
    ]);
  });

  it("moves plain text paragraphs after one added at the top, matching re-wrapped lines", () => {
    const renames = planDocumentKeyRenames(
      [row("a", "txt.0001", "First line\nwrapped"), row("b", "txt.0002", "Second")],
      [
        { key: "txt.0001", text: "Inserted" },
        { key: "txt.0002", text: "First line wrapped" },
        { key: "txt.0003", text: "Second" },
      ],
      layoutFor("notes.txt"),
    );
    expect(renames).toEqual([
      { id: "a", from: "txt.0001", to: "txt.0002" },
      { id: "b", from: "txt.0002", to: "txt.0003" },
    ]);
  });

  it("keeps an edited paragraph between two moved ones on its row", () => {
    const renames = planDocumentKeyRenames(
      [row("a", "txt.0001", "One"), row("b", "txt.0002", "Two"), row("c", "txt.0003", "Three")],
      [
        { key: "txt.0001", text: "Inserted" },
        { key: "txt.0002", text: "One" },
        { key: "txt.0003", text: "Two, edited" },
        { key: "txt.0004", text: "Three" },
      ],
      layoutFor("notes.txt"),
    );
    expect(renames).toEqual([
      { id: "a", from: "txt.0001", to: "txt.0002" },
      { id: "b", from: "txt.0002", to: "txt.0003" },
      { id: "c", from: "txt.0003", to: "txt.0004" },
    ]);
  });

  it("follows PDF blocks within a page and across a page break", () => {
    const renames = planDocumentKeyRenames(
      [row("a", "page-1#1", "Title"), row("b", "page-1#2", "Body"), row("c", "page-2#1", "End")],
      [
        { key: "page-1#1", text: "Title" },
        { key: "page-1#2", text: "Inserted" },
        { key: "page-2#1", text: "Body" },
        { key: "page-2#2", text: "End" },
      ],
      layoutFor("brochure.pdf"),
    );
    expect(renames).toEqual([
      { id: "b", from: "page-1#2", to: "page-2#1" },
      { id: "c", from: "page-2#1", to: "page-2#2" },
    ]);
  });

  it("follows WordPress paragraphs past an inserted block, and keeps the title and nested blocks apart", () => {
    const renames = planDocumentKeyRenames(
      [
        row("t", "title", "One"),
        row("a", "content.0.0.0", "One"),
        row("b", "content.1.0.0", "Two"),
        row("c", "content.2-0-1.0.0", "Three"),
        row("d", "content.10.0.0", "Four"),
      ],
      [
        { key: "title", text: "One" },
        { key: "content.0.0.0", text: "New" },
        { key: "content.1.0.0", text: "One" },
        { key: "content.2.0.0", text: "Two, edited" },
        { key: "content.3-0-1.0.0", text: "Three" },
        { key: "content.11.0.0", text: "Four" },
      ],
      layoutFor("wordpress/blog-1a2b/post/42.json"),
    );
    expect(renames).toEqual([
      { id: "a", from: "content.0.0.0", to: "content.1.0.0" },
      { id: "b", from: "content.1.0.0", to: "content.2.0.0" },
      { id: "c", from: "content.2-0-1.0.0", to: "content.3-0-1.0.0" },
      { id: "d", from: "content.10.0.0", to: "content.11.0.0" },
    ]);
  });

  it("follows Sanity list items, each within its own field", () => {
    const renames = planDocumentKeyRenames(
      [
        row("t", "sanity.k.title", "One"),
        row("a", "sanity.k.body.0.children.0.text", "One"),
        row("b", "sanity.k.body.1.children.0.text", "Two"),
        row("q", "sanity.k.faq.0.question", "Two"),
      ],
      [
        { key: "sanity.k.title", text: "Changed" },
        { key: "sanity.k.body.0.children.0.text", text: "New" },
        { key: "sanity.k.body.1.children.0.text", text: "One" },
        { key: "sanity.k.body.2.children.0.text", text: "Two" },
        { key: "sanity.k.faq.0.question", text: "Two" },
      ],
      layoutFor("sanity-plugin/abc/production/post/one-doc.json"),
    );
    expect(renames).toEqual([
      {
        id: "a",
        from: "sanity.k.body.0.children.0.text",
        to: "sanity.k.body.1.children.0.text",
      },
      {
        id: "b",
        from: "sanity.k.body.1.children.0.text",
        to: "sanity.k.body.2.children.0.text",
      },
    ]);
  });

  it("ignores keys that are not the format's segment keys", () => {
    expect(
      planDocumentKeyRenames(
        [row("a", "custom.key", "One")],
        [{ key: "md.paragraph", text: "One" }],
        layoutFor("docs/guide.md"),
      ),
    ).toEqual([]);
  });
});
