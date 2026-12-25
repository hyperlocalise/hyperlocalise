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

import { escapeHtml, quoteDocument } from "@/packages/reports/pricing-work/quote-document";
import { reportFormatMessages } from "@/packages/reports/showing-figures/report-format.messages";
import { reportsCostEstimate as estimateFigures } from "./pricing-work.fixture";

const intl = createIntl({ locale: "en", messages: {} });

const reportsCostEstimate = { ...estimateFigures, unit: "words" as const };
const details = { client: "Globex", reference: "PO-77", validDays: 14, issued: "2026-10-21" };

describe("quoteDocument", () => {
  it("prints the estimate's priced lines, fees and total with the person's details", () => {
    const html = quoteDocument(intl, reportsCostEstimate, {
      client: "Globex",
      reference: "PO-77",
      validDays: 14,
      issued: "2026-10-21",
    });
    expect(html).toContain("<dt>For</dt><dd>Globex</dd>");
    expect(html).toContain("<dt>Reference</dt><dd>PO-77</dd>");
    expect(html).toContain("<dt>Date</dt><dd>October 21, 2026</dd>");
    expect(html).toContain("<dt>Valid until</dt><dd>November 4, 2026</dd>");
    const total = Number(reportsCostEstimate.totals.costUsd).toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
    });
    expect(html).toContain(total);
    for (const fee of reportsCostEstimate.fixedFees)
      expect(html).toContain(`Fixed fee: ${fee.jobTitle}`);
    expect(html).toContain("fr-FR");
    expect(html).toContain("No rate");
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
      { client: "Globex", reference: "PO-77", validDays: 14, issued: "2026-10-21" },
    );
    expect(html).toContain("Lines set to post-edit pricing are estimated from memory match");
  });

  it.each([
    ["words", "Words"],
    ["strings", "Strings"],
    ["characters", "Characters"],
    ["characters_with_spaces", "Characters with spaces"],
  ] as const)("says that its quantities are %s, and what each rate is per", (unit, label) => {
    const html = quoteDocument(intl, { ...reportsCostEstimate, unit }, details);
    expect(html).toContain(`<dt>Units</dt><dd>${label}</dd>`);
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
    );
    expect(html).toContain("<dd>Caractères &amp; espaces</dd>");
  });

  it("leaves out empty details and never lets them become markup", () => {
    const html = quoteDocument(intl, reportsCostEstimate, {
      client: `<img src=x onerror="alert(1)">`,
      reference: "",
      validDays: 30,
      issued: "2026-10-21",
    });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).not.toContain("<dt>Reference</dt>");
  });

  it("escapes every character HTML gives meaning to", () => {
    expect(escapeHtml(`a & b < c > d " e ' f`)).toBe("a &amp; b &lt; c &gt; d &quot; e &#39; f");
  });
});
