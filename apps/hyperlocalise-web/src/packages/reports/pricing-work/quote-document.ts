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

import { getLocaleLabel, localeDirection } from "@/lib/i18n/locales";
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

/** What the app knows about who the quote is from. */
export type QuoteSender = {
  /** The workspace. The client sees its name, not ours. */
  name: string;
  /** The picture of a language's flag, because Windows has no flag emoji. Null without one. */
  flagUrl: (locale: string) => string | null;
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
export function quoteDocument(
  intl: IntlShape,
  estimate: CostEstimateReport,
  quote: QuoteDetails,
  sender: QuoteSender,
) {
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
  const language = (locale: string) => {
    const url = sender.flagUrl(locale);
    const flag = url ? `<img src="${escapeHtml(url)}" alt="" width="16" height="16">` : "";
    return `${flag}${escapeHtml(getLocaleLabel(locale, intl.locale))}`;
  };
  const lines = estimate.rows.map((row) => {
    const unpriced = row.pricing === "none";
    const rate = unpriced
      ? t(messages.noRate)
      : row.rate && row.basis
        ? escapeHtml(ratePerBasis(intl, row.rate, row.basis))
        : "";
    const amount = unpriced
      ? t(messages.notInTotal)
      : row.costUsd === null
        ? NO_VALUE_SIGN
        : escapeHtml(formatUsd(intl, row.costUsd));
    const look = unpriced ? "n left-out" : "n";
    return `<tr>
        <td>${language(row.targetLocale)}</td>
        <td>${escapeHtml(stepLabel(intl, row.step))}</td>
        <td class="n">${escapeHtml(formatCount(intl, row.units))}</td>
        <td class="${look}">${rate}</td>
        <td class="${look}">${amount}</td>
      </tr>`;
  });
  const fees = estimate.fixedFees.map(
    (fee) => `<tr>
      <td colspan="4">${t(messages.fixedFee, { task: fee.jobTitle })}</td>
      <td class="n">${escapeHtml(formatUsd(intl, fee.amountUsd))}</td>
    </tr>`,
  );
  const total = escapeHtml(formatUsd(intl, estimate.totals.costUsd));
  const caveats = quoteCaveats(intl, estimate);
  return `<!doctype html>
<html lang="${escapeHtml(intl.locale)}" dir="${localeDirection(intl.locale)}">
<head>
<meta charset="utf-8">
<title>${[t(messages.quoteHeading), escapeHtml(quote.reference), escapeHtml(quote.client)].filter(Boolean).join(" ")}</title>
<style>
  body { font: 13px/20px system-ui, sans-serif; color: #171717; margin: 40px; }
  header, .summary { display: flex; justify-content: space-between; gap: 24px; }
  header { font-size: 16px; line-height: 24px; }
  header strong, .summary strong { font-weight: 600; }
  .summary { align-items: flex-end; margin: 28px 0 20px; }
  .summary div:last-child { text-align: end; }
  h1 { font-size: 28px; line-height: 36px; font-weight: 600; margin: 0; }
  .notes {
    background: #fff6de; border-radius: 8px; padding: 8px 12px; margin: 0 0 20px;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .note { margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 8px 0 8px 12px; text-align: start; }
  th:first-child, td:first-child { padding-inline-start: 0; }
  th { color: #4b4e53; font-weight: 400; }
  td { border-top: 1px solid #e4e5e7; }
  tr { break-inside: avoid; }
  img { vertical-align: -3px; margin-inline-end: 6px; }
  .n { text-align: end; font-variant-numeric: tabular-nums; }
  .left-out { color: #a34700; }
  tfoot td { font-weight: 600; border-top: 2px solid #171717; }
</style>
</head>
<body>
<header>
  <strong>${escapeHtml(sender.name)}</strong>
  <span>${[t(messages.quoteHeading), escapeHtml(quote.reference)].filter(Boolean).join(" ")}</span>
</header>
<div class="summary">
  <div>
    ${quote.client ? `<div>${t(messages.forLabel)} ${escapeHtml(quote.client)}</div>` : ""}
    <h1>${total}</h1>
  </div>
  <div>
    ${day(quote.issued)}<br>
    <strong>${t(messages.validUntilLabel)} ${day(addDays(quote.issued, quote.validDays))}</strong>
  </div>
</div>
${
  caveats.length > 0
    ? `<div class="notes">${caveats.map((note) => `<p class="note">${escapeHtml(note)}</p>`).join("")}</div>`
    : ""
}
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
    <td colspan="4">${t(messages.total)}</td>
    <td class="n">${total}</td>
  </tr></tfoot>
</table>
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
