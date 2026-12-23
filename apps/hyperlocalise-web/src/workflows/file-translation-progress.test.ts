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
  collectCompletedTranslationPageEntries,
  collectHtmlTranslationPageEntries,
  isFileTranslationCliHardFailure,
  restoreInlineTagPlaceholders,
} from "./file-translation-progress";

describe("collectCompletedTranslationPageEntries", () => {
  it("keeps completed translations from the extracted output", () => {
    expect(
      collectCompletedTranslationPageEntries({
        keys: ["greeting"],
        extracted: { greeting: "Bonjour" },
      }),
    ).toEqual({ greeting: "Bonjour" });
  });

  it("keeps a translation identical to its source", () => {
    expect(
      collectCompletedTranslationPageEntries({
        keys: ["brand"],
        extracted: { brand: "App Store" },
      }),
    ).toEqual({ brand: "App Store" });
  });

  it("throws when written row keys are missing from a default Excel extract", () => {
    expect(() =>
      collectCompletedTranslationPageEntries({
        keys: ["Strings!1:1"],
        extracted: { "Strings!A1": "Bon retour", "Strings!K1": "Ancien accueil" },
      }),
    ).toThrow("completed translation is missing from output");
  });

  it("keeps a page whose every value is the source text (brand names, en to en-GB)", () => {
    expect(
      collectCompletedTranslationPageEntries({
        keys: ["a", "b", "c"],
        extracted: { a: "iPhone 15", b: "AirPods Pro", c: "MacBook Air" },
      }),
    ).toEqual({ a: "iPhone 15", b: "AirPods Pro", c: "MacBook Air" });
  });

  it.each([
    ["missing", {}],
    ["blank", { greeting: "  " }],
  ])("throws when a written key is %s in the output", (_label, extracted) => {
    expect(() =>
      collectCompletedTranslationPageEntries({
        keys: ["greeting"],
        extracted,
      }),
    ).toThrow("completed translation is missing from output");
  });
});

describe("restoreInlineTagPlaceholders", () => {
  const OPEN = "\x1eHLMDPH_AB_0\x1f";
  const CLOSE = "\x1eHLMDPH_CD_1\x1f";
  const sourceEntries = { terms: `Please ${OPEN}sign up${CLOSE}.` };
  const aligned = { terms: "Merci de vous [inscrire](https://shop.example.com/join)." };
  const restore = (tagged: Record<string, string>) =>
    restoreInlineTagPlaceholders({ sourceEntries, aligned, tagged });

  it("gives a link its placeholders back", () => {
    const tagged = { terms: `Merci de vous ${OPEN}inscrire${CLOSE}.` };
    expect(restore(tagged)).toEqual(tagged);
  });

  it("keeps the aligned text when the file on its own has another string at the key", () => {
    expect(restore({ terms: `Une autre ${OPEN}phrase${CLOSE}.` })).toEqual(aligned);
    expect(restore({})).toEqual(aligned);
  });

  it("keeps the aligned text when the placeholders are not the source's", () => {
    const other = "\x1eHLMDPH_EF_1\x1f";
    expect(restore({ terms: `Merci de vous ${OPEN}inscrire${other}.` })).toEqual(aligned);
  });
});

describe("collectHtmlTranslationPageEntries", () => {
  it("matches HTML target text onto source tag-path keys", () => {
    expect(
      collectHtmlTranslationPageEntries({
        sourceEntries: {
          "html.p": "This page tests ",
          "html.p.strong": "tables",
          "html.p.strong.2": "bullet lists",
        },
        extracted: {
          "html.p": "Cette page teste ",
          "html.p.strong": "les tableaux",
          "html.p.strong.2": "les listes à puces",
          "html.143b270a32602d41": "ignored hashed key",
        },
        confirmed: {},
        writtenKeys: ["html.p", "html.p.strong", "html.p.strong.2"],
      }),
    ).toEqual({
      "html.p": "Cette page teste ",
      "html.p.strong": "les tableaux",
      "html.p.strong.2": "les listes à puces",
    });
  });

  it("skips already confirmed HTML path keys", () => {
    expect(
      collectHtmlTranslationPageEntries({
        sourceEntries: {
          "html.p": "This page tests ",
          "html.p.strong": "tables",
        },
        extracted: {
          "html.p": "Cette page teste ",
          "html.p.strong": "les tableaux",
        },
        confirmed: { "html.p": "Cette page teste " },
        writtenKeys: ["html.p", "html.p.strong"],
      }),
    ).toEqual({
      "html.p.strong": "les tableaux",
    });
  });

  it("ignores source text the CLI did not report written", () => {
    expect(
      collectHtmlTranslationPageEntries({
        sourceEntries: {
          "html.p": "This page tests ",
          "html.p.strong": "tables",
          "html.body.p": "English leftover",
        },
        extracted: {
          "html.p": "Cette page teste ",
          "html.p.strong": "les tableaux",
          "html.body.p": "English leftover",
        },
        confirmed: {},
        writtenKeys: ["html.p", "html.p.strong"],
      }),
    ).toEqual({
      "html.p": "Cette page teste ",
      "html.p.strong": "les tableaux",
    });
  });

  it("does not attach a later paragraph's key to the first sibling path", () => {
    expect(
      collectHtmlTranslationPageEntries({
        sourceEntries: {
          "html.p": "Welcome",
          "html.p.2": "Click ",
          "html.p.strong": "here",
          "html.p.3": " now.",
        },
        extracted: {
          "html.p": "Welcome",
          "html.p.2": "Cliquez ",
          "html.p.strong": "ici",
          "html.p.3": " maintenant.",
        },
        confirmed: {},
        writtenKeys: ["html.p.2", "html.p.strong", "html.p.3"],
      }),
    ).toEqual({
      "html.p.2": "Cliquez ",
      "html.p.strong": "ici",
      "html.p.3": " maintenant.",
    });
  });

  it("skips blank source text, whitespace-only extracts, and nothing written", () => {
    expect(
      collectHtmlTranslationPageEntries({
        sourceEntries: {
          "html.p": "Hello",
          "html.p.strong": "   ",
          "html.p.2": "World",
        },
        extracted: {
          "html.p": "   ",
          "html.p.strong": "monde",
          "html.p.2": "Monde",
        },
        confirmed: { "html.p.2": "" },
        writtenKeys: ["html.p", "html.p.strong", "html.p.2"],
      }),
    ).toEqual({});
    expect(
      collectHtmlTranslationPageEntries({
        sourceEntries: { "html.p": "Hello" },
        extracted: { "html.p": "Bonjour" },
        confirmed: {},
        writtenKeys: [],
      }),
    ).toEqual({});
  });
});

describe("isFileTranslationCliHardFailure", () => {
  it("treats a mixed success report as progress when hl reports task failures", () => {
    expect(
      isFileTranslationCliHardFailure(
        { succeeded: 99, failed: 1 },
        1,
        "run completed with failures: 1",
      ),
    ).toBe(false);
  });

  it("fails the step when hl exits after a write or lock error despite successes", () => {
    expect(
      isFileTranslationCliHardFailure(
        { succeeded: 99, failed: 0 },
        1,
        "flush outputs: write /tmp/out.json: disk full",
      ),
    ).toBe(true);
  });

  it("fails the step when every attempted key failed", () => {
    expect(
      isFileTranslationCliHardFailure(
        { succeeded: 0, failed: 1 },
        1,
        "run completed with failures: 1",
      ),
    ).toBe(true);
  });

  it("fails the step when hl exits non-zero without any successes", () => {
    expect(isFileTranslationCliHardFailure({ succeeded: 0, failed: 0 }, 1)).toBe(true);
  });

  it("accepts a fully successful report", () => {
    expect(isFileTranslationCliHardFailure({ succeeded: 10, failed: 0 }, 0)).toBe(false);
  });

  it("fails when the CLI exits 0 but reported only failures", () => {
    expect(isFileTranslationCliHardFailure({ succeeded: 0, failed: 3 }, 0)).toBe(true);
  });

  it("treats mixed success as progress when the CLI exits 0", () => {
    expect(isFileTranslationCliHardFailure({ succeeded: 2, failed: 1 }, 0)).toBe(false);
  });
});
