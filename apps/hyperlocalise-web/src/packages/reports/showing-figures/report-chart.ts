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
import type { IntlShape } from "react-intl";

import type { BarChartRow } from "@/components/ui/bar-chart";
import { addDays } from "@/packages/reports/measuring-work/report-period";
import type { WordCountInterval } from "@/packages/reports/measuring-work/report-units";

import { reportChartMessages as messages } from "./report-chart.messages";

type Days = { from: string; to: string };

/** Whether a period's two ends fall in different calendar years, so day labels need the year. */
export function spansYears(period: Days) {
  return period.from.slice(0, 4) !== period.to.slice(0, 4);
}

/** A day on a chart ("12 Jun"), or a month by its first day ("Jun"). */
export function chartDayLabel(
  intl: IntlShape,
  day: string,
  { monthly = false, withYear = false }: { monthly?: boolean; withYear?: boolean } = {},
) {
  // oxlint-disable-next-line hyperlocalise/one-date-look -- The year depends on the whole chart, not on today.
  return intl.formatDate(`${day}T00:00:00Z`, {
    ...(monthly ? {} : { day: "numeric" }),
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** The last day that a bar starting on `start` covers. */
export function barEnd(start: string, per: WordCountInterval) {
  if (per === "day") return start;
  if (per === "week") return addDays(start, 6);
  const [year, month] = start.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/**
 * How a report names a bar, by its first day: "12 Jun" below it and "Week of 12 Jun" in its details.
 * With the year when the chart spans more than one, so that no two read the same. A bar that isn't
 * complete says why: its time isn't over, or the chosen dates hold only some of its days.
 */
export function reportBar(
  intl: IntlShape,
  start: string,
  {
    per,
    period,
    today,
    withYear,
  }: { per: WordCountInterval; period: Days; today: string; withYear: boolean },
): Pick<BarChartRow, "label" | "title" | "partial"> {
  const end = barEnd(start, per);
  const label = chartDayLabel(intl, start, { monthly: per === "month", withYear });
  const title = per === "week" ? intl.formatMessage(messages.weekOf, { date: label }) : undefined;
  if (start < period.from || end > period.to) {
    // Up to today is all there is, so only a cut by the chosen dates names the days.
    if (start >= period.from && period.to >= today && start <= today)
      return { label, title, partial: intl.formatMessage(messages.soFar) };
    const days = intl.formatDateTimeRange(
      new Date(`${start < period.from ? period.from : start}T00:00:00Z`),
      new Date(`${end > period.to ? period.to : end}T00:00:00Z`),
      { day: "numeric", month: "short", timeZone: "UTC" },
    );
    return { label, title, partial: intl.formatMessage(messages.onlyDays, { days }) };
  }
  return start <= today && end >= today
    ? { label, title, partial: intl.formatMessage(messages.soFar) }
    : { label, title };
}
