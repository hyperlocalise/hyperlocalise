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
  compareHtmlPreviewGeometry,
  htmlPreviewWarningNodeIds,
  isHtmlPreviewFontMissing,
  parseHtmlPreviewFontFamilies,
  type HtmlPreviewNodeGeometry,
} from "./html-preview-layout";

// Measuring real layout is covered in Chromium by html-preview-layout.browser.ts.

const fits = { reliable: true, cut: null, spills: false, hidden: false } as const;
const clipped = { ...fits, cut: "clipped" } as const;
const ellipsis = { ...fits, cut: "ellipsis" } as const;
const spilling = { ...fits, spills: true } as const;
const hidden = { ...clipped, hidden: true } as const;

describe("compareHtmlPreviewGeometry", () => {
  it.each<[string, HtmlPreviewNodeGeometry, HtmlPreviewNodeGeometry, string]>([
    ["both fit", fits, fits, "fits"],
    ["the translation is cut", fits, clipped, "clipped"],
    ["the translation is shortened", fits, ellipsis, "ellipsis"],
    ["the translation is pushed out of sight", fits, hidden, "clipped"],
    ["the translation spills", fits, spilling, "overflow"],
    ["a spill becomes a cut", spilling, clipped, "clipped"],
    ["the source was cut too", ellipsis, clipped, "existing"],
    ["the source spilled too", spilling, spilling, "existing"],
    ["only the source is cut", clipped, fits, "fits"],
    ["the source is hidden", hidden, fits, "unknown"],
    ["the source cannot be measured", { reliable: false }, fits, "unknown"],
    ["the translation cannot be measured", fits, { reliable: false }, "unknown"],
  ])("when %s", (_, source, target, kind) => {
    expect(compareHtmlPreviewGeometry(source, target).kind).toBe(kind);
  });
});

describe("isHtmlPreviewFontMissing", () => {
  const missing = (
    fontFamily: string,
    declared: Record<string, "ok" | "error"> = {},
    installed: string[] = [],
  ) =>
    isHtmlPreviewFontMissing(fontFamily, new Map(Object.entries(declared)), (family) =>
      installed.includes(family),
    );

  it("reads quoted families", () => {
    expect(parseHtmlPreviewFontFamilies(`"Acme, Sans", 'Inter' , sans-serif`)).toEqual([
      "acme, sans",
      "inter",
      "sans-serif",
    ]);
  });

  it("needs the font the page asks for first", () => {
    expect(missing("Inter, sans-serif", { inter: "ok" })).toBe(false);
    expect(missing("Inter, sans-serif", { inter: "error" })).toBe(true);
    expect(missing("Inter, Arial, sans-serif", {}, ["arial"])).toBe(true);
    expect(missing("Inter, sans-serif", {}, ["inter"])).toBe(false);
    expect(missing("sans-serif")).toBe(false);
  });

  it("lets a system stack skip the fonts of other systems", () => {
    expect(missing(`-apple-system, "Segoe UI", Roboto, sans-serif`)).toBe(false);
    expect(missing("Roboto, sans-serif")).toBe(true);
  });
});

describe("htmlPreviewWarningNodeIds", () => {
  it("marks only what the translation caused", () => {
    const ids = htmlPreviewWarningNodeIds(
      new Map([
        ["a", { kind: "clipped" }],
        ["b", { kind: "existing" }],
        ["c", { kind: "unknown", reason: "fonts" }],
        ["d", { kind: "overflow" }],
        ["e", { kind: "ellipsis" }],
        ["f", { kind: "fits" }],
      ] as const),
    );
    expect([...ids]).toEqual(["a", "d", "e"]);
  });
});
