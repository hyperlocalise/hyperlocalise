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
import Image from "next/image";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";
import { Bar, BarChart, Cell, XAxis, YAxis } from "recharts";

import {
  PROJECT_OVERVIEW_ACTION_MESH_SRC,
  PROJECT_OVERVIEW_CALM_MESH_SRC,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-mesh-stage";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";

import { qaMessages } from "./qa.messages";
import { qaOverviewMessages as messages } from "./qa-overview.messages";

export const QA_OVERVIEW_MAX_CHART_ROWS = 6;
const CHART_ROW_HEIGHT_PX = 32;
const CHART_LABEL_WIDTH_PX = 112;
const CHART_LABEL_MAX_CHARS = 16;
const TREND_CHART_HEIGHT_PX = 160;
const SHOW_CHARTS_STORAGE_KEY = "qa-overview-show-charts";

function readShowCharts() {
  try {
    return window.localStorage.getItem(SHOW_CHARTS_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeShowCharts(value: boolean) {
  try {
    window.localStorage.setItem(SHOW_CHARTS_STORAGE_KEY, String(value));
  } catch {
    // The toggle still works for this visit.
  }
}

export type QaChartRow = { id: string; label: string } & Record<string, number | string>;

function truncateLabel(label: string) {
  return label.length > CHART_LABEL_MAX_CHARS
    ? `${label.slice(0, CHART_LABEL_MAX_CHARS - 1)}…`
    : label;
}

export function qaSeverityChartConfig(intl: ReturnType<typeof useIntl>): ChartConfig {
  return {
    errors: { label: intl.formatMessage(messages.errorsMetric), color: "var(--destructive)" },
    warnings: { label: intl.formatMessage(messages.warningsMetric), color: "var(--color-warning)" },
  };
}

export function qaFindingsChartConfig(
  intl: ReturnType<typeof useIntl>,
  color: string,
): ChartConfig {
  return { findings: { label: intl.formatMessage(messages.findingsSeries), color } };
}

export function QaOverviewTray({
  needsAction,
  isLoading,
  hint,
  metrics,
  charts,
  actions,
}: {
  needsAction: boolean;
  isLoading?: boolean;
  hint?: string;
  metrics: ReactNode;
  charts: ReactNode;
  /** Shown at the end of the tray's footer, such as an export button. */
  actions?: ReactNode;
}) {
  const intl = useIntl();
  const chartsId = useId();
  // Charts start collapsed so findings stay near the top of the page.
  const [showCharts, setShowCharts] = useState(false);
  useEffect(() => {
    setShowCharts(readShowCharts());
  }, []);
  const toggleCharts = () => {
    setShowCharts((current) => {
      writeShowCharts(!current);
      return !current;
    });
  };
  return (
    <section
      aria-label={intl.formatMessage(messages.overviewLabel)}
      aria-busy={isLoading || undefined}
      data-tone={needsAction ? "action" : "calm"}
      className="relative isolate overflow-clip rounded-lg border border-border/60"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-56 opacity-35 [mask-image:linear-gradient(to_bottom,black,transparent)] dark:opacity-30"
      >
        <Image
          src={needsAction ? PROJECT_OVERVIEW_ACTION_MESH_SRC : PROJECT_OVERVIEW_CALM_MESH_SRC}
          alt=""
          fill
          sizes="(min-width: 1280px) 72rem, 100vw"
          className="object-cover object-center"
          priority
        />
      </div>
      <div className="-ms-px -mt-px grid grid-cols-2 xl:grid-cols-4">
        {isLoading
          ? Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="flex min-h-[84px] flex-col gap-3 border-s border-t border-border/60 px-4 py-3"
                aria-hidden
              >
                <Skeleton height={3} width={20} />
                <Skeleton height={6} width={16} />
              </div>
            ))
          : metrics}
      </div>
      {showCharts && !isLoading ? (
        <div
          id={chartsId}
          className="-ms-px grid grid-cols-1 lg:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]"
        >
          {charts}
        </div>
      ) : null}
      {!isLoading ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 px-2 py-1.5">
          <Button
            type="button"
            size="xs"
            variant="ghost"
            aria-expanded={showCharts}
            aria-controls={showCharts ? chartsId : undefined}
            onClick={toggleCharts}
          >
            {intl.formatMessage(showCharts ? qaMessages.hideCharts : qaMessages.showCharts)}
          </Button>
          {showCharts && hint ? (
            <Text size="xsmall" tone="subtle">
              {hint}
            </Text>
          ) : null}
          {actions ? (
            <div className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-1">{actions}</div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** One figure in the QA strip: hairline-split like the reports metrics, no card of its own. */
export function QaMetricCard({
  label,
  value,
  detail,
  emphasis,
  change,
}: {
  label: string;
  value: string;
  detail: string;
  emphasis?: "risk" | "watch";
  /** Difference from the previous completed scan for a count where lower is better. */
  change?: number;
}) {
  const intl = useIntl();
  return (
    <div className="flex min-h-[84px] min-w-0 flex-col justify-between gap-2 border-s border-t border-border/60 px-4 py-3">
      <p className="truncate text-xs leading-5 font-medium text-muted-foreground">{label}</p>
      <Rows spacing="0.5u">
        <p
          className={cn(
            "text-xl/tight font-semibold tracking-[-0.02em] text-foreground tabular-nums",
            emphasis === "risk" && "text-destructive",
            emphasis === "watch" && "text-warning",
          )}
        >
          {value}
        </p>
        {change === undefined ? null : (
          <p
            className={cn(
              "text-xs leading-4 font-medium tabular-nums",
              change > 0 && "text-destructive",
              change < 0 && "text-success",
              change === 0 && "text-muted-foreground",
            )}
          >
            {change === 0
              ? intl.formatMessage(messages.noChange)
              : intl.formatMessage(messages.changeSincePrevious, {
                  change: intl.formatNumber(change, { signDisplay: "always" }),
                })}
          </p>
        )}
        <p className="text-xs leading-4 text-pretty text-muted-foreground">{detail}</p>
      </Rows>
    </div>
  );
}

function chartAriaLabel(
  intl: ReturnType<typeof useIntl>,
  title: string,
  rows: QaChartRow[],
  keys: string[],
) {
  return intl.formatMessage(messages.chartAriaLabel, {
    title,
    values: rows
      .map((row) =>
        intl.formatMessage(messages.chartValue, {
          label: row.label,
          count: intl.formatNumber(keys.reduce((sum, key) => sum + Number(row[key] ?? 0), 0)),
        }),
      )
      .join(", "),
  });
}

function QaChartCardFrame({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-3 border-s border-t border-border/60 p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-xs leading-5 font-medium text-muted-foreground">{title}</h2>
        {note ? (
          <Text size="xsmall" tone="subtle" numeric="tabular">
            {note}
          </Text>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function QaChartEmpty({ text }: { text: string }) {
  return <p className="flex min-h-24 items-center text-sm text-muted-foreground">{text}</p>;
}

/** Horizontal bars, largest first. Stacks every series key in `series`. */
export function QaBarChartCard({
  title,
  rows,
  total,
  series,
  emptyText,
  onSelect,
}: {
  title: string;
  rows: QaChartRow[];
  total: number;
  series: ChartConfig;
  emptyText?: string;
  /** Bars select a row when set; a chart without it is read-only. */
  onSelect?: (id: string) => void;
}) {
  const intl = useIntl();
  const keys = Object.keys(series);
  return (
    <QaChartCardFrame
      title={title}
      note={
        total > rows.length
          ? intl.formatMessage(messages.topRows, { shown: rows.length, total })
          : undefined
      }
    >
      {rows.length ? (
        <ChartContainer
          config={series}
          className={cn(
            "aspect-auto w-full",
            onSelect && "[&_.recharts-bar-rectangle]:cursor-pointer",
          )}
          style={{ height: rows.length * CHART_ROW_HEIGHT_PX + 8 }}
          aria-label={chartAriaLabel(intl, title, rows, keys)}
          role="img"
        >
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 0, right: 8, bottom: 0, left: 0 }}
            barCategoryGap={6}
          >
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis
              type="category"
              dataKey="label"
              width={CHART_LABEL_WIDTH_PX}
              tickLine={false}
              axisLine={false}
              tickFormatter={truncateLabel}
            />
            <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
            {keys.map((key, index) => (
              <Bar
                key={key}
                dataKey={key}
                stackId="findings"
                fill={`var(--color-${key})`}
                radius={index === keys.length - 1 ? [0, 4, 4, 0] : 0}
                isAnimationActive={false}
                onClick={(_, rowIndex) => {
                  const row = rows[rowIndex];
                  if (row) onSelect?.(row.id);
                }}
              />
            ))}
          </BarChart>
        </ChartContainer>
      ) : (
        <QaChartEmpty text={emptyText ?? intl.formatMessage(messages.chartEmpty)} />
      )}
    </QaChartCardFrame>
  );
}

/** Stacked errors and warnings per scan, oldest on the left. Bars select a scan. */
export function QaTrendChartCard({
  rows,
  selectedId,
  onSelect,
}: {
  rows: QaChartRow[];
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const intl = useIntl();
  const title = intl.formatMessage(messages.trendTitle);
  const series = qaSeverityChartConfig(intl);
  const keys = Object.keys(series);
  return (
    <QaChartCardFrame title={title}>
      {rows.length > 1 ? (
        <ChartContainer
          config={series}
          className="aspect-auto w-full [&_.recharts-bar-rectangle]:cursor-pointer"
          style={{ height: TREND_CHART_HEIGHT_PX }}
          aria-hidden
        >
          <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" />
            <YAxis hide allowDecimals={false} />
            <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
            {keys.map((key, index) => (
              <Bar
                key={key}
                dataKey={key}
                stackId="findings"
                fill={`var(--color-${key})`}
                radius={index === keys.length - 1 ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
                onClick={(_, rowIndex) => {
                  const row = rows[rowIndex];
                  if (row) onSelect?.(row.id);
                }}
              >
                {rows.map((row) => (
                  <Cell key={row.id} fillOpacity={selectedId && row.id !== selectedId ? 0.45 : 1} />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ChartContainer>
      ) : (
        <QaChartEmpty text={intl.formatMessage(messages.trendEmpty)} />
      )}
    </QaChartCardFrame>
  );
}
