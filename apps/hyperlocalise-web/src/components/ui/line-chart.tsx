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
import { useIntl } from "react-intl";

import { ChartPlot, ChartReadout, ChartSwatch, useShortNumber } from "./chart-plot";
import { chartScale } from "./chart-scale";
import { chartMessages as messages } from "./chart.messages";
import { Estimate } from "./estimate";
import { pointCenter } from "./use-chart-reader";

export type LineChartPoint = {
  /** Under the point, short: "Dec". */
  label: string;
  /** In the point's details, when it needs more words: "December 2026". */
  title?: string;
  value: number;
};

/**
 * The course of one figure over time, from 0. For counts of separate days or weeks use `BarChart`;
 * for a small line beside its number, `Sparkline`.
 */
export function LineChart({
  label,
  name,
  points,
  estimated = false,
}: {
  /** What the chart shows, for screen readers. */
  label: string;
  /** What the figure is called, such as "Volume". */
  name: string;
  /** Oldest first, at least two. */
  points: readonly LineChartPoint[];
  /** The numbers carry the sign of an estimate. Say who estimated them with `NumberSource`. */
  estimated?: boolean;
}) {
  const intl = useIntl();
  const short = useShortNumber();
  const scale = chartScale(Math.max(0, ...points.map((point) => point.value)));
  const place = (index: number) => ({
    x: pointCenter(index, points.length, "line"),
    y: (1 - (points[index]?.value ?? 0) / scale.max) * 100,
  });
  const line = points
    .map((_, index) => {
      const { x, y } = place(index);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
  return (
    <ChartPlot
      label={label}
      shape="line"
      scale={scale}
      tickLabels={scale.ticks.map((tick) => short(tick, scale.max))}
      labels={points.map((point) => point.label)}
      valueText={(index) => {
        const point = points[index];
        if (!point) return "";
        const number = intl.formatNumber(point.value);
        return intl.formatMessage(messages.point, {
          name: point.title ?? point.label,
          values: estimated ? intl.formatMessage(messages.about, { number }) : number,
        });
      }}
      readout={(index) => {
        const point = points[index];
        if (!point) return null;
        return (
          <ChartReadout
            title={point.title ?? point.label}
            rows={[
              {
                key: "value",
                mark: <ChartSwatch color="blue" shape="line" />,
                label: name,
                value: estimated ? (
                  <Estimate value={point.value} precision="exact" />
                ) : (
                  intl.formatNumber(point.value)
                ),
              },
            ]}
          />
        );
      }}
    >
      {(active) => (
        <>
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="block size-full overflow-visible text-chart-1"
          >
            <polygon points={`0,100 ${line} 100,100`} className="fill-current opacity-10" />
            <polyline
              points={line}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {active === null ? null : (
            <>
              <span
                className="absolute inset-y-0 w-px bg-foreground/30"
                style={{ left: `${place(active).x}%` }}
              />
              <span
                className="absolute size-2 -translate-1/2 rounded-full bg-chart-1 ring-2 ring-background"
                style={{ left: `${place(active).x}%`, top: `${place(active).y}%` }}
              />
            </>
          )}
        </>
      )}
    </ChartPlot>
  );
}
