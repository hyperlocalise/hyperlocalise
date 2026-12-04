import { describe, expect, it } from "vite-plus/test";

import { buildPatternKeyName, caseName, mintPatternKey } from "./key-naming";
import { findModeForLocale, mintVariableKey, variableKeyParts } from "./variables-model";

describe("key naming", () => {
  it("builds snake and camel names", () => {
    expect(caseName("Pay Button (Primary)", "snake")).toBe("pay_button_primary");
    expect(caseName("payButton primary", "camel")).toBe("payButtonPrimary");
    expect(caseName("Café", "snake")).toBe("cafe");
  });

  it("drops empty segments such as a missing frame", () => {
    expect(
      buildPatternKeyName(
        "[%page].[%frame].[%element]",
        { page: "Home", frame: null, element: "Title" },
        "snake",
      ),
    ).toBe("home.title");
  });

  it("adds a suffix when a key is taken", () => {
    const used = new Set(["figma.k.home.title"]);
    expect(
      mintPatternKey("[%page].[%element]", { page: "Home", element: "Title" }, "snake", used),
    ).toBe("figma.k.home.title_2");
    expect(used.has("figma.k.home.title_2")).toBe(true);
  });

  it("returns null when names give nothing", () => {
    expect(mintPatternKey("[%element]", { element: "🙂" }, "snake", new Set())).toBeNull();
  });
});

describe("variables model", () => {
  it("splits variable groups", () => {
    expect(variableKeyParts("Copy", "button/primary/label")).toEqual({
      collection: "Copy",
      group: "button primary",
      variable: "label",
    });
    expect(mintVariableKey("Copy", "button/primary/label", "snake", new Set())).toBe(
      "figma.k.copy.button_primary.label",
    );
  });

  it("finds a language's mode ignoring case and separator", () => {
    const modes = [{ name: "Default" }, { name: "fr_CA" }];
    expect(findModeForLocale(modes, "fr-ca")).toBe(modes[1]);
    expect(findModeForLocale(modes, "de")).toBeUndefined();
  });
});
