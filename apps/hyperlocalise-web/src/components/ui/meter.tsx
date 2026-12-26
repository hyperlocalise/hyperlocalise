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
import * as SDK from "@ui-sdk/react/meter";

import { cn } from "@/lib/primitives/cn";
import { formatPercentDone, percentOf } from "@/lib/primitives/percent-done";

export type MeterTone = "primary" | "positive" | "warning" | "critical" | "neutral";

const TONES: Record<MeterTone, string> = {
  primary: "bg-primary-solid",
  positive: "bg-success-solid",
  warning: "bg-warning-solid",
  critical: "bg-destructive-solid",
  neutral: "bg-muted-foreground/25",
};

const SIZES = { small: "h-1", medium: "h-1.5", large: "h-2" } as const;

/** Parts that make a whole can add up to a hair under 100. */
const ROUNDING = 1e-9;

export type MeterSegment = { value: number; tone: MeterTone };

export type MeterProps = {
  /**
   * What is measured, for screen readers. Leave it out only when the text beside the meter already
   * says the numbers: the meter is then hidden from them.
   */
  label?: string;
  /** Reads instead of the percentage, such as "3 of 12 files". */
  valueLabel?: string;
  max?: number;
  size?: keyof typeof SIZES;
  /** Off where people move it from the keyboard again and again, which must not animate. */
  animated?: boolean;
} & (
  | { value: number; tone?: MeterTone; segments?: never }
  /**
   * Parts of one whole, from the start of the bar. What is left over stays empty. Screen readers get
   * the sum of the parts; pass `value` when only some of them count towards what the label names.
   */
  | { segments: readonly MeterSegment[]; value?: number; tone?: never }
);

/** The share of the bar each part takes. Parts that go past the end are cut off. */
function segmentShares(segments: readonly MeterSegment[], max: number) {
  let left = 100;
  return segments.map(({ value, tone }) => {
    const share = max > 0 && Number.isFinite(value) ? Math.max(0, (value / max) * 100) : 0;
    const width = Math.min(left, share);
    left -= width;
    return { tone, width };
  });
}

/**
 * A bar that shows how much of something is used or done, in one colour or in parts. It fills its
 * container, so give the container the width. For a task that is running now, use `Progress`.
 */
export function Meter({
  label,
  valueLabel,
  max = 100,
  size = "medium",
  animated = true,
  value,
  tone = "primary",
  segments,
}: MeterProps) {
  const intl = useIntl();
  const parts = segments ?? [{ value: value ?? 0, tone }];
  const track = cn("flex w-full overflow-hidden rounded-full bg-muted", SIZES[size]);
  const shares = segmentShares(parts, max);
  const total = shares.reduce((sum, part) => sum + part.width, 0);
  const fill = shares.map((part, index) => (
    <span
      key={index}
      data-tone={part.tone}
      className={cn(
        "h-full",
        animated &&
          "transition-[width] duration-progress ease-out-quint motion-reduce:transition-none",
        TONES[part.tone],
        // A little that is done still shows.
        part.width > 0 && "min-w-0.75",
      )}
      style={{ width: `${part.width}%` }}
    />
  ));
  // The parts shrink to leave this gap, so that the bar looks full only when it is.
  if (total < 100 - ROUNDING) fill.push(<span key="gap" className="min-w-1 flex-1" />);

  // Spans, so that it can sit in a button or a line of text.
  if (label === undefined) {
    return (
      <span aria-hidden data-slot="meter" className={track}>
        {fill}
      </span>
    );
  }
  const current = value ?? parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <SDK.Meter
      value={current}
      max={max}
      aria-label={label}
      getValueLabel={() => valueLabel ?? formatPercentDone(intl, percentOf(current, max))}
      className="w-full"
    >
      <SDK.MeterTrack className={track}>{fill}</SDK.MeterTrack>
    </SDK.Meter>
  );
}

/** The dot that says which part of a `Meter` a line of its legend is about. */
export function MeterSwatch({ tone }: { tone: MeterTone }) {
  return (
    <span
      aria-hidden
      data-slot="meter-swatch"
      className={cn("inline-block size-2 shrink-0 rounded-full", TONES[tone])}
    />
  );
}
