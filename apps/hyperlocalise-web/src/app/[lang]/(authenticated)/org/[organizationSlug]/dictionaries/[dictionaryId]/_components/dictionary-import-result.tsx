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

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import {
  csvCell,
  type DictionaryImportSummary,
  type DictionarySkipReason,
  type DictionarySkippedLine,
} from "./dictionary-word-input";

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
      <span className="font-mono text-muted-foreground">
        {intl.formatMessage(messages.lineNumber, { line: entry.line })}
      </span>
      <span className="truncate font-mono" title={entry.word}>
        {entry.word}
      </span>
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
      className="fixed end-6 bottom-20 z-40 w-[26rem] max-w-[calc(100vw-3rem)] overflow-hidden rounded-xl border border-border bg-popover shadow-lg"
    >
      <div className="flex gap-3 p-4">
        <CheckCircleIcon
          aria-hidden
          weight="fill"
          className="mt-0.5 size-5 shrink-0 text-success"
        />
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="text-sm font-semibold">
            {intl.formatMessage(messages.resultTitle, { count: summary.imported })}
            {summary.skipped > 0
              ? ` · ${intl.formatMessage(messages.resultSkipped, { count: summary.skipped })}`
              : null}
          </p>
          <p className="text-xs text-muted-foreground">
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
          </p>
          {summary.skipped > 0 ? (
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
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
                className="h-auto p-0"
                onClick={() => downloadSkipped(summary, fileName, intl)}
              >
                <FormattedMessage {...messages.downloadSkipped} />
              </Button>
            </div>
          ) : null}
        </div>
        <Button
          type="button"
          variant="quiet"
          size="icon-xs"
          aria-label={intl.formatMessage(messages.dismiss)}
          onClick={onDismiss}
        >
          <XIcon className="size-3.5" />
        </Button>
      </div>
      {summary.skipped > 0 && expanded ? (
        <div className="border-t border-border pb-2">
          <ul>
            {shown.map((entry) => (
              <SkippedLineRow key={`${entry.locale}:${entry.line}`} entry={entry} />
            ))}
          </ul>
          {hidden > 0 ? (
            <p className="px-4 pt-1 text-xs text-muted-foreground">
              <FormattedMessage {...messages.moreInDownload} values={{ count: hidden }} />
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
