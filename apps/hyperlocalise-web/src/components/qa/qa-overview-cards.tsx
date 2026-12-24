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
import { useIntl, type IntlShape } from "react-intl";
import { Bar, BarChart, Cell, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Box } from "@/components/ui/layout/box";
import { StatGroupSkeleton } from "@/components/ui/stat";
import { Text } from "@/components/ui/typography";

import { QaBreakdownSection } from "./qa-breakdown";
import { qaOverviewMessages as messages } from "./qa-overview.messages";

const TREND_CHART_HEIGHT_PX = 120;

export type QaChartRow = { id: string; label: string } & Record<string, number | string>;

export function qaSeverityChartConfig(intl: ReturnType<typeof useIntl>): ChartConfig {
  return {
    errors: { label: intl.formatMessage(messages.errorsMetric), color: "var(--destructive)" },
    warnings: { label: intl.formatMessage(messages.warningsMetric), color: "var(--color-warning)" },
  };
}

/** The scan's figures at the top of a QA page. */
export function QaOverview({ isLoading, children }: { isLoading?: boolean; children: ReactNode }) {
  const intl = useIntl();
  return (
    <section
      aria-label={intl.formatMessage(messages.overviewLabel)}
      aria-busy={isLoading || undefined}
    >
      {isLoading ? <StatGroupSkeleton count={4} minColumns={2} /> : children}
    </section>
  );
}

/**
 * The change row of a finding count: its difference from the previous completed scan, and that
 * fewer is better.
 */
export function qaCountChange(intl: IntlShape, change: number | undefined) {
  if (change === undefined) return {};
  return {
    change:
      change === 0
        ? intl.formatMessage(messages.noChange)
        : intl.formatMessage(messages.changeSincePrevious, {
            change: intl.formatNumber(change, { signDisplay: "always" }),
          }),
    trend: change > 0 ? ("up" as const) : change < 0 ? ("down" as const) : ("flat" as const),
    goodWhen: "down" as const,
  };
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
    <QaBreakdownSection title={title}>
      {rows.length > 1 ? (
        <ChartContainer
          config={series}
          className="aspect-auto w-full [&_.recharts-bar-rectangle]:cursor-pointer"
          style={{ height: TREND_CHART_HEIGHT_PX }}
          aria-hidden
        >
          <BarChart
            data={rows}
            margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            // The chart is hidden from screen readers, so its bars must not take keyboard focus.
            accessibilityLayer={false}
          >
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
        <Box paddingX="1u">
          <Text size="small" tone="subtle">
            {intl.formatMessage(messages.trendEmpty)}
          </Text>
        </Box>
      )}
    </QaBreakdownSection>
  );
}
