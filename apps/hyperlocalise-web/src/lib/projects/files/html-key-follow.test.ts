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

import { trimHtmlLayoutSpace } from "./html-ingest-entries";
import { displacedHtmlKey, planHtmlKeyRenames } from "./html-key-follow";

const row = (id: string, key: string, sourceText: string) => ({ id, key, sourceText });

describe("planHtmlKeyRenames", () => {
  it("leaves keys alone when no sentence moved", () => {
    expect(
      planHtmlKeyRenames(
        [row("a", "html.p", "One"), row("b", "html.p.2", "Two")],
        [
          { key: "html.p", text: "One" },
          { key: "html.p.2", text: "Two edited" },
        ],
      ),
    ).toEqual([]);
  });

  it("treats a string that only lost its layout whitespace as the same sentence", () => {
    expect(
      planHtmlKeyRenames(
        [row("a", "html.td", "\n    Dear trader,\n  ")],
        [{ key: "html.td", text: "Dear trader," }],
      ),
    ).toEqual([]);
  });

  it("moves the sentences after one added in the middle", () => {
    const renames = planHtmlKeyRenames(
      [row("a", "html.p", "One"), row("b", "html.p.2", "Two"), row("c", "html.p.3", "Three")],
      [
        { key: "html.p", text: "One" },
        { key: "html.p.2", text: "New" },
        { key: "html.p.3", text: "Two" },
        { key: "html.p.4", text: "Three" },
      ],
    );
    expect(renames).toEqual([
      { id: "b", from: "html.p.2", to: "html.p.3" },
      { id: "c", from: "html.p.3", to: "html.p.4" },
    ]);
  });

  it("moves sentences up after one is removed, and renames the removed one's row away", () => {
    const renames = planHtmlKeyRenames(
      [
        row("a1234567-x", "html.p", "Gone"),
        row("b", "html.p.2", "Two"),
        row("c", "html.p.3", "Three"),
      ],
      [
        { key: "html.p", text: "Two" },
        { key: "html.p.2", text: "Three" },
      ],
    );
    expect(renames).toEqual([
      { id: "b", from: "html.p.2", to: "html.p" },
      { id: "c", from: "html.p.3", to: "html.p.2" },
      {
        id: "a1234567-x",
        from: "html.p",
        to: displacedHtmlKey({ id: "a1234567-x", key: "html.p" }),
      },
    ]);
  });

  it("picks the nearest slot on the same tag path when the text repeats", () => {
    const renames = planHtmlKeyRenames(
      [
        row("far", "html.div.p", "Buy now"),
        row("a", "html.p", "Intro"),
        row("near", "html.p.2", "Buy now"),
      ],
      [
        { key: "html.p", text: "Added" },
        { key: "html.p.2", text: "Intro" },
        { key: "html.p.3", text: "Buy now" },
        { key: "html.div.p", text: "Buy now" },
      ],
    );
    expect(renames).toContainEqual({ id: "near", from: "html.p.2", to: "html.p.3" });
    expect(renames).toContainEqual({ id: "a", from: "html.p", to: "html.p.2" });
    expect(renames.find((rename) => rename.id === "far")).toBeUndefined();
  });

  it("keeps a sentence that was both edited and moved down on its translation", () => {
    const renames = planHtmlKeyRenames(
      [row("a", "html.p", "One"), row("b", "html.p.2", "Two"), row("c", "html.p.3", "Three")],
      [
        { key: "html.p", text: "New" },
        { key: "html.p.2", text: "One" },
        { key: "html.p.3", text: "Two, edited" },
        { key: "html.p.4", text: "Three" },
      ],
    );
    expect(renames).toEqual([
      { id: "a", from: "html.p", to: "html.p.2" },
      { id: "b", from: "html.p.2", to: "html.p.3" },
      { id: "c", from: "html.p.3", to: "html.p.4" },
    ]);
  });

  it("matches on the file's text when the source was edited here", () => {
    expect(
      planHtmlKeyRenames(
        [
          { id: "a", key: "html.p", sourceText: "Edited here", importedSourceText: "One" },
          row("b", "html.p.2", "Two"),
        ],
        [
          { key: "html.p", text: "Added" },
          { key: "html.p.2", text: "One" },
          { key: "html.p.3", text: "Two" },
        ],
      ),
    ).toEqual([
      { id: "a", from: "html.p", to: "html.p.2" },
      { id: "b", from: "html.p.2", to: "html.p.3" },
    ]);
  });

  it("follows a sentence whose link changed its URL", () => {
    const tag = (hash: string, index: number) => `\x1eHLHTPH_${hash}_${index}\x1f`;
    expect(
      planHtmlKeyRenames(
        [row("a", "html.p", `Read ${tag("AAAAAAAAAAAA", 0)}more${tag("BBBBBBBBBBBB", 1)}`)],
        [
          { key: "html.p", text: "Added" },
          { key: "html.p.2", text: `Read ${tag("CCCCCCCCCCCC", 0)}more${tag("BBBBBBBBBBBB", 1)}` },
        ],
      ),
    ).toEqual([{ id: "a", from: "html.p", to: "html.p.2" }]);
  });

  it("keeps the strings after an inline image once the image joins its sentence", () => {
    const tag = `\x1eHLHTPH_9517F18F9199_0\x1f`;
    expect(
      planHtmlKeyRenames(
        [
          row("t", "html.td.3", "Tap"),
          row("u", "html.td.4", "to turn on alerts."),
          row("o", "html.td.5", "Open Acme"),
        ],
        [
          { key: "html.td.3", text: `Tap ${tag} to turn on alerts.` },
          { key: "html.td.4", text: "Open Acme" },
        ],
      ),
    ).toEqual([
      { id: "o", from: "html.td.5", to: "html.td.4" },
      { id: "u", from: "html.td.4", to: displacedHtmlKey({ id: "u", key: "html.td.4" }) },
    ]);
  });

  it("ignores keys that are not native HTML strings", () => {
    expect(
      planHtmlKeyRenames([row("a", "title", "Hello")], [{ key: "html.p", text: "Hello" }]),
    ).toEqual([]);
  });
});

describe("trimHtmlLayoutSpace", () => {
  it("cuts layout whitespace and preheader padding, and keeps inner spacing", () => {
    expect(trimHtmlLayoutSpace("\n  Cher  trader,\u00a0\n")).toBe("Cher  trader,");
    expect(trimHtmlLayoutSpace("Aperçu&nbsp;&zwnj;&#8203;&NBSP;")).toBe("Aperçu");
    expect(trimHtmlLayoutSpace("Tom &amp; Jerry")).toBe("Tom &amp; Jerry");
  });
});
