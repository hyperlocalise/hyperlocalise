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
  isJoinedSegmentSource,
  segmentEditSupportedPath,
  segmentSourcePieces,
  segmentSplitPoints,
} from "./content-editor-segment-split-points";

const RS = String.fromCharCode(0x1e);
const US = String.fromCharCode(0x1f);
const bold = (index: number) => `${RS}HLOXPH_6F30_${index}${US}`;
const join = (index: number) => `${RS}HLJNPH_0_${index}${US}`;

describe("segment split points", () => {
  it("splits before each word that leaves text on both sides", () => {
    const source = "One two. Three";
    const points = segmentSplitPoints(source);
    expect(segmentSourcePieces(source, points)).toEqual(["One ", "two. ", "Three"]);
  });

  it("never splits inside a placeholder or beside one with no text", () => {
    const source = `${bold(1)}Bold text${bold(2)} rest`;
    const pieces = segmentSourcePieces(source, segmentSplitPoints(source));
    expect(pieces).toEqual([`${bold(1)}Bold `, `text${bold(2)} `, "rest"]);
    expect(segmentSplitPoints(`${bold(1)} word`)).toEqual([]);
  });

  it("splits after a sentence end in text written without spaces", () => {
    expect(segmentSourcePieces("你好。再见", segmentSplitPoints("你好。再见"))).toEqual([
      "你好。",
      "再见",
    ]);
  });

  it("splits a joined segment only at its join points", () => {
    const source = `First para${join(1)}Second para${join(2)}Third`;
    expect(isJoinedSegmentSource(source)).toBe(true);
    expect(isJoinedSegmentSource("plain text")).toBe(false);
    const points = segmentSplitPoints(source);
    expect(segmentSourcePieces(source, points)).toEqual([
      "First para",
      `${join(1)}Second para`,
      `${join(2)}Third`,
    ]);
  });

  it("offers split and join for document files only", () => {
    expect(segmentEditSupportedPath("docs/Brochure.DOCX")).toBe(true);
    expect(segmentEditSupportedPath("site/index.html")).toBe(true);
    expect(segmentEditSupportedPath("guide.mdx")).toBe(true);
    expect(segmentEditSupportedPath("locales/en.json")).toBe(false);
    expect(segmentEditSupportedPath(undefined)).toBe(false);
  });
});
