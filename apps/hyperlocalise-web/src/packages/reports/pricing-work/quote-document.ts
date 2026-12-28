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
import { NO_VALUE_SIGN } from "@/components/ui/no-value";
import type { IntlShape } from "react-intl";

import { addDays } from "@/packages/reports/measuring-work/report-period";
import {
  formatCount,
  formatUsd,
  ratePerBasis,
  stepLabel,
  unitLabel,
} from "@/packages/reports/showing-figures/report-format";

import type { CostEstimate, CostEstimateReport } from "./cost-estimate";
import { quoteDialogMessages as messages } from "./quote-dialog.messages";

/** What the person says about a quote; `issued` is the day it is made. */
export type QuoteDetails = {
  client: string;
  reference: string;
  validDays: number;
  issued: string;
};

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Text as HTML: the client and reference are the person's own words, never markup. */
export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character]!);
}

/** The printed quote as a standalone HTML page, every value escaped. */
export function quoteDocument(intl: IntlShape, estimate: CostEstimateReport, quote: QuoteDetails) {
  const t = (
    descriptor: Parameters<IntlShape["formatMessage"]>[0],
    values?: Record<string, string>,
  ) => escapeHtml(intl.formatMessage(descriptor, values));
  const day = (value: string) =>
    escapeHtml(
      // oxlint-disable-next-line hyperlocalise/one-date-look -- A printed letter writes the month in full.
      intl.formatDate(`${value}T00:00:00Z`, {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    );
  // What the quantities count, worded as in the estimate. A rate says its own unit, which may differ.
  const unit = escapeHtml(unitLabel(intl, estimate.unit));
  const facts = [
    quote.client ? [t(messages.forLabel), escapeHtml(quote.client)] : null,
    quote.reference ? [t(messages.referenceLabel), escapeHtml(quote.reference)] : null,
    [t(messages.dateLabel), day(quote.issued)],
    [t(messages.validUntilLabel), day(addDays(quote.issued, quote.validDays))],
    [t(messages.unitsLabel), unit],
  ].filter((fact): fact is string[] => fact !== null);
  const lines = estimate.rows.map((row) => {
    const rate =
      row.pricing === "none"
        ? t(messages.noRate)
        : row.rate && row.basis
          ? escapeHtml(ratePerBasis(intl, row.rate, row.basis))
          : "";
    const amount =
      row.pricing === "none"
        ? ""
        : row.costUsd === null
          ? NO_VALUE_SIGN
          : escapeHtml(formatUsd(intl, row.costUsd));
    return `<tr>
        <td>${escapeHtml(row.targetLocale)}</td>
        <td>${escapeHtml(stepLabel(intl, row.step))}</td>
        <td class="n">${escapeHtml(formatCount(intl, row.units))}</td>
        <td class="n">${rate}</td>
        <td class="n">${amount}</td>
      </tr>`;
  });
  const fees = estimate.fixedFees.map(
    (fee) => `<tr>
      <td colspan="2">${t(messages.fixedFee, { task: fee.jobTitle })}</td>
      <td></td><td></td>
      <td class="n">${escapeHtml(formatUsd(intl, fee.amountUsd))}</td>
    </tr>`,
  );
  return `<!doctype html>
<html lang="${escapeHtml(intl.locale)}">
<head>
<meta charset="utf-8">
<title>${t(messages.quoteHeading)}</title>
<style>
  body { font: 13px/1.5 system-ui, sans-serif; color: #111; margin: 40px; }
  h1 { font-size: 24px; margin: 0 0 16px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0 0 24px; }
  dt { font-weight: 600; }
  dd { margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 6px 8px; border-bottom: 1px solid #ddd; text-align: left; }
  th { font-weight: 600; }
  .n { text-align: right; font-variant-numeric: tabular-nums; }
  tfoot td { font-weight: 700; border-bottom: none; }
  p.note { color: #555; margin-top: 16px; }
</style>
</head>
<body>
<h1>${t(messages.quoteHeading)}</h1>
<dl>${facts.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("")}</dl>
<table>
  <thead><tr>
    <th>${t(messages.languageColumn)}</th>
    <th>${t(messages.stepColumn)}</th>
    <th class="n">${unit}</th>
    <th class="n">${t(messages.rateColumn)}</th>
    <th class="n">${t(messages.amountColumn)}</th>
  </tr></thead>
  <tbody>${[...lines, ...fees].join("")}</tbody>
  <tfoot><tr>
    <td colspan="4" class="n">${t(messages.total)}</td>
    <td class="n">${escapeHtml(formatUsd(intl, estimate.totals.costUsd))}</td>
  </tr></tfoot>
</table>
${quoteCaveats(intl, estimate)
  .map((note) => `<p class="note">${escapeHtml(note)}</p>`)
  .join("")}
</body>
</html>`;
}

/**
 * What a quote's total leaves out or estimates, as plain text for the dialog and, escaped, the
 * printed quote. Empty when every line is priced exactly.
 */
export function quoteCaveats(intl: IntlShape, estimate: CostEstimate): string[] {
  const notes: string[] = [];
  if (estimate.totals.unpricedUnits > 0) {
    notes.push(
      intl.formatMessage(messages.unpricedNote, {
        count: Math.round(estimate.totals.unpricedUnits),
      }),
    );
  }
  if (estimate.totals.unavailableUnits > 0) {
    notes.push(
      intl.formatMessage(messages.unavailableNote, {
        count: Math.round(estimate.totals.unavailableUnits),
      }),
    );
  }
  if (estimate.totals.uncounted > 0) {
    notes.push(
      intl.formatMessage(messages.uncountedNote, { count: Math.round(estimate.totals.uncounted) }),
    );
  }
  if (estimate.fixedFeesLeftOut > 0) {
    notes.push(intl.formatMessage(messages.fixedFeesNote, { count: estimate.fixedFeesLeftOut }));
  }
  if (estimate.rows.some((row) => row.unestimated)) {
    notes.push(intl.formatMessage(messages.unestimatedNote));
  }
  if (estimate.rows.some((row) => row.ratePricing === "post_edit")) {
    notes.push(intl.formatMessage(messages.postEditNote));
  }
  if (estimate.totals.incomplete && notes.length === 0) {
    notes.push(intl.formatMessage(messages.notExact));
  }
  return notes;
}
