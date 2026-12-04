import { describe, expect, it } from "vite-plus/test";

import { mergePseudoOptions, pseudoLocalize } from "./pseudo-localize";

describe("pseudoLocalize", () => {
  it("accents, lengthens and brackets text", () => {
    const out = pseudoLocalize("Save changes", {
      expansionPercent: 40,
      accents: true,
      brackets: true,
    });
    expect(out.startsWith("[")).toBe(true);
    expect(out.endsWith("]")).toBe(true);
    expect(out).toContain("Š");
    // 11 letters × 40% → 5 extra characters, plus 2 brackets.
    expect(Array.from(out).length).toBe(Array.from("Save changes").length + 5 + 2);
  });

  it("leaves placeholders, tags and printf tokens alone", () => {
    const out = pseudoLocalize("Hi {name}, <b>%s</b> {{count}}", {
      expansionPercent: 0,
      accents: true,
      brackets: false,
    });
    expect(out).toBe("Ĥí {name}, <b>%s</b> {{count}}");
  });

  it("pads text without vowels", () => {
    expect(pseudoLocalize("XYZ", { expansionPercent: 100, accents: false, brackets: false })).toBe(
      "XYZ~~~",
    );
  });

  it("keeps empty text empty", () => {
    expect(pseudoLocalize("  ")).toBe("  ");
  });

  it("clamps stored options", () => {
    expect(mergePseudoOptions({ expansionPercent: 900, accents: false })).toEqual({
      expansionPercent: 300,
      accents: false,
      brackets: true,
    });
  });
});
