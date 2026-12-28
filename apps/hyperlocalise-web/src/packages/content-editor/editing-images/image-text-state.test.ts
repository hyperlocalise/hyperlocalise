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
import type {
  ImageTextRegion,
  ImageTextRegionTranslation,
} from "@/lib/projects/files/image-text-layers";
import { imageTextState, longerThanOriginal } from "./image-text-state";

function region(translation?: Partial<ImageTextRegionTranslation>): ImageTextRegion {
  return {
    id: "headline",
    text: "Start now",
    bounds: { x: 0, y: 0, width: 1, height: 1 },
    translations: translation ? { de: { text: "", instructions: "", ...translation } } : {},
  };
}

describe("imageTextState", () => {
  it("says who chose the wording when the image was not read again", () => {
    expect(imageTextState(region(), "de", false)).toBe("adapted");
    expect(imageTextState(region({ text: "  " }), "de", false)).toBe("adapted");
    expect(imageTextState(region({ text: "Jetzt starten" }), "de", false)).toBe("unchecked");
  });
  it("says what was read in the image", () => {
    expect(imageTextState(region({ text: "Jetzt", status: "verified" }), "de", false)).toBe(
      "matches",
    );
    expect(imageTextState(region({ text: "Jetzt", status: "mismatch" }), "de", false)).toBe(
      "mismatch",
    );
  });
  it("puts a change after the image was made first", () => {
    expect(imageTextState(region({ text: "Jetzt", status: "verified" }), "de", true)).toBe(
      "outdated",
    );
  });
});

describe("longerThanOriginal", () => {
  it("measures a much longer translation", () => {
    expect(longerThanOriginal("Start now", "Jetzt sofort starten")).toBeCloseTo(11 / 9);
  });
  it("leaves out small differences and short words", () => {
    expect(longerThanOriginal("New", "Neu!")).toBeNull();
    expect(longerThanOriginal("Ship in every language", "In jeder Sprache liefern")).toBeNull();
    expect(longerThanOriginal("", "Neu dazugekommen")).toBeNull();
  });
  it("counts characters such as 漢 as two and accents as none", () => {
    expect(longerThanOriginal("Save", "保存する")).toBeCloseTo(1);
    expect(longerThanOriginal("Tieng Viet", "Tiếng Việt".normalize("NFD"))).toBeNull();
  });
});
