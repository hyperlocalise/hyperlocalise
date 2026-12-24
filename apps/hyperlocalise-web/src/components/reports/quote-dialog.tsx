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
"use client";

import { useState } from "react";
import {
  BuildingsIcon,
  CalendarBlankIcon,
  DownloadSimpleIcon,
  HashIcon,
  PrinterIcon,
} from "@phosphor-icons/react";
import { useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import type { CostEstimate, ReportQuery } from "@/lib/go-svc/go-svc-reports-api";
import { addDays } from "@/lib/reporting/report-period";
import type { ReportUnit } from "@/lib/reporting/report-units";

import { quoteDialogMessages as messages } from "./quote-dialog.messages";
import { formatCount, formatUsd, ratePerBasis, stepLabel, unitLabel } from "./report-format";
import { saveReportDownload } from "./report-section";
import { useReportCsv } from "./reports-queries";

const DEFAULT_VALID_DAYS = 30;

/** An estimate with what its quantities count, as go-svc answers with it. */
type QuotedEstimate = CostEstimate & { unit: ReportUnit };

export type QuoteDetails = {
  client: string;
  reference: string;
  validDays: number;
  issued: string;
};

/**
 * Turns the estimate on screen into a quote: an Excel workbook from go-svc, or a page the
 * browser prints or saves as PDF. The client, reference and validity are the person's own; the
 * figures are the estimate's.
 */
export function QuoteDialog({
  organizationSlug,
  query,
  estimate,
  today,
  onClose,
}: {
  organizationSlug: string;
  /** The estimate's own query, as its CSV download sends it. */
  query: ReportQuery;
  estimate: QuotedEstimate | undefined;
  today: string;
  onClose: () => void;
}) {
  const intl = useIntl();
  const downloads = useReportCsv(organizationSlug);
  const [client, setClient] = useState("");
  const [reference, setReference] = useState("");
  const [validDays, setValidDays] = useState(String(DEFAULT_VALID_DAYS));
  const [daysError, setDaysError] = useState<string>();
  const failure = useFailureNotice();
  const [pending, setPending] = useState(false);
  const days = Number(validDays);
  const daysValid = Number.isInteger(days) && days >= 1 && days <= 365;

  function details(): QuoteDetails | null {
    failure.clear();
    setDaysError(daysValid ? undefined : intl.formatMessage(messages.validDaysInvalid));
    if (!daysValid) return null;
    return { client: client.trim(), reference: reference.trim(), validDays: days, issued: today };
  }

  async function downloadExcel() {
    const quote = details();
    if (!quote) return;
    setPending(true);
    try {
      const file = await downloads.quote({
        ...query,
        ...(quote.client ? { client: quote.client } : {}),
        ...(quote.reference ? { reference: quote.reference } : {}),
        validDays: String(quote.validDays),
      });
      saveReportDownload(file);
    } catch (cause) {
      failure.show(intl.formatMessage(messages.downloadFailed), cause);
    } finally {
      setPending(false);
    }
  }

  function print() {
    const quote = details();
    if (!quote || !estimate) return;
    const page = window.open("", "_blank");
    if (!page) return failure.show(intl.formatMessage(messages.printBlocked));
    page.document.open();
    page.document.write(quoteDocument(intl, estimate, quote));
    page.document.close();
    page.focus();
    page.print();
  }

  const clientLabel = intl.formatMessage(messages.client);
  const referenceLabel = intl.formatMessage(messages.reference);
  const validDaysLabel = intl.formatMessage(messages.validDays);

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open || pending ? null : onClose())}
      title={intl.formatMessage(messages.title)}
      description={intl.formatMessage(messages.description)}
      submitLabel={intl.formatMessage(messages.downloadExcel)}
      submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
      pending={pending}
      failure={failure.notice}
      otherAction={
        <Button variant="outline" disabled={pending || !estimate} onClick={print}>
          <PrinterIcon data-icon="inline-start" />
          {intl.formatMessage(messages.printPdf)}
        </Button>
      }
      onSubmit={() => void downloadExcel()}
    >
      <Box>
        <OptionRow label={clientLabel}>
          <OptionInput
            autoFocus
            width="full"
            label={clientLabel}
            icon={<BuildingsIcon />}
            maxLength={200}
            value={client}
            disabled={pending}
            onValueChange={setClient}
          />
        </OptionRow>
        <OptionRow label={referenceLabel}>
          <OptionInput
            width="full"
            label={referenceLabel}
            icon={<HashIcon />}
            maxLength={100}
            value={reference}
            disabled={pending}
            onValueChange={setReference}
          />
        </OptionRow>
        <OptionRow
          label={validDaysLabel}
          error={daysError}
          help={
            daysValid
              ? intl.formatMessage(messages.validUntil, {
                  date: intl.formatDate(`${addDays(today, days)}T00:00:00Z`, {
                    dateStyle: "long",
                    timeZone: "UTC",
                  }),
                })
              : null
          }
        >
          <OptionInput
            label={validDaysLabel}
            icon={<CalendarBlankIcon />}
            inputMode="numeric"
            value={validDays}
            invalid={Boolean(daysError)}
            disabled={pending}
            onValueChange={setValidDays}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}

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
export function quoteDocument(intl: IntlShape, estimate: QuotedEstimate, quote: QuoteDetails) {
  const t = (
    descriptor: Parameters<IntlShape["formatMessage"]>[0],
    values?: Record<string, string>,
  ) => escapeHtml(intl.formatMessage(descriptor, values));
  const day = (value: string) =>
    escapeHtml(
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
    const amount = row.pricing === "none" ? "" : escapeHtml(formatUsd(intl, row.costUsd));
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
${quoteNotes(intl, estimate)
  .map((note) => `<p class="note">${note}</p>`)
  .join("")}
</body>
</html>`;
}

/** What the printed quote leaves out or estimates, matching the Excel notes. */
export function quoteNotes(intl: IntlShape, estimate: CostEstimate): string[] {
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
  if (estimate.rows.some((row) => row.unestimated)) {
    notes.push(intl.formatMessage(messages.unestimatedNote));
  }
  if (estimate.rows.some((row) => row.ratePricing === "post_edit")) {
    notes.push(intl.formatMessage(messages.postEditNote));
  }
  if (estimate.totals.incomplete && notes.length === 0) {
    notes.push(intl.formatMessage(messages.notExact));
  }
  return notes.map(escapeHtml);
}
