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
import { formatDay } from "@/lib/time-zone/format-timestamp";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { Sparkline } from "@/components/ui/sparkline";
import { Stat } from "@/components/ui/stat";

import { domainMetricMessages as messages } from "./domain-metric.messages";
import { summarizeMetricHistory, type DomainMetricPoint } from "./metric-history";

const TREND = { up: "up", down: "down", same: "flat" } as const;
const TREND_MESSAGES = {
  up: messages.increase,
  down: messages.decrease,
  flat: messages.unchanged,
} as const;

function utcDay(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

/** A domain figure with its history: how it changed over the days shown, and their chart. */
export function DomainStat({
  label,
  value,
  source,
  history,
  goodWhen = "up",
  formatOptions,
}: {
  label: string;
  value: ReactNode;
  /** Who estimated or measured it: a `NumberSource`. */
  source?: ReactNode;
  history?: readonly DomainMetricPoint[];
  /** `down` for a figure such as the average position, where 1 is the best. */
  goodWhen?: "up" | "down";
  /** How one day's value is written in the chart. */
  formatOptions?: Parameters<ReturnType<typeof useIntl>["formatNumber"]>[1];
}) {
  const intl = useIntl();
  const summary = summarizeMetricHistory(history);
  if (!history || !summary) {
    return (
      <Stat
        label={label}
        value={value}
        change={intl.formatMessage(messages.noHistory)}
        detail={source}
      />
    );
  }

  const trend = TREND[summary.direction];
  const day = { month: "short", day: "numeric", timeZone: "UTC" } as const;
  const dates = history.map((point) => formatDay(point.date, intl));
  const period = intl.formatDateTimeRange(
    utcDay(history[0]!.date),
    utcDay(history[history.length - 1]!.date),
    day,
  );
  return (
    <Stat
      label={label}
      value={value}
      trend={trend}
      goodWhen={goodWhen}
      change={intl.formatMessage(TREND_MESSAGES[trend], {
        change:
          summary.percentage === null
            ? intl.formatNumber(Math.abs(summary.change), formatOptions)
            : intl.formatNumber(Math.abs(summary.percentage), {
                style: "percent",
                maximumFractionDigits: 1,
              }),
      })}
      detail={
        <>
          {source}
          {source ? <br /> : null}
          {intl.formatMessage(messages.comparison, { period })}
        </>
      }
      chart={
        <Sparkline
          size="large"
          baseline="fit"
          values={history.map((point) => point.value)}
          ends={[dates[0]!, dates.at(-1)!]}
          label={intl.formatMessage(messages.chartLabel, { metric: label, period })}
          pointLabels={history.map((point, index) =>
            intl.formatMessage(messages.chartPoint, {
              date: dates[index],
              value: intl.formatNumber(point.value, formatOptions),
            }),
          )}
        />
      }
    />
  );
}
