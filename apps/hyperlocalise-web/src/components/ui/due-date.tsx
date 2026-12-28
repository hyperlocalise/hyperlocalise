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
import type { ReactNode } from "react";
import { CalendarBlankIcon, WarningIcon } from "@phosphor-icons/react";
import { useIntl, type IntlShape } from "react-intl";

import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/primitives/cn";
import {
  calendarDay,
  calendarDaysBetween,
  displayTimeZone,
  endOfCalendarDay,
} from "@/lib/time-zone/calendar-day";
import { getDueUrgency, type DueUrgency } from "@/lib/time-zone/due-urgency";
import { formatRelativeTimestamp, formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { Alert, AlertDescription } from "./alert";
import { dueDateMessages as messages } from "./due-date.messages";
import { NoValue } from "./no-value";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

const MINUTE_MS = 60_000;

const ICON_CLASS_NAMES: Record<DueUrgency, string> = {
  overdue: "text-destructive",
  soon: "text-warning",
  upcoming: "text-subtle-foreground",
};

type DueDateValue = {
  /** When the work is due. */
  value: string | null | undefined;
  /** The work is finished or cancelled, so its date no longer warns. */
  closed?: boolean;
  /** Fixes the moment to count from. Without it the date follows the clock. */
  now?: number;
};

export type DueDateProps = DueDateValue & {
  /** Shown when there is no due date. */
  fallback?: ReactNode;
  /** Off where another icon stands before the date, such as `DueDateIcon` in a `PropertyPill`. */
  showIcon?: boolean;
  /** Off inside a button or a link that has a tooltip or a name of its own. */
  showTooltip?: boolean;
};

function urgencyOf(value: string | null | undefined, closed: boolean, now: number) {
  const urgency = getDueUrgency(value, now);
  return closed && urgency ? "upcoming" : urgency;
}

/** Work due "by the end of the day" has no time of its own to show. */
function isEndOfDay(value: string, timeZone: string) {
  const end = endOfCalendarDay(calendarDay(value, timeZone), timeZone);
  return Date.parse(end) - Date.parse(value) < MINUTE_MS;
}

function formatDueDate(
  value: string,
  urgency: DueUrgency,
  closed: boolean,
  now: number,
  intl: IntlShape,
) {
  const timeZone = displayTimeZone(intl);
  const isThisYear =
    calendarDay(value, timeZone).slice(0, 4) === calendarDay(new Date(now), timeZone).slice(0, 4);
  const date = isThisYear
    ? intl.formatDate(value, { month: "short", day: "numeric" })
    : intl.formatDate(value, { dateStyle: "medium" });
  if (urgency === "overdue") return intl.formatMessage(messages.overdue, { date });
  const days = calendarDaysBetween(new Date(now), value, timeZone);
  if (closed || days < 0 || days > 1) return date;
  if (days === 1) return intl.formatMessage(messages.tomorrow);
  if (isEndOfDay(value, timeZone)) return intl.formatMessage(messages.today);
  return intl.formatMessage(messages.todayAt, {
    time: intl.formatTime(value, { hour: "numeric", minute: "2-digit" }),
  });
}

/** The calendar of a `DueDate` alone, for a control with its own place for an icon. */
export function DueDateIcon({ value, closed = false, now: fixedNow }: DueDateValue) {
  const urgency = urgencyOf(value, closed, useNow(fixedNow)) ?? "upcoming";
  return (
    <CalendarBlankIcon
      aria-hidden
      data-slot="due-date-icon"
      data-urgency={urgency}
      weight={urgency === "upcoming" ? "regular" : "fill"}
      className={cn("size-icon shrink-0", ICON_CLASS_NAMES[urgency])}
    />
  );
}

/**
 * The day something is due, after a calendar: amber within 24 hours, red with "Overdue" once it has
 * passed. The full date and time show on hover. It takes the size of the text around it.
 */
export function DueDate({
  value,
  closed = false,
  now: fixedNow,
  fallback,
  showIcon = true,
  showTooltip = true,
}: DueDateProps) {
  const intl = useIntl();
  const now = useNow(fixedNow);
  const urgency = urgencyOf(value, closed, now);
  if (!value || !urgency) {
    return fallback === undefined ? (
      <NoValue label={intl.formatMessage(messages.none)} />
    ) : (
      fallback
    );
  }

  const iso = new Date(value).toISOString();
  const date = (
    <span
      data-slot="due-date"
      data-urgency={urgency}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap tabular-nums",
        urgency !== "upcoming" && "font-medium text-foreground",
      )}
    >
      {showIcon ? (
        // "Overdue" says it by itself.
        <span
          className="inline-flex shrink-0"
          {...(urgency === "overdue"
            ? { "aria-hidden": true }
            : { role: "img", "aria-label": intl.formatMessage(messages.due) })}
        >
          <DueDateIcon value={value} closed={closed} now={now} />
        </span>
      ) : null}
      <time
        dateTime={iso}
        // Lines the date up with the text around it, not with the bottom of the calendar.
        className="self-baseline"
        // The server counts from its own clock and time zone.
        suppressHydrationWarning
      >
        {formatDueDate(value, urgency, closed, now, intl)}
      </time>
    </span>
  );
  if (!showTooltip) return date;
  return (
    <Tooltip>
      <TooltipTrigger data-slot="due-date" render={date} />
      <TooltipContent>
        {intl.formatMessage(messages.exact, {
          date: formatTimestamp(iso, intl),
          distance: formatRelativeTimestamp(iso, intl, now, { distant: "relative" }),
        })}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * What to say in a form when the picked day (`YYYY-MM-DD`) is before today, or undefined. It only
 * warns: people also record work that is already late. Work that is saved shows `DueDate` instead.
 */
export function usePassedDueDay(day: string, fixedNow?: number): string | undefined {
  const intl = useIntl();
  const today = calendarDay(new Date(useNow(fixedNow)), displayTimeZone(intl));
  if (!day || day >= today) return undefined;
  // Always with the year, as a wrong year is easy to miss.
  const date = intl.formatDate(`${day}T00:00:00Z`, { dateStyle: "medium", timeZone: "UTC" });
  return intl.formatMessage(messages.passed, { date });
}

/** `usePassedDueDay` under a calendar in a popover, for a form that is not a `FormDialog`. */
export function PassedDueDayAlert({ day }: { day: string }) {
  const passed = usePassedDueDay(day);
  if (!passed) return null;
  return (
    // As wide as the calendar, instead of making the popover as wide as the sentence.
    <div className="w-0 min-w-full">
      <Alert intent="warning" size="compact" announce="polite">
        <WarningIcon weight="fill" />
        <AlertDescription>{passed}</AlertDescription>
      </Alert>
    </div>
  );
}
