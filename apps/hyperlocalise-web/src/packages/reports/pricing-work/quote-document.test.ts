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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  escapeHtml,
  quoteDocument,
  type QuoteSender,
} from "@/packages/reports/pricing-work/quote-document";
import { reportFormatMessages } from "@/packages/reports/showing-figures/report-format.messages";
import { reportsCostEstimate as estimateFigures } from "./pricing-work.fixture";

const intl = createIntl({ locale: "en", messages: {} });

const reportsCostEstimate = { ...estimateFigures, unit: "words" as const };
const details = { client: "Globex", reference: "PO-77", validDays: 14, issued: "2026-10-21" };
const sender: QuoteSender = {
  name: "Acme & Co",
  flagUrl: (locale) => (locale === "fr-FR" ? "/flags/fr.png" : null),
};

describe("quoteDocument", () => {
  it("prints the estimate's priced lines, fees and total with the person's details", () => {
    const html = quoteDocument(intl, reportsCostEstimate, details, sender);
    expect(html).toContain("<strong>Acme &amp; Co</strong>");
    expect(html).toContain("<span>Quote PO-77</span>");
    expect(html).toContain("<div>For Globex</div>");
    expect(html).toContain("October 21, 2026");
    expect(html).toContain("<strong>Valid until November 4, 2026</strong>");
    const total = Number(reportsCostEstimate.totals.costUsd).toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
    });
    expect(html).toContain(total);
    for (const fee of reportsCostEstimate.fixedFees)
      expect(html).toContain(`Fixed fee: ${fee.jobTitle}`);
    expect(html).toContain(
      '<img src="/flags/fr.png" alt="" width="16" height="16">French (France)',
    );
    expect(html).toContain('<td class="n left-out">No rate</td>');
    expect(html).toContain('<td class="n left-out">Not in total</td>');
    expect(html).toContain("8,270 units have no rate and are not in the total.");
  });

  it("notes when a line is estimated from memory match for post-edit pay", () => {
    const html = quoteDocument(
      intl,
      {
        ...reportsCostEstimate,
        rows: [{ ...reportsCostEstimate.rows[0], ratePricing: "post_edit" }],
        totals: { ...reportsCostEstimate.totals, unpricedUnits: 0, incomplete: false },
      },
      details,
      sender,
    );
    expect(html).toContain("Lines set to post-edit pricing are estimated from memory match");
  });

  it.each([
    ["words", "Words"],
    ["strings", "Strings"],
    ["characters", "Characters"],
    ["characters_with_spaces", "Characters with spaces"],
  ] as const)("says that its quantities are %s, and what each rate is per", (unit, label) => {
    const html = quoteDocument(intl, { ...reportsCostEstimate, unit }, details, sender);
    expect(html).toContain(`<th class="n">${label}</th>`);
    // The rate is per word whichever unit the quantities are in.
    expect(html).toContain("$0.12 / word");
  });

  it("names the unit in the page's language, escaped", () => {
    const translated = createIntl({
      locale: "fr",
      messages: { [reportFormatMessages.unitCharactersWithSpaces.id]: "Caractères & espaces" },
      onError: () => {},
    });
    const html = quoteDocument(
      translated,
      { ...reportsCostEstimate, unit: "characters_with_spaces" },
      details,
      sender,
    );
    expect(html).toContain('<th class="n">Caractères &amp; espaces</th>');
  });

  it("leaves out empty details and never lets them become markup", () => {
    const client = `<img src=x onerror="alert(1)">`;
    const html = quoteDocument(
      intl,
      reportsCostEstimate,
      { ...details, client, reference: "" },
      { ...sender, flagUrl: () => null },
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("<span>Quote</span>");
  });

  it("escapes every character HTML gives meaning to", () => {
    expect(escapeHtml(`a & b < c > d " e ' f`)).toBe("a &amp; b &lt; c &gt; d &quot; e &#39; f");
  });
});
