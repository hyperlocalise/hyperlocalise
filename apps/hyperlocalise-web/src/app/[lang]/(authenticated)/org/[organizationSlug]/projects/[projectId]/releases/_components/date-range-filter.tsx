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
import { CalendarBlankIcon } from "@phosphor-icons/react";
import {
  createPopoverController,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/primitives/cn";

import { MENU_CONTENT_CLASS_NAME } from "../../_components/project-overview-languages";
import { releaseHistoryMessages as messages } from "./release-history.messages";
import { EMPTY_DATE_RANGE, type DateRange } from "./releases-overview-model";

/** The chosen range in words, or null when both sides are open. */
export function formatDateRange(intl: IntlShape, range: DateRange): string | null {
  // A calendar day has no time zone: format it in the one it is parsed in.
  const label = (day: string) =>
    intl.formatDate(`${day}T00:00:00Z`, { dateStyle: "medium", timeZone: "UTC" });
  if (range.from && range.to) {
    return intl.formatMessage(messages.dateBetween, {
      from: label(range.from),
      to: label(range.to),
    });
  }
  if (range.from) {
    return intl.formatMessage(messages.dateSince, { from: label(range.from) });
  }
  return range.to ? intl.formatMessage(messages.dateUntil, { to: label(range.to) }) : null;
}

export function DateRangeFilter({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const intl = useIntl();
  const [controller] = useState(() => createPopoverController());
  const label = formatDateRange(intl, value);
  return (
    <Popover controller={controller} presentation="auto">
      <PopoverTrigger className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-open:bg-muted">
        <CalendarBlankIcon aria-hidden className="size-3.5" />
        {label ?? <FormattedMessage {...messages.dateRange} />}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        aria-label={intl.formatMessage(messages.dateRange)}
        className={cn(MENU_CONTENT_CLASS_NAME, "grid w-60 gap-3 p-3")}
      >
        <label className="grid gap-1 text-xs text-muted-foreground">
          <FormattedMessage {...messages.dateFrom} />
          <Input
            type="date"
            value={value.from}
            max={value.to || undefined}
            onChange={(event) => onChange({ ...value, from: event.target.value })}
          />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          <FormattedMessage {...messages.dateTo} />
          <Input
            type="date"
            value={value.to}
            min={value.from || undefined}
            onChange={(event) => onChange({ ...value, to: event.target.value })}
          />
        </label>
        {label ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="justify-self-start"
            onClick={() => onChange(EMPTY_DATE_RANGE)}
          >
            <FormattedMessage {...messages.dateClear} />
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
