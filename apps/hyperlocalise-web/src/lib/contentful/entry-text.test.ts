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
  contentfulEntryFile,
  contentfulEntrySlug,
  hashContentfulValue,
  matchContentfulTranslation,
  readContentfulEntryText,
  writeContentfulFieldText,
} from "./entry-text";
import type { ContentfulContentType } from "./types";

const text = (value: string, ...marks: string[]) => ({
  nodeType: "text",
  value,
  marks: marks.map((type) => ({ type })),
  data: {},
});
const link = (uri: string, ...content: unknown[]) => ({
  nodeType: "hyperlink",
  data: { uri },
  content,
});
const paragraph = (...content: unknown[]) => ({ nodeType: "paragraph", data: {}, content });
const richText = (...content: unknown[]) => ({ nodeType: "document", data: {}, content });
const image = {
  nodeType: "embedded-asset-block",
  data: { target: { sys: { type: "Link", linkType: "Asset", id: "photo" } } },
  content: [],
};

const contentType: ContentfulContentType = {
  sys: { id: "article" },
  name: "Article",
  displayField: "title",
  fields: [
    { id: "title", name: "Title", type: "Symbol", localized: true },
    { id: "body", name: "Body", type: "RichText", localized: true },
    { id: "tags", name: "Tags", type: "Array", localized: true, items: { type: "Symbol" } },
    {
      id: "tone",
      name: "Tone",
      type: "Symbol",
      localized: true,
      validations: [{ in: ["formal", "casual"] }],
    },
    { id: "internalName", name: "Internal name", type: "Symbol", localized: false },
  ],
};

function read(fields: Record<string, unknown>) {
  return readContentfulEntryText({
    entry: {
      sys: { id: "entry", version: 1, contentType: { sys: { id: "article" } } },
      fields: Object.fromEntries(
        Object.entries(fields).map(([id, value]) => [id, { "en-US": value }]),
      ),
    },
    contentType,
    sourceLocale: "en-US",
    defaultLocale: "en-US",
    fieldConfig: {},
  });
}

/** The body as the translator sees it, and written back with their text. */
function translateBody(body: unknown, translate: (source: string) => string) {
  const [field] = read({ body });
  return writeContentfulFieldText(field!, (segment) => translate(segment.text));
}

describe("Contentful entries as strings", () => {
  it("makes a string of each text field, list item and paragraph, and leaves the rest out", () => {
    const fields = read({
      title: "Harbour opens",
      tone: "formal",
      internalName: "harbour-2026",
      tags: ["Travel", "", "Sea"],
      body: richText(paragraph(text("One")), image, paragraph(text(" ")), paragraph(text("Two"))),
    });
    expect(fields.map(({ fieldId, segments }) => [fieldId, segments.map((s) => s.text)])).toEqual([
      ["title", ["Harbour opens"]],
      ["body", ["One", "Two"]],
      ["tags", ["Travel", "Sea"]],
    ]);
    const file = JSON.parse(contentfulEntryFile(fields).toString("utf8")) as Record<string, string>;
    expect(file.title).toBe("Harbour opens");
    expect(Object.keys(file).filter((key) => /^body\.[0-9a-f]{10}$/.test(key))).toHaveLength(2);
  });

  it("keeps a paragraph's name when another one is added above it", () => {
    const [before] = read({ body: richText(paragraph(text("One"))) });
    const [after] = read({ body: richText(paragraph(text("Zero")), paragraph(text("One"))) });
    expect(after!.segments[1]!.key).toBe(before!.segments[0]!.key);
  });

  it("shows formatting and links as tags, and puts them back where the translation has them", () => {
    const body = richText(
      paragraph(
        text("Read "),
        link("https://example.com", text("our guide", "bold")),
        text(" or "),
        link("https://example.com/2", text("call")),
        text("."),
      ),
      image,
    );
    let source = "";
    const written = translateBody(body, (value) => {
      source = value;
      return "<a2>Appelez</a2> ou lisez <a><b>le guide</b></a>.";
    });
    expect(source).toBe("Read <a><b>our guide</b></a> or <a2>call</a2>.");
    expect(written).toEqual(
      richText(
        paragraph(
          text(""),
          link("https://example.com/2", text("Appelez")),
          text(" ou lisez "),
          link("https://example.com", text("le guide", "bold")),
          text("."),
        ),
        image,
      ),
    );
  });

  it("writes back what it read when nothing changes", () => {
    const body = richText(
      { nodeType: "heading-1", data: {}, content: [text("Title", "bold")] },
      paragraph(text("a "), text("b", "italic", "bold"), text(" <b>not a tag</b>")),
      {
        nodeType: "unordered-list",
        data: {},
        content: [{ nodeType: "list-item", data: {}, content: [paragraph(text("Item"))] }],
      },
    );
    expect(translateBody(body, (value) => value)).toEqual(body);
  });

  it.each(["lisez le guide", "lisez <a>le guide", "<a>un</a> <a>deux</a>", "<a/>"])(
    "refuses a translation whose tags don't match the source: %s",
    (translation) => {
      const body = richText(paragraph(text("Read "), link("https://e.com", text("the guide"))));
      expect(translateBody(body, () => translation)).toBeNull();
    },
  );

  it("matches a translation Contentful has by order, unless its shape is another", () => {
    const [field] = read({ body: richText(paragraph(text("One")), paragraph(text("Two"))) });
    const [one, two] = field!.segments;
    expect(
      matchContentfulTranslation(field!, richText(paragraph(text("Un")), paragraph(text("Deux")))),
    ).toEqual({ [one!.key]: "Un", [two!.key]: "Deux" });
    expect(matchContentfulTranslation(field!, richText(paragraph(text("Un"))))).toBeNull();
  });

  it("compares values whatever order their keys come in", () => {
    expect(hashContentfulValue({ a: 1, b: [2] })).toBe(hashContentfulValue({ b: [2], a: 1 }));
    expect(hashContentfulValue([1, 2])).not.toBe(hashContentfulValue([2, 1]));
  });

  it("names a file after the entry's title in any script", () => {
    expect(contentfulEntrySlug("  Summer Sale: 50% off! ")).toBe("summer-sale-50-off");
    expect(contentfulEntrySlug("夏のセール")).toBe("夏のセール");
    expect(contentfulEntrySlug("???")).toBe("");
    expect(contentfulEntrySlug(undefined)).toBe("");
  });
});
