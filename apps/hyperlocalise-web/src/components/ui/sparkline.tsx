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
import { cn } from "@/lib/primitives/cn";

import { pointCenter, useChartReader } from "./use-chart-reader";

/** `critical` and `warning` only for a figure that is itself bad news, such as open errors. */
export type SparklineTone = "primary" | "critical" | "warning";

const TONES: Record<SparklineTone, string> = {
  primary: "text-chart-1",
  critical: "text-destructive",
  warning: "text-warning-solid",
};

const HEIGHTS = { small: "h-8", medium: "h-10", large: "h-14" } as const;

/** The widest a bar and its gap get, in pixels, so that two bars are not two blocks. */
const BAR_SLOT = 32;

/** Where each value sits between the bottom (0) and the top (1). */
function toRatios(values: readonly number[], baseline: "zero" | "fit") {
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (baseline === "zero") {
    const bottom = Math.min(low, 0);
    const span = Math.max(high, 0) - bottom || 1;
    return values.map((value) => (value - bottom) / span);
  }
  const padding = (high - low) * 0.15 || 1;
  return values.map((value) => (value - low + padding) / (high - low + padding * 2));
}

type SparklineProps = {
  /** Oldest first. Draws nothing with fewer than two. */
  values: readonly number[];
  /**
   * `bars` for a few separate counts, such as one for each day of a week: they start at 0, a 0 has no
   * bar, and the newest is strongest.
   */
  shape?: "line" | "bars";
  /** `fit` zooms a line in on the range its values cover, for a figure that is never near zero. */
  baseline?: "zero" | "fit";
  tone?: SparklineTone;
  size?: keyof typeof HEIGHTS;
  /** The first and the last date, below the chart: ["Dec 12", "Dec 23"]. */
  ends?: readonly [string, string];
} & (
  | {
      /** What the chart shows. With `pointLabels`, the reader can move through the points. */
      label: string;
      /** One for each value, already formatted, such as "Sep 4: 1,200". */
      pointLabels: readonly string[];
    }
  /** Without labels the chart is decoration, and screen readers skip it. */
  | { label?: undefined; pointLabels?: undefined }
);

/**
 * A small chart without a scale, for the course of one figure beside its number. Time always runs
 * left to right, in right-to-left languages too, like the larger charts. Whether a change is good
 * news is said by the change itself (`Stat`), not by the color of the chart.
 */
export function Sparkline({
  values,
  shape = "line",
  baseline = "zero",
  tone = "primary",
  size = "medium",
  ends,
  label,
  pointLabels,
}: SparklineProps) {
  const last = values.length - 1;
  const { active, readerProps } = useChartReader({ count: values.length, shape });
  if (values.length < 2) return null;

  const ratios = toRatios(values, shape === "bars" ? "zero" : baseline);
  const plot =
    shape === "bars" ? (
      <Bars ratios={ratios} active={active} />
    ) : (
      <Line ratios={ratios} active={active} filled={baseline === "zero"} />
    );
  const frame = cn("relative w-full min-w-0", HEIGHTS[size], TONES[tone]);
  const center = active === null ? 0 : pointCenter(active, values.length, shape);

  return (
    <div
      data-slot="sparkline"
      aria-hidden={pointLabels ? undefined : true}
      dir="ltr"
      style={shape === "bars" ? { maxWidth: values.length * BAR_SLOT } : undefined}
    >
      {pointLabels ? (
        <div
          {...readerProps}
          aria-label={label}
          aria-valuetext={pointLabels[active ?? last]}
          className={cn(
            frame,
            "touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          )}
        >
          {plot}
          {active === null ? null : (
            <span
              aria-hidden
              data-slot="sparkline-readout"
              // Shifted by its own share of the width, so it never leaves the chart at either end.
              style={{ left: `${center}%`, transform: `translateX(-${center}%)` }}
              className="pointer-events-none absolute bottom-full z-10 mb-1 w-max max-w-48 rounded-lg border border-border bg-popover px-3 py-1.5 text-xs font-medium text-popover-foreground tabular-nums shadow-floating"
            >
              <bdi>{pointLabels[active]}</bdi>
            </span>
          )}
        </div>
      ) : (
        <div className={frame}>{plot}</div>
      )}
      {ends ? (
        <div
          aria-hidden
          className="mt-1 flex justify-between gap-2 text-xs leading-4 whitespace-nowrap text-muted-foreground"
        >
          <bdi>{ends[0]}</bdi>
          <bdi>{ends[1]}</bdi>
        </div>
      ) : null}
    </div>
  );
}

function Bars({ ratios, active }: { ratios: readonly number[]; active: number | null }) {
  const strong = active ?? ratios.length - 1;
  return (
    <div className="flex size-full items-end border-b border-foreground/30">
      {ratios.map((ratio, index) => (
        <span
          key={index}
          data-active={index === active || undefined}
          style={{ height: `${ratio * 100}%` }}
          className={cn(
            "mx-px min-w-0 grow basis-0 rounded-t-xs bg-current",
            ratio > 0 && "min-h-0.5",
            index !== strong && "opacity-50",
          )}
        />
      ))}
    </div>
  );
}

function Line({
  ratios,
  active,
  filled,
}: {
  ratios: readonly number[];
  active: number | null;
  /** Only when the bottom is 0: a fill says how much there is. */
  filled: boolean;
}) {
  // Two units of room at the top and bottom, so the line's stroke is not clipped.
  const y = (ratio: number) => 98 - ratio * 96;
  const points = ratios
    .map(
      (ratio, index) =>
        `${pointCenter(index, ratios.length, "line").toFixed(2)},${y(ratio).toFixed(2)}`,
    )
    .join(" ");
  // The newest value has the dot until the reader moves it.
  const marked = active ?? ratios.length - 1;
  return (
    <>
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="block size-full overflow-visible"
      >
        {filled ? (
          <polygon points={`0,100 ${points} 100,100`} className="fill-current opacity-10" />
        ) : null}
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        style={{
          left: `${pointCenter(marked, ratios.length, "line")}%`,
          top: `${y(ratios[marked] ?? 0)}%`,
        }}
        className="pointer-events-none absolute size-2 -translate-1/2 rounded-full bg-current"
      />
    </>
  );
}
