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
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { CHART_FILLS, type ChartColor } from "./chart-color";
import { visibleLabels, type ChartScale } from "./chart-scale";
import { pointCenter, useChartReader } from "./use-chart-reader";

/** The parts that `BarChart` and `LineChart` share. Features use those two. */

/** From this value up a scale and a legend are written short: 12.4K. */
const SHORT_FROM = 10_000;

/** Numbers for a scale and a legend, in the app's language. */
export function useShortNumber() {
  const intl = useIntl();
  return (value: number, highest = value) =>
    highest >= SHORT_FROM
      ? intl.formatNumber(value, { notation: "compact", maximumFractionDigits: 1 })
      : intl.formatNumber(value, { maximumFractionDigits: 2 });
}

/** The square, or the short line, that says which series a word is about. */
export function ChartSwatch({
  color,
  shape = "bar",
}: {
  color: ChartColor;
  shape?: "bar" | "line";
}) {
  return (
    <span
      aria-hidden
      data-slot="chart-swatch"
      className={cn(
        "inline-block shrink-0",
        shape === "bar" ? "size-2.5 rounded-[3px]" : "h-0.75 w-3.5 rounded-full",
        CHART_FILLS[color],
      )}
    />
  );
}

/** The card that shows one point's numbers. */
export function ChartReadout({
  title,
  note,
  rows,
  total,
}: {
  title: string;
  /** Why the numbers are not final, such as "So far". */
  note?: string;
  rows: readonly { key: string; mark?: ReactNode; label: ReactNode; value: ReactNode }[];
  total?: { label: string; value: ReactNode };
}) {
  return (
    <div
      data-slot="chart-readout"
      className="w-max max-w-64 min-w-36 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-floating"
    >
      <p className="font-medium">{title}</p>
      {note ? <p className="text-muted-foreground">{note}</p> : null}
      <dl className="mt-1.5 grid gap-1">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center gap-1.5">
            {row.mark}
            <dt className="min-w-0 flex-1 truncate text-muted-foreground">{row.label}</dt>
            <dd className="ps-3 font-medium tabular-nums">{row.value}</dd>
          </div>
        ))}
        {total ? (
          <div className="mt-0.5 flex items-center border-t border-border pt-1.5">
            <dt className="flex-1 text-muted-foreground">{total.label}</dt>
            <dd className="ps-3 font-medium tabular-nums">{total.value}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/** The plot's width in pixels, to know how many labels fit. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Narrower than this, the readout goes above the plot, where it covers no bars. */
const ROOM_FOR_READOUT = 420;

/**
 * A scale at the start, faint lines, labels below, and the point under the pointer. Time runs left
 * to right in right-to-left languages too.
 */
export function ChartPlot({
  label,
  shape,
  scale,
  tickLabels,
  labels,
  valueText,
  readout,
  children,
}: {
  /** What the chart shows and its main numbers, for screen readers. */
  label: string;
  shape: "bars" | "line";
  scale: ChartScale;
  /** One for each line of the scale, from 0 up. */
  tickLabels: readonly string[];
  /** One for each point, short: "Dec 4". */
  labels: readonly string[];
  valueText: (index: number) => string;
  readout: (index: number) => ReactNode;
  children: (active: number | null) => ReactNode;
}) {
  const count = labels.length;
  const [ref, width] = useWidth();
  const { active, readerProps } = useChartReader({ count, shape });
  const shown = visibleLabels(labels, width);
  const center = active === null ? 0 : pointCenter(active, count, shape);
  const beside = width >= ROOM_FOR_READOUT;
  return (
    <div data-slot="chart" dir="ltr" className="flex w-full min-w-0 gap-2.5 pt-2 text-xs">
      <div aria-hidden className="grid h-48 shrink-0 text-end text-muted-foreground tabular-nums">
        {tickLabels.map((tick, index) => (
          <span
            key={index}
            className="col-start-1 row-start-1 h-4 leading-4"
            style={{ marginTop: `${(1 - scale.ticks[index]! / scale.max) * 192 - 8}px` }}
          >
            {tick}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div ref={ref} className="relative h-48">
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              aria-hidden
              className={cn(
                "absolute inset-x-0 h-px",
                tick === 0 ? "bg-foreground/30" : "bg-border-faint",
              )}
              style={{ top: `${(1 - tick / scale.max) * 100}%` }}
            />
          ))}
          <div
            {...readerProps}
            aria-label={label}
            aria-valuetext={valueText(active ?? count - 1)}
            className="absolute inset-0 touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {children(active)}
          </div>
          {active === null ? null : (
            <div
              aria-hidden
              className={cn("pointer-events-none absolute z-10", beside ? "top-0" : "bottom-full")}
              style={
                !beside
                  ? { left: `${center}%`, transform: `translateX(-${center}%)` }
                  : center < 50
                    ? { left: `calc(${center}% + 20px)` }
                    : { right: `calc(${100 - center}% + 20px)` }
              }
            >
              {readout(active)}
            </div>
          )}
        </div>
        <div aria-hidden className="relative mt-1.5 h-4 text-muted-foreground">
          {labels.map((name, index) =>
            shown.has(index) ? (
              <span
                key={index}
                className={cn(
                  "absolute leading-4 whitespace-nowrap",
                  index === active && "text-foreground",
                )}
                style={labelPlace(pointCenter(index, count, shape), index, count)}
              >
                {name}
              </span>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}

/** Labels sit under their point, but the first and the last stay inside the plot. */
function labelPlace(center: number, index: number, count: number) {
  if (count > 1 && index === count - 1 && center > 93) return { right: 0 };
  if (count > 1 && index === 0 && center < 7) return { left: 0 };
  return { left: `${center}%`, transform: "translateX(-50%)" };
}
