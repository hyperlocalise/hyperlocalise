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

import { extractHtmlIngestEntries } from "./html-ingest-entries";
import { htmlCopySourcePrefills, isHtmlCopySourceText, unescapeHtml } from "./html-copy-source";

describe("isHtmlCopySourceText", () => {
  it.each(["2026", "©", "&copy; 2026", "—", "&mdash;", "+12.5%", "1,000.00", "$5"])(
    "treats %j as nothing to translate",
    (text) => {
      expect(isHtmlCopySourceText(text)).toBe(true);
    },
  );

  it.each(["BTC/USDT", "Hello", "&Eacute;t&eacute;", "2026年", "Q4 2026", ""])(
    "treats %j as translatable",
    (text) => {
      expect(isHtmlCopySourceText(text)).toBe(false);
    },
  );

  it.each([
    "${coupon}",
    "<%link%>",
    "&lt;%= user.name %&gt;",
    "{{ user.name }}",
    "{{{body}}}",
    "{name}",
    "%{name}",
    "%name%",
    "%%name%%",
    "*|FNAME|*",
    "${price} / 12 — {{unit}}",
  ])("treats the token-only string %j as nothing to translate", (text) => {
    expect(isHtmlCopySourceText(text)).toBe(true);
  });

  it.each([
    "Hello ${name}",
    "${price} per month",
    '{{ name | default: "friend" }}',
    "{count, plural, one {# bag} other {# bags}}",
    "{Shop now}",
    "<% if member %>",
    "50% off",
  ])("treats %j as translatable", (text) => {
    expect(isHtmlCopySourceText(text)).toBe(false);
  });

  it("counts the file's custom placeholders as tokens", () => {
    const patterns = ["⟦[A-Z0-9]+⟧"];
    expect(isHtmlCopySourceText("⟦AMOUNT1⟧ – ⟦AMOUNT2⟧", patterns)).toBe(true);
    expect(isHtmlCopySourceText("⟦AMOUNT1⟧")).toBe(false);
    expect(isHtmlCopySourceText("Pay ⟦AMOUNT1⟧", patterns)).toBe(false);
    expect(htmlCopySourcePrefills({ a: "⟦AMOUNT1⟧", b: "Pay" }, patterns)).toEqual({
      a: "⟦AMOUNT1⟧",
    });
  });

  it("ignores inline-tag placeholders", () => {
    const entries = extractHtmlIngestEntries("<p><b>2026</b> / <i>2027</i></p>", {
      foldInline: true,
    });
    expect(isHtmlCopySourceText(entries["html.p"] ?? "")).toBe(true);
  });
});

describe("htmlCopySourcePrefills", () => {
  it("copies source for keys with nothing to translate", () => {
    const source = extractHtmlIngestEntries(
      "<p>Trade</p><table><tr><td>2026</td><td>BTC/USDT</td><td>&copy;</td></tr></table>",
    );
    expect(htmlCopySourcePrefills(source)).toEqual({ "html.table.tr.td": "2026" });
  });
});

describe("unescapeHtml", () => {
  it("decodes named and numeric entities", () => {
    expect(unescapeHtml("&copy; &#8212; &#x41; &unknown;")).toBe("© — A &unknown;");
  });
});
