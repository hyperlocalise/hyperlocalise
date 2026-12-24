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
import { useState, type KeyboardEvent, type PointerEvent } from "react";

import { cn } from "@/lib/primitives/cn";

export type SparklineTone = "primary" | "neutral" | "positive" | "critical" | "warning";

const TONES: Record<SparklineTone, string> = {
  primary: "text-primary",
  neutral: "text-muted-foreground",
  positive: "text-success",
  critical: "text-destructive",
  warning: "text-warning-solid",
};

const HEIGHTS = { small: "h-8", medium: "h-10", large: "h-16" } as const;

/** Bars keep this share of the height, so a day with nothing in it still shows as a day. */
const MIN_BAR = 0.25;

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
  /** `bars` for a few separate counts, such as one for each day of a week. */
  shape?: "area" | "bars";
  /** `fit` zooms in on the range the values cover, for a figure that is never near zero. */
  baseline?: "zero" | "fit";
  tone?: SparklineTone;
  size?: keyof typeof HEIGHTS;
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
 * A small chart without axes, for the course of one figure. Time always runs left to right, in
 * right-to-left languages too, like the larger charts.
 */
export function Sparkline({
  values,
  shape = "area",
  baseline = "zero",
  tone = "primary",
  size = "medium",
  label,
  pointLabels,
}: SparklineProps) {
  const [active, setActive] = useState<number | null>(null);
  if (values.length < 2) return null;

  const last = values.length - 1;
  const ratios = toRatios(values, baseline);
  // Data can get shorter while a point is active.
  const current = active === null ? null : Math.min(active, last);
  const frame = cn("relative w-full min-w-0", HEIGHTS[size], TONES[tone]);
  const plot =
    shape === "bars" ? (
      <Bars ratios={ratios} active={current} />
    ) : (
      <Area ratios={ratios} active={current} />
    );

  if (!pointLabels) {
    return (
      <div aria-hidden data-slot="sparkline" dir="ltr" className={frame}>
        {plot}
      </div>
    );
  }

  const pointAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = box.width ? (event.clientX - box.left) / box.width : 1;
    const index = shape === "bars" ? Math.floor(share * values.length) : Math.round(share * last);
    setActive(Math.min(Math.max(index, 0), last));
  };
  const moveWithKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const from = current ?? last;
    const next = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(Math.max(next, 0), last));
  };
  const center = current === null ? 0 : pointCenter(current, values.length, shape);

  return (
    <div
      data-slot="sparkline"
      dir="ltr"
      // A read-only slider lets screen readers step through the points like a keyboard user does.
      role="slider"
      tabIndex={0}
      aria-readonly
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={current ?? last}
      aria-valuetext={pointLabels[current ?? last]}
      className={cn(
        frame,
        "touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      )}
      onPointerMove={pointAt}
      onPointerDown={pointAt}
      onPointerLeave={() => setActive(null)}
      onFocus={() => setActive((index) => index ?? last)}
      onBlur={() => setActive(null)}
      onKeyDown={moveWithKeys}
    >
      {plot}
      {current === null ? null : (
        <span
          aria-hidden
          data-slot="sparkline-readout"
          // Shifted by its own share of the width, so it never leaves the chart at either end.
          style={{ left: `${center}%`, transform: `translateX(-${center}%)` }}
          className="pointer-events-none absolute bottom-full z-10 mb-1 w-max max-w-full rounded-2xl bg-foreground px-3 py-1.5 text-xs text-background tabular-nums"
        >
          <bdi>{pointLabels[current]}</bdi>
        </span>
      )}
    </div>
  );
}

function pointCenter(index: number, count: number, shape: "area" | "bars") {
  return shape === "bars" ? ((index + 0.5) / count) * 100 : (index / (count - 1)) * 100;
}

function Bars({ ratios, active }: { ratios: readonly number[]; active: number | null }) {
  return (
    <div className="flex size-full items-end gap-1">
      {ratios.map((ratio, index) => (
        <span
          key={index}
          data-active={index === active || undefined}
          style={{ height: `${(MIN_BAR + ratio * (1 - MIN_BAR)) * 100}%` }}
          className={cn(
            "min-w-0 grow rounded-xs bg-current",
            active !== null && index !== active && "opacity-50",
          )}
        />
      ))}
    </div>
  );
}

function Area({ ratios, active }: { ratios: readonly number[]; active: number | null }) {
  // Two units of room at the top and bottom, so the line's stroke is not clipped.
  const y = (ratio: number) => 98 - ratio * 96;
  const points = ratios
    .map(
      (ratio, index) =>
        `${pointCenter(index, ratios.length, "area").toFixed(2)},${y(ratio).toFixed(2)}`,
    )
    .join(" ");
  return (
    <>
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="block size-full overflow-visible"
      >
        <polygon points={`0,100 ${points} 100,100`} className="fill-current opacity-10" />
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {active === null ? null : (
        <span
          style={{
            left: `${pointCenter(active, ratios.length, "area")}%`,
            top: `${y(ratios[active] ?? 0)}%`,
          }}
          className="pointer-events-none absolute size-2 -translate-1/2 rounded-full bg-current"
        />
      )}
    </>
  );
}
