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

import { qaDisplayText, qaFileName } from "./qa-display-text";

const RS = String.fromCharCode(0x1e);
const US = String.fromCharCode(0x1f);
const token = (id: string) => `${RS}HLMDPH_${id}${US}`;

describe("qaDisplayText", () => {
  it("shows the code a markdown token stands for, taken from the translation", () => {
    const source = `Engineers write messages in ${token("0B933112DCEA_0")} and ${token("F4A6ECDDDAD2_1")}.`;
    const target = "Ingeniører skriver beskeder i `defineMessages` og `<FormattedMessage />`.";

    expect(qaDisplayText(source, target)).toBe(
      "Engineers write messages in `defineMessages` and `<FormattedMessage />`.",
    );
  });

  it("expands code spans and links together in document order", () => {
    const source = `Run ${token("AAAAAAAAAAAA_0")} then read ${token("BBBBBBBBBBBB_1")}docs${token("CCCCCCCCCCCC_2")}.`;
    const target = "Kør `make test` og læs [dokumentation](https://example.com/docs).";

    expect(qaDisplayText(source, target)).toBe(
      "Run `make test` then read [docs](https://example.com/docs).",
    );
  });

  it("falls back to a short label when the other side has no matching code", () => {
    const source = `Tag ${token("37AB0F4842DD_0")} expects a file.`;

    expect(qaDisplayText(source, "Tag forventer en fil.")).toBe("Tag MD#0 expects a file.");
  });

  it("leaves text without tokens untouched, including doubled spaces", () => {
    expect(qaDisplayText("Pay  now ", "Payer")).toBe("Pay  now ");
  });
});

describe("qaFileName", () => {
  it("returns the last path segment", () => {
    expect(qaFileName("_posts/en/what-is-a-website-localisation-audit.md")).toBe(
      "what-is-a-website-localisation-audit.md",
    );
  });

  it("returns null without a path", () => {
    expect(qaFileName(null)).toBeNull();
  });
});
