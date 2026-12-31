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
  WarningIcon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { List, ListItem } from "@/components/ui/list";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import type { ReportFile } from "@/packages/reports/showing-figures/report-read";
import type { CostEstimateReport } from "./cost-estimate";
import { quoteCaveats, type QuoteDetails, quoteDocument, type QuoteSender } from "./quote-document";
import { addDays } from "@/packages/reports/measuring-work/report-period";

import { quoteDialogMessages as messages } from "./quote-dialog.messages";
import { saveReportFile } from "@/packages/reports/showing-figures/save-report-file";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

const DEFAULT_VALID_DAYS = 30;
/** A slow picture must not keep someone from printing. */
const PICTURES_TIMEOUT_MS = 1_500;

/** Waits for the flags: a browser prints a page as it is at that moment. */
async function picturesLoaded(document: Document) {
  await Promise.race([
    Promise.allSettled(Array.from(document.images, (image) => image.decode())),
    new Promise((resolve) => setTimeout(resolve, PICTURES_TIMEOUT_MS)),
  ]);
}

/**
 * Turns the estimate on screen into a quote: an Excel workbook the app fetches, or a page the
 * browser prints or saves as PDF. The client, reference and validity are the person's own; the
 * figures are the estimate's.
 */
export function QuoteDialog({
  sender,
  estimate,
  today,
  onDownload,
  onClose,
}: {
  sender: QuoteSender;
  estimate: CostEstimateReport | undefined;
  today: string;
  /** Fetches the workbook. */
  onDownload: (quote: QuoteDetails) => Promise<ReportFile>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [client, setClient] = useState("");
  const [reference, setReference] = useState("");
  const [validDays, setValidDays] = useState(String(DEFAULT_VALID_DAYS));
  const [daysError, setDaysError] = useState<string>();
  const failure = useFailureNotice();
  const download = useAction({
    run: onDownload,
    onDone: saveReportFile,
    onFail: (_quote, cause) => failure.show(intl.formatMessage(messages.downloadFailed), cause),
  });
  const pending = download.isPending;
  const days = Number(validDays);
  const daysValid = Number.isInteger(days) && days >= 1 && days <= 365;

  function details(): QuoteDetails | null {
    failure.clear();
    setDaysError(daysValid ? undefined : intl.formatMessage(messages.validDaysInvalid));
    if (!daysValid) return null;
    return { client: client.trim(), reference: reference.trim(), validDays: days, issued: today };
  }

  function downloadExcel() {
    const quote = details();
    if (quote) download.start(quote);
  }

  async function print() {
    const quote = details();
    if (!quote || !estimate) return;
    const page = window.open("", "_blank");
    if (!page) return failure.show(intl.formatMessage(messages.printBlocked));
    page.document.open();
    page.document.write(quoteDocument(intl, estimate, quote, sender));
    page.document.close();
    await picturesLoaded(page.document);
    page.focus();
    page.print();
  }

  const caveats = estimate ? quoteCaveats(intl, estimate) : [];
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
        <Button variant="outline" disabled={pending || !estimate} onClick={() => void print()}>
          <PrinterIcon data-icon="inline-start" />
          {intl.formatMessage(messages.printPdf)}
        </Button>
      }
      onSubmit={() => downloadExcel()}
    >
      {caveats.length > 0 ? (
        <Alert intent="warning" size="compact" announce="static">
          <WarningIcon aria-hidden />
          <AlertTitle>{intl.formatMessage(messages.notExactTitle)}</AlertTitle>
          <AlertDescription>
            <List spacing="0.5u">
              {caveats.map((caveat) => (
                <ListItem key={caveat}>{caveat}</ListItem>
              ))}
            </List>
          </AlertDescription>
        </Alert>
      ) : null}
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
                  date: formatFullDay(addDays(today, days), intl),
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
