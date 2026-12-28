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

import { readMarkupDocument, type DocumentText } from "./markup-document";
import { ANDROID_XML, SAMPLE_XLIFF, SAMPLE_XML, WORST_XLIFF } from "./string-files.fixture";

/** One line for each block: `**bold**`, `_italic_`, `[underlined]`, `` `code` `` and `{placeholder}`. */
function outline(xml: string, role: "source" | "target" = "target") {
  const words = (text: DocumentText[]) =>
    text
      .map((part) => {
        let word = part.text;
        if (part.isBold) word = `**${word}**`;
        if (part.isItalic) word = `_${word}_`;
        if (part.isUnderlined) word = `[${word}]`;
        if (part.isCode) word = `\`${word}\``;
        return part.isPlaceholder ? `{${word}}` : word;
      })
      .join("");
  return readMarkupDocument(xml, role)?.map(({ content, label, isUntranslated }) => {
    const text =
      content.kind === "file"
        ? `file ${content.name}`
        : content.kind === "row"
          ? `${content.isHeader ? "||" : "|"} ${content.cells.map(words).join(" | ")}`
          : content.kind === "heading"
            ? `h${content.level} ${words(content.text)}`
            : content.kind === "item"
              ? `${"  ".repeat(content.depth - 1)}${content.marker} ${words(content.text)}`
              : words(content.text);
    return `${label ? `(${label}) ` : ""}${text}${isUntranslated ? " (untranslated)" : ""}`;
  });
}

const xliff = (units: string) =>
  `<xliff version="1.2"><file original="a"><body>${units}</body></file></xliff>`;

describe("readMarkupDocument, XLIFF", () => {
  it("reads the translation as a page, and says what has none", () => {
    expect(outline(SAMPLE_XLIFF)).toEqual([
      "h1 Guide de voyage",
      "Bienvenue dans la **ville portuaire**. Lisez les [conditions] avant de commencer.",
      "h2 À prendre",
      "• De l'eau",
      "• Un _chapeau_",
      "Votre ferry part à {{{time}}}.",
      "See you soon. (untranslated)",
    ]);
  });

  it("reads the source", () => {
    expect(outline(SAMPLE_XLIFF, "source")?.slice(0, 2)).toEqual([
      "h1 Travel guide",
      "Welcome to the **harbour city**. Read the [terms] before you start.",
    ]);
  });

  it("joins the segments of a unit, names each file, and reads any namespace prefix", () => {
    const lines = outline(WORST_XLIFF)!;
    expect(lines[0]).toMatch(/^file content\/marketing/);
    expect(lines[1]).toBe("أولاً **غامق**. Second. (untranslated)");
    expect(lines[2]).toBe("file f2");
    expect(lines).toHaveLength(4);
  });

  it("keeps line breaks and placeholders, and leaves other tags out", () => {
    expect(
      outline(
        xliff(
          `<trans-unit id="a"><source>x</source><target>Un<x id="1" ctype="lb"/>deux <ph id="2">%s</ph><ph id="3">&lt;wbr/&gt;</ph></target></trans-unit>`,
        ),
      ),
    ).toEqual(["Un\ndeux {%s}"]);
  });

  it("does not read a suggestion from another tool as the translation", () => {
    expect(
      outline(
        xliff(
          `<trans-unit id="a"><source>Home</source><alt-trans><target>Maison</target></alt-trans></trans-unit>`,
        ),
      ),
    ).toEqual(["Home (untranslated)"]);
  });

  it("keeps text that only looks like a tag", () => {
    expect(
      outline(
        xliff(`<trans-unit id="a"><source>1 &lt; 2, press &lt;Enter&gt;</source></trans-unit>`),
        "source",
      ),
    ).toEqual(["1 < 2, press <Enter>"]);
  });
});

describe("readMarkupDocument, XML", () => {
  it("reads headings, lists and tables, and names a tag it does not know", () => {
    expect(outline(SAMPLE_XML)).toEqual([
      "h1 Guide de voyage",
      "Bienvenue dans la **ville portuaire**.",
      "h2 À prendre",
      "1. De l'eau",
      "2. Un _chapeau_",
      "  • de paille",
      "h2 Tarifs",
      "|| Billet | Prix",
      "| Pass journée | 20 €",
      "(openingHours) De 9 h à 18 h",
    ]);
  });

  it("names Android strings and plurals, and drops their escapes", () => {
    expect(outline(ANDROID_XML)).toEqual([
      "(nav_home) L'accueil",
      "(tickets · one) %d billet",
      "(tickets · other) %d billets",
    ]);
  });

  it("names .NET resources, without their settings and comments", () => {
    expect(
      outline(
        `<root><resheader name="version"><value>2.0</value></resheader><data name="Pay" xml:space="preserve"><value>Payer</value><comment>Button</comment></data></root>`,
      ),
    ).toEqual(["(Pay) Payer"]);
  });

  it("reads HTML that is stored as text, without its scripts", () => {
    expect(
      outline(
        `<post><body>&lt;h2>Salut&lt;/h2>&lt;p>Un &lt;b>mot&lt;/b>&lt;script>alert(1)&lt;/script>&lt;/p></body></post>`,
      ),
    ).toEqual(["h2 Salut", "Un **mot**"]);
  });

  it("reads a feed, where an item is not part of a list", () => {
    expect(
      outline(
        `<rss><channel><title>News</title><item><title>One</title><description>Text</description></item></channel></rss>`,
      ),
    ).toEqual(["h1 News", "h2 One", "(description) Text"]);
  });

  it.each(["", "not xml", "<doc><p>Not closed", "<doc/>"])("answers null for %j", (text) => {
    expect(readMarkupDocument(text, "target")).toBeNull();
  });
});
