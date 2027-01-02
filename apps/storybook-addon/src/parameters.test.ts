import { describe, expect, it } from "vite-plus/test";

import { resolveStorySettings, type HyperlocaliseStorySettings } from "./parameters";

const STORY = { id: "checkout-pay--default", title: "Checkout/Pay", name: "Default" };

function settings(value: unknown): HyperlocaliseStorySettings {
  const result = resolveStorySettings(STORY, value, { isValidSelector: () => true });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.settings;
}

function problems(value: unknown, isValidSelector?: (selector: string) => boolean) {
  const result = resolveStorySettings(STORY, value, { isValidSelector });
  if (result.ok) throw new Error("expected problems");
  return result.problems;
}

describe("resolveStorySettings", () => {
  it("resolves absent parameters to the defaults", () => {
    expect(settings(undefined)).toEqual({
      version: 1,
      storyId: "checkout-pay--default",
      title: "Checkout/Pay",
      name: "Default",
      skip: false,
      viewports: [{ width: 1280, height: null }],
      keyAttribute: "data-i18n-key",
      sourcePathAttribute: "data-i18n-source-path",
      sourcePath: null,
      bindings: [],
      locales: [{ locale: null, globals: {} }],
      variants: [{ name: "default", globals: {} }],
      exclude: [],
      redact: [],
    });
  });

  it("resolves elements to leave out and to hide", () => {
    const resolved = settings({ exclude: [" .debug-bar "], redact: ["#email", "[data-private]"] });
    expect(resolved.exclude).toEqual([".debug-bar"]);
    expect(resolved.redact).toEqual(["#email", "[data-private]"]);
    expect(
      problems({ exclude: ".debug-bar", redact: ["ok", 1, "["] }, (selector) => selector !== "["),
    ).toMatchObject([
      { code: "invalid_type", path: "hyperlocalise.exclude" },
      { code: "invalid_type", path: "hyperlocalise.redact[1]" },
      { code: "invalid_selector", path: "hyperlocalise.redact[2]" },
    ]);
  });

  it("resolves the example from the issue", () => {
    const resolved = settings({
      viewports: [1440, 375, 768],
      bindings: { "checkout.pay": "[data-testid='pay-button']" },
    });
    expect(resolved.viewports.map((viewport) => viewport.width)).toEqual([375, 768, 1440]);
    expect(resolved.bindings).toEqual([
      { key: "checkout.pay", selector: "[data-testid='pay-button']", sourcePath: null },
    ]);
  });

  it("resolves viewports with a fixed height", () => {
    expect(settings({ viewports: [{ width: 375, height: 812 }, 375] }).viewports).toEqual([
      { width: 375, height: null },
      { width: 375, height: 812 },
    ]);
  });

  it("drops bindings and variants set to null, so a story can remove inherited ones", () => {
    const resolved = settings({
      bindings: {
        "checkout.pay": null,
        "checkout.total": { selector: "#total", sourcePath: "en/checkout.json" },
      },
      variants: { default: null, dark: { globals: { theme: "dark" } } },
    });
    expect(resolved.bindings).toEqual([
      { key: "checkout.total", selector: "#total", sourcePath: "en/checkout.json" },
    ]);
    expect(resolved.variants).toEqual([{ name: "dark", globals: { theme: "dark" } }]);
  });

  it("maps locales to the locale global", () => {
    expect(
      settings({
        localeGlobal: "lang",
        locales: ["en-US", { locale: "fr-FR", globals: { lang: "fr" } }],
      }).locales,
    ).toEqual([
      { locale: "en-US", globals: { lang: "en-US" } },
      { locale: "fr-FR", globals: { lang: "fr" } },
    ]);
  });

  it("keeps file disambiguation and attribute settings", () => {
    const resolved = settings({
      sourcePath: "locales/en/checkout.json",
      keyAttribute: "data-msg-id",
      sourcePathAttribute: "data-msg-file",
    });
    expect(resolved.sourcePath).toBe("locales/en/checkout.json");
    expect(resolved.keyAttribute).toBe("data-msg-id");
    expect(resolved.sourcePathAttribute).toBe("data-msg-file");
  });

  it("marks disabled stories as skipped", () => {
    expect(settings({ disable: true }).skip).toBe(true);
  });

  it("returns JSON-serializable settings", () => {
    const resolved = settings({ viewports: [375], bindings: { a: "#a" } });
    expect(JSON.parse(JSON.stringify(resolved))).toEqual(resolved);
  });

  it("reports every problem with its path", () => {
    expect(
      problems({
        viewports: [0, "wide", { width: 375, depth: 1 }, 375, 375],
        bindings: { "": "#a", "checkout.pay": 42 },
        locales: "en",
        variants: { "dark mode": {} },
        disable: "yes",
        colour: "blue",
      }),
    ).toEqual([
      { code: "unknown_field", path: "hyperlocalise.colour", message: "is not a known field" },
      {
        code: "invalid_type",
        path: "hyperlocalise.disable",
        message: "must be a boolean, not a string",
      },
      {
        code: "invalid_value",
        path: "hyperlocalise.viewports[0]",
        message: "must be between 1 and 10000",
      },
      {
        code: "invalid_type",
        path: "hyperlocalise.viewports[1]",
        message: "must be a width or { width, height }, not a string",
      },
      {
        code: "unknown_field",
        path: "hyperlocalise.viewports[2].depth",
        message: "is not a known field",
      },
      {
        code: "duplicate",
        path: "hyperlocalise.viewports[3]",
        message: "repeats viewport 375xauto",
      },
      {
        code: "duplicate",
        path: "hyperlocalise.viewports[4]",
        message: "repeats viewport 375xauto",
      },
      {
        code: "invalid_value",
        path: 'hyperlocalise.bindings[""]',
        message: "key must be 1 to 2048 bytes",
      },
      {
        code: "invalid_type",
        path: 'hyperlocalise.bindings["checkout.pay"]',
        message: "must be a selector or { selector, sourcePath }, not a number",
      },
      {
        code: "invalid_type",
        path: "hyperlocalise.locales",
        message: "must be an array, not a string",
      },
      {
        code: "invalid_value",
        path: "hyperlocalise.variants.dark mode",
        message:
          "variant names use letters, digits, '.', '_' and '-', and start with a letter or digit",
      },
    ]);
  });

  it("reports selectors the browser cannot parse", () => {
    expect(
      problems({ bindings: { "checkout.pay": "button[" } }, (selector) => !selector.endsWith("[")),
    ).toEqual([
      {
        code: "invalid_selector",
        path: 'hyperlocalise.bindings["checkout.pay"]',
        message: '"button[" is not a valid CSS selector',
      },
    ]);
  });

  it("measures keys, source paths and locales in UTF-8 bytes, as the bundle format does", () => {
    const key = "k".repeat(2_048);
    const path = "p".repeat(2_048);
    expect(
      settings({ sourcePath: path, bindings: { [key]: { selector: "#a", sourcePath: path } } })
        .bindings[0]?.key,
    ).toBe(key);

    // "é" is two bytes: 1,025 of them is 2,050 bytes.
    const long = "é".repeat(1_025);
    expect(
      problems({
        sourcePath: long,
        bindings: { [long]: "#a", short: { selector: "#b", sourcePath: long } },
        locales: ["é".repeat(18)],
      }).map((problem) => `${problem.path}: ${problem.message}`),
    ).toEqual([
      "hyperlocalise.sourcePath: must be 1 to 2048 bytes",
      `hyperlocalise.bindings[${JSON.stringify(long)}]: key must be 1 to 2048 bytes`,
      'hyperlocalise.bindings["short"].sourcePath: must be 1 to 2048 bytes',
      "hyperlocalise.locales[0]: must be 1 to 35 bytes",
    ]);
  });

  it("refuses a value that is not an object", () => {
    expect(problems([375])).toEqual([
      { code: "invalid_type", path: "hyperlocalise", message: "must be an object, not an array" },
    ]);
  });

  it("refuses empty lists and removing every variant", () => {
    expect(problems({ viewports: [] }).map((problem) => problem.path)).toEqual([
      "hyperlocalise.viewports",
    ]);
    expect(problems({ variants: { default: null } }).map((problem) => problem.path)).toEqual([
      "hyperlocalise.variants",
    ]);
  });
});
