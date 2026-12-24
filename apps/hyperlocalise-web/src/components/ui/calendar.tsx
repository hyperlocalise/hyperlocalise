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
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import * as SDK from "@ui-sdk/react/calendar";
import type { ComponentProps } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import { Button } from "./button";
import { calendarMessages as messages } from "./calendar.messages";

const DAY_CLASS_NAME = cn(
  "relative size-8 cursor-default rounded-md p-0 text-center align-middle tabular-nums outline-none select-none hover:bg-accent-muted focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:size-10",
  "data-today:font-semibold",
  "data-outside:text-muted-foreground",
  "data-disabled:pointer-events-none data-disabled:text-muted-foreground data-disabled:opacity-40",
  // Written out, because shadcn's `data-selected:` only matches the value "true".
  "not-data-range-middle:not-data-outside:data-[selected]:bg-primary-solid not-data-range-middle:not-data-outside:data-[selected]:text-primary-foreground not-data-range-middle:not-data-outside:data-[selected]:hover:bg-primary-solid-hover",
  // In a range the ends stand out, and the days between are a band.
  "not-data-range-end:data-range-start:rounded-e-none not-data-range-start:data-range-end:rounded-s-none",
  "data-range-middle:rounded-none not-data-outside:data-range-middle:bg-accent not-data-outside:data-range-middle:text-accent-foreground not-data-outside:data-range-middle:hover:bg-accent",
);

/**
 * The header and the months of a calendar, for a `Calendar` or a date picker's popup. Both hand
 * their state down, so this needs only the number of months.
 */
export function CalendarMonths({ months = 1 }: { months?: 1 | 2 }) {
  const intl = useIntl();
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <SDK.CalendarPrevious
          aria-label={intl.formatMessage(messages.previousMonth)}
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="aria-disabled:pointer-events-none aria-disabled:opacity-40"
            />
          }
        >
          <CaretLeftIcon aria-hidden className="rtl:rotate-180" />
        </SDK.CalendarPrevious>
        <SDK.CalendarHeading className="font-medium" />
        <SDK.CalendarNext
          aria-label={intl.formatMessage(messages.nextMonth)}
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="aria-disabled:pointer-events-none aria-disabled:opacity-40"
            />
          }
        >
          <CaretRightIcon aria-hidden className="rtl:rotate-180" />
        </SDK.CalendarNext>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row">
        {Array.from({ length: months }, (_, offset) => (
          <SDK.CalendarGrid
            key={offset}
            offset={offset}
            className="h-fit border-separate border-spacing-x-0 border-spacing-y-0.5"
          >
            <SDK.CalendarWeekdays>
              {(index) => (
                <SDK.CalendarWeekday
                  index={index}
                  className="w-8 px-0 py-1 text-center text-xs font-normal text-muted-foreground pointer-coarse:w-10"
                />
              )}
            </SDK.CalendarWeekdays>
            <SDK.CalendarWeeks>
              {(cell) => <SDK.CalendarDay value={cell.date} className={DAY_CLASS_NAME} />}
            </SDK.CalendarWeeks>
          </SDK.CalendarGrid>
        ))}
      </div>
    </div>
  );
}

type CalendarProps = Pick<
  ComponentProps<typeof SDK.Calendar>,
  "min" | "max" | "weekStartsOn" | "defaultMonth" | "onAnchorChange" | "today" | "aria-label"
> & {
  months?: 1 | 2;
} & (
    | {
        mode?: "single";
        /** An ISO day such as "2026-10-16", without a time or a time zone. */
        value: string | null;
        onValueChange: (value: string) => void;
      }
    | {
        mode: "range";
        value: readonly [from: string, to: string] | null;
        /** Once both ends are picked, the earlier first. */
        onValueChange: (value: [from: string, to: string]) => void;
      }
  );

/**
 * A calendar on the page for picking a day or a range, in the viewer's language. For a field with
 * a calendar in a popup, use `DateInput`.
 */
export function Calendar({ months = 1, value, onValueChange, ...props }: CalendarProps) {
  const intl = useIntl();
  return (
    <SDK.Calendar
      locale={intl.locale}
      timeZone={displayTimeZone(intl)}
      months={months}
      // Two months side by side would show the days where they meet twice.
      showOutsideDays={months === 1}
      value={value as SDK.CalendarValue}
      onValueChange={(next) => {
        if (next) (onValueChange as (value: SDK.CalendarValue) => void)(next);
      }}
      className="w-fit"
      {...props}
    >
      <CalendarMonths months={months} />
    </SDK.Calendar>
  );
}
