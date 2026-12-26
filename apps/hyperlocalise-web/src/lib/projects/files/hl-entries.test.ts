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
  entriesByStoredKey,
  entriesFromHlOutput,
  fileKeysByStoredKey,
  parseHlEntriesJson,
} from "./hl-entries";

describe("parseHlEntriesJson", () => {
  it("accepts mixed plain strings and enriched entry objects", () => {
    expect(
      parseHlEntriesJson({
        plain: "Hello",
        cta: { text: "Continue", maxLength: 24, context: "button" },
      }),
    ).toEqual({
      plain: "Hello",
      cta: { text: "Continue", maxLength: 24, context: "button" },
    });
  });

  it("rejects non-object payloads and invalid entry shapes", () => {
    expect(() => parseHlEntriesJson([])).toThrow(/must be a JSON object/);
    expect(() => parseHlEntriesJson({ bad: 12 })).toThrow(/must be a string or object/);
    expect(() => parseHlEntriesJson({ bad: { maxLength: 4 } })).toThrow(
      /must be a string or object/,
    );
  });

  it("skips the reserved document envelope", () => {
    expect(
      parseHlEntriesJson({
        "md.Heading[0]": { text: "Title", fingerprint: "abc", path: "Heading[0]", kind: "body" },
        __hl_document: { format: "markdown", parts: [] },
      }),
    ).toEqual({
      "md.Heading[0]": { text: "Title", fingerprint: "abc", path: "Heading[0]", kind: "body" },
    });
  });
});

describe("file order", () => {
  it("numbers the entries __hl_order lists and carries the place onto source entries", () => {
    const payload = parseHlEntriesJson({
      "md.p.10": "Tenth",
      "md.p.2": { text: "Second", context: "intro" },
      unlisted: "No order",
      __hl_order: ["md.p.2", "gone", "md.p.10", 7],
    });

    expect(payload).toEqual({
      "md.p.10": { text: "Tenth", position: 2 },
      "md.p.2": { text: "Second", context: "intro", position: 1 },
      unlisted: "No order",
    });
    expect(entriesFromHlOutput(payload)).toEqual([
      { key: "md.p.10", text: "Tenth", context: null, type: "string", position: 2 },
      { key: "md.p.2", text: "Second", context: "intro", type: "string", position: 1 },
      { key: "unlisted", text: "No order", context: null, type: "string" },
    ]);
  });
});

describe("entriesFromHlOutput", () => {
  it("maps plain hl entries output into project source string entries", () => {
    expect(
      entriesFromHlOutput({
        "greeting.title": "Hello",
        "greeting.subtitle": "Welcome",
      }),
    ).toEqual([
      {
        key: "greeting.title",
        text: "Hello",
        context: null,
        type: "string",
      },
      {
        key: "greeting.subtitle",
        text: "Welcome",
        context: null,
        type: "string",
      },
    ]);
  });

  it("maps enriched hl entries output with FormatJS context", () => {
    expect(
      entriesFromHlOutput({
        "checkout.submit": { text: "Submit", context: "Checkout CTA" },
        "home.title": "Home",
      }),
    ).toEqual([
      {
        key: "checkout.submit",
        text: "Submit",
        context: "Checkout CTA",
        type: "string",
      },
      {
        key: "home.title",
        text: "Home",
        context: null,
        type: "string",
      },
    ]);
  });

  it("maps enriched hl entries output with maxLength metadata", () => {
    expect(
      entriesFromHlOutput({
        cta: { text: "Continue", maxLength: 24 },
        plain: "No limit",
      }),
    ).toEqual([
      {
        key: "cta",
        text: "Continue",
        context: null,
        type: "string",
        maxLength: 24,
      },
      {
        key: "plain",
        text: "No limit",
        context: null,
        type: "string",
      },
    ]);
  });

  it("keeps Office inline tags and drops malformed ones", () => {
    const text = "\x1eHLOXPH_6F30_0\x1fProof of payment:\x1eHLOXPH_6330_1\x1f A receipt.";
    expect(
      entriesFromHlOutput({
        "word/document.xml#5": {
          text,
          inlineTags: { HLOXPH_6F30_0: "<b>", HLOXPH_6330_1: "</b>" },
        },
        "word/document.xml#6": {
          text: "Plain",
          inlineTags: { HLOXPH_6130_0: 3 } as unknown as Record<string, string>,
        },
      }),
    ).toEqual([
      {
        key: "word/document.xml#5",
        text,
        context: null,
        type: "string",
        inlineTags: { HLOXPH_6F30_0: "<b>", HLOXPH_6330_1: "</b>" },
      },
      { key: "word/document.xml#6", text: "Plain", context: null, type: "string" },
    ]);
  });

  it("keeps ordinary resource strings that look like callout fences", () => {
    expect(
      entriesFromHlOutput({
        "examples.callout": ":::callout examples",
      }),
    ).toEqual([
      {
        key: "examples.callout",
        text: ":::callout examples",
        context: null,
        type: "string",
      },
    ]);
  });

  it("drops Intercom callout fence lines", () => {
    expect(
      entriesFromHlOutput({
        "md.Paragraph[4]/line[0]":
          ':::callout backgroundColor="#feedaf80"\nborderColor="#fbc91633"',
        "md.Paragraph[4]/line[1]": "For a public article to be enabled for Fin",
        "md.Paragraph[4]/line[2]": ":::",
      }),
    ).toEqual([
      {
        key: "md.Paragraph[4]/line[1]",
        text: "For a public article to be enabled for Fin",
        context: null,
        type: "string",
      },
    ]);
  });

  it("drops blank keys, empty values, and non-positive maxLength values", () => {
    expect(
      entriesFromHlOutput({
        "": "ignored",
        "valid.key": "   ",
        "kept.key": "Value",
        "limited.key": { text: "Short", maxLength: 0 },
      }),
    ).toEqual([
      {
        key: "kept.key",
        text: "Value",
        context: null,
        type: "string",
      },
      {
        key: "limited.key",
        text: "Short",
        context: null,
        type: "string",
      },
    ]);
  });

  it("preserves HTML inline placeholders through JSON", () => {
    const sourceText =
      "This paragraph has \u001eHLHTPH_AABBCCDDEEFF_0\u001fbold text\u001eHLHTPH_AABBCCDDEEFF_1\u001f.";
    const payload = parseHlEntriesJson(JSON.parse(JSON.stringify({ "html.p[0]": sourceText })));

    expect(entriesFromHlOutput(payload)).toEqual([
      {
        key: "html.p[0]",
        text: sourceText,
        context: null,
        type: "string",
      },
    ]);
  });

  it("truncates fractional maxLength values from hl entries output", () => {
    expect(
      entriesFromHlOutput({
        cta: { text: "Continue", maxLength: 24.9 },
      }),
    ).toEqual([
      {
        key: "cta",
        text: "Continue",
        context: null,
        type: "string",
        maxLength: 24,
      },
    ]);
  });
});

describe("entriesByStoredKey", () => {
  it("trims keys as ingest does, such as a msgid that ends in a line break", () => {
    expect(entriesByStoredKey({ "Hello\n": "Bonjour\n", save: "Enregistrer" })).toEqual({
      Hello: "Bonjour\n",
      save: "Enregistrer",
    });
  });

  it("keeps the entry already spelled as the stored key", () => {
    expect(entriesByStoredKey({ Hello: "Salut", "Hello\n": "Bonjour\n" })).toEqual({
      Hello: "Salut",
    });
  });
});

describe("fileKeysByStoredKey", () => {
  it("names only the keys the project stores trimmed", () => {
    expect(fileKeysByStoredKey({ "Done\n": "Done", Cancel: "Cancel" })).toEqual({
      Done: "Done\n",
    });
  });

  it("leaves a stored key to the entry that is spelled the same", () => {
    expect(fileKeysByStoredKey({ "Done\n": "Done", Done: "Done" })).toEqual({});
  });
});
