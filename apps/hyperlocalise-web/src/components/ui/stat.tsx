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
import { InfoIcon, TrendDownIcon, TrendUpIcon } from "@phosphor-icons/react";
import { Children, createContext, useContext, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { Button } from "./button";
import { Skeleton } from "./skeleton";
import { statMessages as messages } from "./stat.messages";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

export type StatTrend = "up" | "down" | "flat";
export type StatChangeTone = "positive" | "critical" | "neutral";
type StatGroupVariant = "strip" | "cards";

const CHANGE_TONES: Record<StatChangeTone, string> = {
  positive: "text-success",
  critical: "text-destructive",
  neutral: "text-muted-foreground",
};

const VALUE_TONES = {
  neutral: "text-foreground",
  critical: "text-destructive",
  warning: "text-warning",
} as const;

/** Whether a change is good news. It is neutral until `goodWhen` says which way is good. */
export function statChangeTone(
  trend: StatTrend | undefined,
  goodWhen: "up" | "down" | undefined,
): StatChangeTone {
  if (!trend || trend === "flat" || !goodWhen) return "neutral";
  return trend === goodWhen ? "positive" : "critical";
}

const StatGroupContext = createContext<StatGroupVariant | null>(null);

const FRAMES: Record<StatGroupVariant, string> = {
  strip: "border-s border-t border-border-faint px-4 py-3",
  cards: "rounded-xl bg-card p-4 ring-1 ring-border",
};

/**
 * One figure with its label. `detail` is data and always shows; `hint` says what the figure means
 * and shows on the info button. Put figures that belong together in a `StatGroup`.
 */
export function Stat({
  label,
  value,
  tone = "neutral",
  change,
  trend,
  goodWhen,
  detail,
  hint,
  featured = false,
  large = false,
  chart,
}: {
  label: string;
  /** Already formatted for the reader's language. */
  value: ReactNode;
  /** Colours the figure when it asks for attention by itself, such as open errors. */
  tone?: keyof typeof VALUE_TONES;
  /** The difference from before, already formatted. */
  change?: ReactNode;
  /** Which way the change went; colours it when `goodWhen` says which way is good. */
  trend?: StatTrend;
  goodWhen?: "up" | "down";
  detail?: ReactNode;
  hint?: string;
  /** The headline of its group: larger, and it fills the spare column when a row has one. */
  featured?: boolean;
  /** As large as the headline, for a second figure that matters as much. */
  large?: boolean;
  /** A `Sparkline`. Beside a featured figure, or below any other. */
  chart?: ReactNode;
}) {
  const intl = useIntl();
  const variant = useContext(StatGroupContext);
  const TrendIcon = trend === "up" ? TrendUpIcon : trend === "down" ? TrendDownIcon : null;
  return (
    <div
      data-slot="stat"
      data-featured={featured || undefined}
      data-large={large || undefined}
      data-chart={!featured && chart ? "below" : undefined}
      className={cn(
        // Figures share a line at the bottom, or at the top when a neighbour has something
        // below its own: a chart, a source or a detail.
        "flex min-w-0 flex-col justify-between gap-2 group-has-data-[chart=below]/stats:justify-start group-has-data-[slot=number-source]/stats:justify-start group-has-data-[slot=stat-detail]/stats:justify-start",
        variant && FRAMES[variant],
      )}
    >
      <div className="flex min-w-0 items-start gap-1">
        <p className="min-w-0 text-xs leading-5 font-medium wrap-break-word text-muted-foreground">
          {label}
        </p>
        {hint ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-2xs"
                  aria-label={intl.formatMessage(messages.aboutMetric, { metric: label })}
                  shape="pill"
                />
              }
            >
              <InfoIcon aria-hidden />
            </TooltipTrigger>
            <TooltipContent>{hint}</TooltipContent>
          </Tooltip>
        ) : null}
      </div>
      {hint ? <p className="sr-only">{hint}</p> : null}
      <div className="flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p
            className={cn(
              "font-semibold tracking-[-0.02em] wrap-anywhere tabular-nums",
              featured || large || variant === "cards" ? "text-3xl/tight" : "text-xl/tight",
              VALUE_TONES[tone],
            )}
          >
            {value}
          </p>
          {change ? (
            <p
              className={cn(
                "inline-flex items-center gap-1 text-xs leading-4 font-medium tabular-nums",
                CHANGE_TONES[statChangeTone(trend, goodWhen)],
              )}
            >
              {TrendIcon ? <TrendIcon aria-hidden className="size-3.5 shrink-0" /> : null}
              {change}
            </p>
          ) : null}
          {detail ? (
            <p
              data-slot="stat-detail"
              className="text-xs leading-4 text-pretty text-muted-foreground"
            >
              {detail}
            </p>
          ) : null}
        </div>
        {featured && chart ? (
          <div className="hidden w-[120px] shrink-0 @md:block">{chart}</div>
        ) : null}
      </div>
      {!featured && chart ? <div className="mt-auto pt-1">{chart}</div> : null}
    </div>
  );
}

/**
 * Columns for each number of figures, so every row is full. Five or seven leave a gap, which the
 * featured figure fills by spanning two columns.
 */
const GRID_COLUMNS: Record<number, string> = {
  1: "",
  2: "@md:grid-cols-2",
  3: "@2xl:grid-cols-3",
  4: "@md:grid-cols-2 @4xl:grid-cols-4",
  5: "@md:grid-cols-2 @5xl:grid-cols-6",
  6: "@md:grid-cols-2 @3xl:grid-cols-3",
  7: "@md:grid-cols-2 @4xl:grid-cols-4",
};
const FEATURED_SPANS = new Set([5, 7]);
/** Five figures of which the second is large too: it gets a wider column, from the headline's two. */
const LARGE_COLUMNS = "@5xl:has-[>[data-large]]:grid-cols-[0.85fr_0.85fr_1.3fr_1fr_1fr_1fr]";

type StatGroupProps = {
  /** `strip` splits the figures by hairlines. `cards` gives each its own, for use over an image. */
  variant?: StatGroupVariant;
  /** `none` when the strip sits inside a section that already has a border. */
  frame?: "outline" | "none";
  /**
   * 2 keeps short figures side by side on a phone, with the featured one above them when there are
   * five or seven. Large type puts them under each other again.
   */
  minColumns?: 1 | 2;
};

/**
 * Figures that belong together. It counts its direct children to choose the columns, so don't wrap
 * them in a fragment.
 *
 * In a strip each figure draws its own top and start border, and the negative margin tucks the
 * outer ones under the frame, so the lines stay right when the strip wraps.
 */
export function StatGroup({
  variant = "strip",
  frame = "outline",
  minColumns = 1,
  children,
}: StatGroupProps & { children: ReactNode }) {
  const count = Children.toArray(children).length;
  const strip = variant === "strip";
  return (
    <StatGroupContext value={variant}>
      <div
        data-slot="stat-group"
        className={cn(
          "@container",
          strip && "overflow-hidden",
          strip && frame === "outline" && "rounded-lg border border-border-faint",
        )}
      >
        <div
          className={cn(
            "group/stats grid",
            minColumns === 2 ? "grid-cols-1 @3xs:grid-cols-2" : "grid-cols-1",
            strip ? "-ms-px -mt-px" : "gap-3",
            GRID_COLUMNS[count] ?? GRID_COLUMNS[4],
            FEATURED_SPANS.has(count) && "@md:[&>[data-featured]]:col-span-2",
            FEATURED_SPANS.has(count) && minColumns === 2 && "@3xs:[&>[data-featured]]:col-span-2",
            count === 5 && LARGE_COLUMNS,
          )}
        >
          {children}
        </div>
      </div>
    </StatGroupContext>
  );
}

/** The group while its figures load. Its first figure takes the place of the featured one. */
export function StatGroupSkeleton({
  count,
  charts = false,
  changes = false,
  details = false,
  meters = false,
  largeCount = 1,
  variant = "strip",
  ...group
}: StatGroupProps & {
  count: number;
  /** Leaves room for a chart below each figure. */
  charts?: boolean;
  /** Leaves room for the change below each figure, which takes two lines in a narrow column. */
  changes?: boolean;
  /** Leaves room for one line of `detail` below the figures. */
  details?: boolean;
  /** One of the figures has a `Meter` below its details. */
  meters?: boolean;
  /** How many of the first figures are featured or `large`. */
  largeCount?: 0 | 1 | 2;
}) {
  return (
    <StatGroup variant={variant} {...group}>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          aria-hidden
          data-featured={(index === 0 && largeCount > 0) || undefined}
          data-large={(index > 0 && index < largeCount) || undefined}
          className={cn(
            "flex flex-col gap-3",
            charts
              ? details
                ? "min-h-[190px]"
                : "min-h-[170px]"
              : largeCount === 0
                ? "min-h-[78px]"
                : !changes
                  ? meters
                    ? "min-h-[116px]"
                    : details
                      ? "min-h-[98px]"
                      : "min-h-[84px]"
                  : index === 0
                    ? "min-h-[6.9375rem]"
                    : index < largeCount
                      ? "min-h-[7.9375rem] @md:min-h-[6.9375rem]"
                      : "min-h-[7.125rem] @md:min-h-[6.125rem]",
            FRAMES[variant],
          )}
        >
          <Skeleton shape="tile" height={3} width={20} />
          <Skeleton shape="tile" height={variant === "cards" ? 8 : 6} width={16} />
          {charts ? <Skeleton shape="tile" height={10} width="full" /> : null}
        </div>
      ))}
    </StatGroup>
  );
}
