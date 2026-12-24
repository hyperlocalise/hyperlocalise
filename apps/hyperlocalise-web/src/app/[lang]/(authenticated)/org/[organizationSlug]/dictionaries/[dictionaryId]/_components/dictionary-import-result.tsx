"use client";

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
import { useState } from "react";
import { CaretDownIcon, CheckCircleIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { List } from "@/components/ui/list";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import type {
  DictionaryImportSummary,
  DictionarySkipReason,
  DictionarySkippedLine,
} from "../store/dictionary-detail-store";
import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import { csvCell } from "./dictionary-word-input";

const SHOWN_SKIPPED_LINES = 4;

export function skipReasonLabel(
  reason: DictionarySkipReason,
  locale: string,
  intl: IntlShape,
): string {
  switch (reason) {
    case "already_in_dictionary":
      return intl.formatMessage(messages.reasonAlready, { locale });
    case "duplicate_in_file":
      return intl.formatMessage(messages.reasonDuplicate);
    case "invalid_characters":
      return intl.formatMessage(messages.reasonInvalid);
    case "too_long":
      return intl.formatMessage(messages.reasonTooLong);
    case "limit_reached":
      return intl.formatMessage(messages.reasonLimit);
  }
}

export function isInvalidReason(reason: DictionarySkipReason): boolean {
  return reason === "invalid_characters" || reason === "too_long" || reason === "limit_reached";
}

export function SkippedLineRow({ entry }: { entry: DictionarySkippedLine }) {
  const intl = useIntl();
  return (
    <li className="grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1.2fr)] items-baseline gap-3 px-4 py-2 text-xs">
      <Text tagName="span" font="mono" tone="subtle" size="inherit">
        {intl.formatMessage(messages.lineNumber, { line: entry.line })}
      </Text>
      <Tooltip whenTruncated>
        <TooltipTrigger render={<Text tagName="span" lineClamp={1} font="mono" size="inherit" />}>
          {entry.word}
        </TooltipTrigger>
        <TooltipContent>{entry.word}</TooltipContent>
      </Tooltip>
      <span
        className={cn(isInvalidReason(entry.reason) ? "text-destructive" : "text-muted-foreground")}
      >
        {skipReasonLabel(entry.reason, entry.locale, intl)}
      </span>
    </li>
  );
}

function downloadSkipped(summary: DictionaryImportSummary, fileName: string, intl: IntlShape) {
  const rows = summary.skippedLines.map((entry) =>
    [entry.line, entry.locale, entry.word, skipReasonLabel(entry.reason, entry.locale, intl)]
      .map(csvCell)
      .join(","),
  );
  const body = `${intl.formatMessage(messages.skippedCsvHeader)}\n${rows.join("\n")}\n`;
  const href = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = href;
  link.download = `${fileName.replace(/\.[^.]+$/, "")}-skipped.csv`;
  link.click();
  URL.revokeObjectURL(href);
}

/** The panel that reports an import: how many words went in and which lines were skipped. */
export function DictionaryImportResult({
  summary,
  fileName,
  onDismiss,
}: {
  summary: DictionaryImportSummary;
  fileName: string;
  onDismiss: () => void;
}) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(true);
  const shown = summary.skippedLines.slice(0, SHOWN_SKIPPED_LINES);
  const hidden = summary.skipped - shown.length;

  return (
    <section
      role="status"
      className="fixed end-6 bottom-20 z-notice w-[26rem] max-w-[calc(100vw-3rem)] overflow-hidden rounded-xl border border-border bg-popover shadow-floating"
    >
      <Box display="flex" spacing="1.5u" padding="2u">
        <CheckCircleIcon
          aria-hidden
          weight="fill"
          className="mt-0.5 size-5 shrink-0 text-success"
        />
        <Box display="grid" minWidth="0" flexSize="grow" spacing="0.5u">
          <Text size="small" weight="semibold">
            {intl.formatMessage(messages.resultTitle, { count: summary.imported })}
            {summary.skipped > 0
              ? ` · ${intl.formatMessage(messages.resultSkipped, { count: summary.skipped })}`
              : null}
          </Text>
          <Text size="xsmall" tone="subtle">
            {[
              intl.formatMessage(messages.resultDescription, {
                fileName,
                locales: intl.formatList(summary.locales, { type: "conjunction" }),
              }),
              summary.duplicates > 0
                ? intl.formatMessage(messages.resultDuplicates, { count: summary.duplicates })
                : null,
              summary.invalid > 0
                ? intl.formatMessage(messages.resultInvalid, { count: summary.invalid })
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {summary.skipped > 0 ? (
            <Box display="flex" flexWrap="wrap" alignY="center" spacing="2u" paddingTop="0.5u">
              <Button
                type="button"
                variant="link"
                size="sm"

                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                <FormattedMessage {...(expanded ? messages.hideSkipped : messages.showSkipped)} />
                <CaretDownIcon
                  data-icon="inline-end"
                  className={cn("transition-transform", expanded && "rotate-180")}
                />
              </Button>
              <Button
                type="button"
                variant="link"
                size="sm"

                onClick={() => downloadSkipped(summary, fileName, intl)}
              >
                <FormattedMessage {...messages.downloadSkipped} />
              </Button>
            </Box>
          ) : null}
        </Box>
        <Button
          type="button"
          variant="quiet"
          size="icon-xs"
          aria-label={intl.formatMessage(messages.dismiss)}
          onClick={onDismiss}
        >
          <XIcon className="size-3.5" />
        </Button>
      </Box>
      {summary.skipped > 0 && expanded ? (
        <Box border="top" paddingBottom="1u">
          <List spacing="0">
            {shown.map((entry) => (
              <SkippedLineRow key={`${entry.locale}:${entry.line}`} entry={entry} />
            ))}
          </List>
          {hidden > 0 ? (
            <Box tagName="p" paddingX="2u" paddingTop="0.5u" textSize="xsmall" textTone="subtle">
              <FormattedMessage {...messages.moreInDownload} values={{ count: hidden }} />
            </Box>
          ) : null}
        </Box>
      ) : null}
    </section>
  );
}
