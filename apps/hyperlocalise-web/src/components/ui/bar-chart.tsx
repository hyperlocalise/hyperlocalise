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

import { cn } from "@/lib/primitives/cn";
import { formatPercentDone } from "@/lib/primitives/percent-done";

import { CHART_FILLS, type ChartColor } from "./chart-color";
import { ChartPlot, ChartReadout, ChartSwatch, useShortNumber } from "./chart-plot";
import { chartScale, wholeShares } from "./chart-scale";
import { chartMessages as messages } from "./chart.messages";

export type BarChartSeries = {
  key: string;
  /** Its name. */
  label: string;
  /** Stands in for the name on screen, such as a `Language` with its flag. */
  display?: ReactNode;
  color: ChartColor;
};

export type BarChartRow = {
  /** Under the bar, short: "Dec 4". */
  label: string;
  /** In the bar's details, when it needs more words: "Week of Dec 4". */
  title?: string;
  /** One for each series, in the same order. */
  values: readonly number[];
  /** Why this bar isn't complete, such as "So far". The bar is then striped. */
  partial?: string;
};

export type BarChartProps = {
  /** What the chart shows and its main numbers, for screen readers. */
  label: string;
  /** From the bottom of the bar up. With more than one, a legend shows their totals and shares. */
  series: readonly BarChartSeries[];
  /** One for each bar, oldest first. */
  rows: readonly BarChartRow[];
  /** Writes a number in full, for a bar's details. A plain number when left out. */
  formatValue?: (value: number) => string;
  /** Writes a number on the scale and in the legend. Short from 10,000 up when left out. */
  formatShort?: (value: number) => string;
  /** Shows the legend for a single series too, when nothing else names it, such as one of a group. */
  legend?: boolean;
  /** The scale may have lines between whole numbers, such as for money. */
  fractions?: boolean;
};

/**
 * Bars for each day, week or month, in one color or split into series. Bars always start at 0. For
 * one figure's course beside its number use `Sparkline`, for a list with a bar each `RankedBars`.
 */
export function BarChart({
  label,
  series,
  rows,
  formatValue,
  formatShort,
  legend = false,
  fractions = false,
}: BarChartProps) {
  const intl = useIntl();
  const short = useShortNumber();
  const full = formatValue ?? ((value: number) => intl.formatNumber(value));
  const sums = rows.map((row) => row.values.reduce((sum, value) => sum + value, 0));
  const scale = chartScale(Math.max(0, ...sums), !fractions);
  const parts = (row: BarChartRow) =>
    series.map(({ label: name }, index) =>
      intl.formatMessage(messages.seriesValue, {
        series: name,
        value: full(row.values[index] ?? 0),
      }),
    );
  return (
    <div data-slot="bar-chart" className="flex w-full min-w-0 flex-col gap-2">
      {legend || series.length > 1 ? (
        <Legend series={series} rows={rows} format={formatShort ?? ((value) => short(value))} />
      ) : null}
      <ChartPlot
        label={label}
        shape="bars"
        scale={scale}
        tickLabels={scale.ticks.map((tick) => formatShort?.(tick) ?? short(tick, scale.max))}
        labels={rows.map((row) => row.label)}
        valueText={(index) => {
          const row = rows[index];
          if (!row) return "";
          const values = series.length > 1 ? parts(row) : [full(sums[index] ?? 0)];
          return intl.formatMessage(messages.point, {
            name: row.title ?? row.label,
            values: intl.formatList([...values, ...(row.partial ? [row.partial] : [])], {
              type: "unit",
            }),
          });
        }}
        readout={(index) => {
          const row = rows[index];
          if (!row) return null;
          return (
            <ChartReadout
              title={row.title ?? row.label}
              note={row.partial}
              // In the order of the bar, so the top part is the first line.
              rows={series
                .map((entry, place) => ({
                  key: entry.key,
                  mark: <ChartSwatch color={entry.color} />,
                  label: entry.display ?? entry.label,
                  value: full(row.values[place] ?? 0),
                }))
                .toReversed()}
              total={
                series.length > 1
                  ? { label: intl.formatMessage(messages.total), value: full(sums[index] ?? 0) }
                  : undefined
              }
            />
          );
        }}
      >
        {(active) => (
          <div className="flex size-full">
            {rows.map((row, index) => (
              <Bar
                key={index}
                values={row.values}
                series={series}
                max={scale.max}
                active={index === active}
                striped={row.partial !== undefined}
              />
            ))}
          </div>
        )}
      </ChartPlot>
    </div>
  );
}

function Bar({
  values,
  series,
  max,
  active,
  striped,
}: {
  values: readonly number[];
  series: readonly BarChartSeries[];
  max: number;
  active: boolean;
  striped: boolean;
}) {
  const parts = series
    .map((entry, index) => ({ key: entry.key, color: entry.color, value: values[index] ?? 0 }))
    .filter((part) => part.value > 0);
  return (
    <div
      data-slot="chart-bar"
      data-striped={striped || undefined}
      className={cn(
        "flex h-full min-w-0 flex-1 flex-col-reverse items-center rounded-sm",
        active && "bg-muted",
      )}
    >
      {parts.map((part, index) => (
        <span
          key={part.key}
          data-color={part.color}
          className={cn(
            "min-h-px w-[72%] max-w-7 shrink-0 bg-clip-content",
            CHART_FILLS[part.color],
            // A gap in the page's color keeps parts apart for readers who see their colors alike.
            index > 0 && "min-h-0.75 pb-0.5",
            index === parts.length - 1 && "rounded-t-sm",
            striped && "mask-[repeating-linear-gradient(45deg,#000_0_3px,rgb(0_0_0/0.35)_3px_6px)]",
          )}
          style={{ height: `${(part.value / max) * 100}%` }}
        />
      ))}
    </div>
  );
}

function Legend({
  series,
  rows,
  format,
}: {
  series: readonly BarChartSeries[];
  rows: readonly BarChartRow[];
  format: (value: number) => string;
}) {
  const intl = useIntl();
  const totals = series.map((_, index) =>
    rows.reduce((sum, row) => sum + (row.values[index] ?? 0), 0),
  );
  const shares = wholeShares(totals);
  return (
    <ul data-slot="chart-legend" className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
      {series.map((entry, index) => (
        <li key={entry.key} className="inline-flex max-w-full min-w-0 items-center gap-1.5">
          <ChartSwatch color={entry.color} />
          <span className="min-w-0 truncate">{entry.display ?? entry.label}</span>
          <span className="font-medium tabular-nums">{format(totals[index]!)}</span>
          <span className="text-muted-foreground tabular-nums">
            {/* A little is never 0%: percent done has the same rule. */}
            {formatPercentDone(intl, totals[index]! > 0 ? shares[index]! || 0.5 : 0)}
          </span>
        </li>
      ))}
    </ul>
  );
}
