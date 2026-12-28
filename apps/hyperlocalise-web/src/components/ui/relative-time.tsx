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
import { useIntl } from "react-intl";

import { useNow } from "@/hooks/use-now";
import {
  formatCompactRelativeTimestamp,
  formatExactTime,
  formatRelativeTimestamp,
  formatTimeOfDay,
  formatTimestamp,
  formatTimeZone,
} from "@/lib/time-zone/format-timestamp";
import { NoValue } from "./no-value";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { VisuallyHidden } from "./visually-hidden";

type TimeProps = {
  /** When it happened, or will happen. */
  value: string | Date | null | undefined;
  /** Shown when there is no time. */
  fallback?: ReactNode;
  /** Off where the time sits in something with a tooltip of its own. */
  showTooltip?: boolean;
};

export type RelativeTimeProps = TimeProps & {
  /** `compact` is "5m" or "3d", for narrow rows. It is for the past only. */
  format?: "long" | "compact";
  /** After other words, as in "Synced yesterday, 9:20 AM". Keeps the first letter small. */
  inSentence?: boolean;
  /** Fixes the moment to count from. Without it the text follows the clock. */
  now?: number;
};

function readTime(value: TimeProps["value"]) {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** What a time shows on hover: the weekday, the full date, the time and its time zone. */
export function TimeTooltipContent({ value, children }: { value: string; children?: ReactNode }) {
  const intl = useIntl();
  return (
    <TooltipContent>
      <span>
        <span className="block">{children ?? formatExactTime(value, intl)}</span>
        <span className="block">{formatTimeZone(value, intl)}</span>
      </span>
    </TooltipContent>
  );
}

function TimeText({
  iso,
  showTooltip,
  children,
}: {
  iso: string;
  showTooltip: boolean;
  children: ReactNode;
}) {
  const time = (
    <time
      data-slot="relative-time"
      dateTime={iso}
      className="whitespace-nowrap"
      // The server counts from its own clock and time zone.
      suppressHydrationWarning
    >
      {children}
    </time>
  );
  if (!showTooltip) return time;
  return (
    <Tooltip>
      <TooltipTrigger render={time} />
      <TimeTooltipContent value={iso} />
    </Tooltip>
  );
}

/**
 * When something happened, for lists, comments and cards: how long ago it was today, then its day.
 * The full date and time show on hover. A record that people look up later, such as a release or an
 * import, is an `ExactTime`. The day something is due is a `DueDate`.
 */
export function RelativeTime({
  value,
  format = "long",
  inSentence = false,
  fallback = <NoValue />,
  now: fixedNow,
  showTooltip = true,
}: RelativeTimeProps) {
  const intl = useIntl();
  const now = useNow(fixedNow);
  const iso = readTime(value);
  if (!iso) return fallback;

  const long = formatRelativeTimestamp(iso, intl, now, { inSentence });
  return (
    <TimeText iso={iso} showTooltip={showTooltip}>
      {format === "compact" ? (
        <>
          <span aria-hidden suppressHydrationWarning>
            {formatCompactRelativeTimestamp(iso, intl, now)}
          </span>
          {/* Screen readers can read "5m" as five meters. */}
          <VisuallyHidden>{long}</VisuallyHidden>
        </>
      ) : (
        long
      )}
    </TimeText>
  );
}

export type ExactTimeProps = TimeProps & {
  /** `time` leaves out the day, for a list under a heading with its day. */
  show?: "date-and-time" | "time";
  /** For the steps of a run, which follow each other closely. */
  seconds?: boolean;
};

/**
 * The full date and time, for a record that people look up later: a release, an import, a run. Its
 * weekday and time zone show on hover.
 */
export function ExactTime({
  value,
  show = "date-and-time",
  seconds = false,
  fallback = <NoValue />,
  showTooltip = true,
}: ExactTimeProps) {
  const intl = useIntl();
  const iso = readTime(value);
  if (!iso) return fallback;
  return (
    <TimeText iso={iso} showTooltip={showTooltip}>
      {show === "time"
        ? formatTimeOfDay(iso, intl, { seconds })
        : formatTimestamp(iso, intl, { seconds })}
    </TimeText>
  );
}
