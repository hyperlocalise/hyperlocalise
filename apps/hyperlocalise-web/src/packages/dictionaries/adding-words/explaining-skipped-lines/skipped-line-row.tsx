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
import { useIntl, type IntlShape } from "react-intl";

import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import type { DictionarySkipReason, DictionarySkippedLine } from "../dictionary-import-summary";
import { dictionaryImportMessages as messages } from "../dictionary-import.messages";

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

function isInvalidReason(reason: DictionarySkipReason): boolean {
  return reason === "invalid_characters" || reason === "too_long" || reason === "limit_reached";
}

/** A line that was left out, with its number and the reason. */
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
