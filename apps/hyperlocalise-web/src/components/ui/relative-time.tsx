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
  formatRelativeTimestamp,
  formatTimestamp,
} from "@/lib/time-zone/format-timestamp";
import { NoValue } from "./no-value";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

export type RelativeTimeProps = {
  /** When it happened, or will happen. */
  value: string | Date | null | undefined;
  /** `compact` is "5m" or "3d", for narrow columns. It is for the past only. */
  format?: "long" | "compact";
  /** After a month: the date, or "2 months ago". */
  distant?: "date" | "relative";
  /** Shown when there is no time. */
  fallback?: ReactNode;
  /** Fixes the moment to count from. Without it the text follows the clock. */
  now?: number;
  /** Off where the time sits in something with a tooltip of its own. */
  showTooltip?: boolean;
};

/**
 * How long ago or ahead something is, with the full date and time on hover. The day something is due
 * is a `DueDate`.
 */
export function RelativeTime({
  value,
  format = "long",
  distant = "date",
  fallback = <NoValue />,
  now: fixedNow,
  showTooltip = true,
}: RelativeTimeProps) {
  const intl = useIntl();
  const now = useNow(fixedNow);

  if (value === null || value === undefined || value === "") return fallback;
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return fallback;

  const iso = date.toISOString();
  const time = (
    <time
      data-slot="relative-time"
      dateTime={iso}
      className="whitespace-nowrap"
      // The server counts from its own clock and time zone.
      suppressHydrationWarning
    >
      {format === "compact"
        ? formatCompactRelativeTimestamp(iso, intl, now)
        : formatRelativeTimestamp(iso, intl, now, { distant })}
    </time>
  );
  if (!showTooltip) return time;
  return (
    <Tooltip>
      <TooltipTrigger render={time} />
      <TooltipContent>{formatTimestamp(iso, intl)}</TooltipContent>
    </Tooltip>
  );
}
