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
  insertablePieces,
  missingPieces,
  missingTags,
  nextInsertion,
  tagRanges,
  type InsertedPieces,
  type SourcePieceOptions,
} from "./source-pieces";

const texts = (pieces: readonly { text: string }[]) => pieces.map((piece) => piece.text);
const markup = (family: string, index: number) => `\u001eHL${family}PH_AB12_${index}\u001f`;

function missing(sourceText: string, targetText: string, options?: SourcePieceOptions) {
  return texts(missingPieces(insertablePieces(sourceText, options), targetText, options));
}

describe("what a translation lacks from its source", () => {
  it("lists tags, placeholders and numbers in the order of the source", () => {
    expect(missing("Hi <b>{name}</b>, {{count}} of 3 for %1$s", "")).toEqual([
      "<b>",
      "{name}",
      "</b>",
      "{{count}}",
      "3",
      "%1$s",
    ]);
  });

  it("offers a piece as often as the source has it", () => {
    expect(missing("{a} and {a}", "{a}")).toEqual(["{a}"]);
    expect(missing("{a} and {a}", "{a} {a} {a}")).toEqual([]);
  });

  it("knows a number written with other separators or digits", () => {
    for (const written of ["1.234,50", "1 234,50", "1\u202f234,50", "1234,50", "١٬٢٣٤٫٥٠"]) {
      expect(missing("1,234.50 left", written)).toEqual([]);
    }
    expect(missing("1,000 users", "1 000 Nutzer")).toEqual([]);
    expect(missing("5 of 10", "10")).toEqual(["5"]);
  });

  it("takes a tag with other attributes for the same tag", () => {
    const source = '<a href="/one">One</a> <a href="/two">Two</a>';
    expect(missing(source, '<a href="/fr">Un</a>')).toEqual(['<a href="/two">', "</a>"]);
    expect(missing(source, '<a href="/two">Deux</a>')).toEqual(['<a href="/one">', "</a>"]);
  });

  it("knows the file's own placeholders", () => {
    const options = { placeholderPatterns: ["%[a-z]+%"] };
    expect(missing("Weather in %city%", "", options)).toEqual(["%city%"]);
  });

  it("leaves plurals and web addresses alone", () => {
    expect(missing("<b>{n, plural, one {# of 3} other {<i>#</i>}}</b> {name}", "")).toEqual([
      "<b>",
      "</b>",
      "{name}",
    ]);
    expect(missing("See https://example.com/2", "")).toEqual([]);
  });

  it("offers the number sign in a form of a plural only", () => {
    expect(missing("# items for {name}", "", { isPluralForm: true })).toEqual(["#", "{name}"]);
    expect(missing("Issue #", "")).toEqual([]);
  });

  it("leaves numbers out of the tags", () => {
    expect(texts(missingTags(insertablePieces("<b>3</b> {unit}"), ""))).toEqual([
      "<b>",
      "</b>",
      "{unit}",
    ]);
  });
});

describe("what a key press inserts", () => {
  function press(
    sourceText: string,
    targetText: string,
    { hasSelection = false, previous = null as InsertedPieces | null } = {},
  ) {
    const next = nextInsertion({
      sourceText,
      source: insertablePieces(sourceText),
      targetText,
      hasSelection,
      previous,
    });
    return next && { ...next.insertion, previous: next.inserted };
  }

  it("inserts the first piece that is missing, and nothing once all are there", () => {
    expect(press("{a} {b}", "")).toMatchObject({ before: "{a}", after: "" });
    expect(press("{a} {b}", "{a}")).toMatchObject({ before: "{b}" });
    expect(press("{a} {b}", "{b} {a}")).toBeNull();
  });

  it("goes past a piece that was taken back, and comes to it last", () => {
    const source = "3 apples for {name} on {date}";
    const first = press(source, "trois ")!;
    expect(first.before).toBe("3");
    // Undone: the text is as it was.
    const second = press(source, "trois ", first)!;
    expect(second.before).toBe("{name}");
    const third = press(source, "trois {name} ", second)!;
    expect(third.before).toBe("{date}");
    const fourth = press(source, "trois {name} {date} ", third)!;
    expect(fourth.before).toBe("3");
    // Another string starts anew.
    expect(press("3 {name}", "trois {name} {date} ", fourth)?.before).toBe("3");
  });

  it("puts the first missing pair around the selection", () => {
    const source = "3 <b>big <b>bold</b></b> <br> <i>words</i>";
    const selected = { hasSelection: true };
    expect(press(source, "", selected)).toMatchObject({ before: "<b>", after: "</b>" });
    expect(press(source, "3 <b><b></b></b>", selected)).toMatchObject({
      before: "<i>",
      after: "</i>",
    });
    expect(press("{name} <br>", "", selected)).toMatchObject({ before: "{name}", after: "" });
  });

  it("puts hidden formatting around the selection when the source has text in between", () => {
    const [first, second, third] = [0, 1, 2].map((index) => markup("HT", index));
    const source = `${first}${second}bold${third}`;
    expect(press(source, "gras", { hasSelection: true })).toMatchObject({
      before: second,
      after: third,
    });
  });
});

describe("what removing the tags deletes", () => {
  function without(text: string) {
    return tagRanges(text)
      .toReversed()
      .reduce((left, { start, end }) => left.slice(0, start) + left.slice(end), text);
  }

  it("deletes tags and placeholders, and keeps words, numbers and plurals", () => {
    expect(without("<b>Bonjour</b> {name} !")).toBe("Bonjour !");
    expect(without("{name} a 3 <i>{unit}</i> ici")).toBe("a 3 ici");
    expect(without("{n, plural, one {#} other {#}}")).toBe("{n, plural, one {#} other {#}}");
    expect(without(`${markup("HT", 0)}gras${markup("HT", 1)}`)).toBe("gras");
    expect(without("rien")).toBe("rien");
  });
});
