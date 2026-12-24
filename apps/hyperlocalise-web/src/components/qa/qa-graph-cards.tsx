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
import type { ReactNode } from "react";
import { WarningCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { StatGroupSkeleton } from "@/components/ui/stat";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { qaBreakdownMessages as messages } from "./qa-breakdown.messages";
import type { QaBreakdownRow } from "./qa-breakdown";
import { qaOverviewMessages } from "./qa-overview.messages";

const QA_MESH_SRC = "/images/mesh/mesh-gradient-1784864145512.jpg";
const MAX_PARTS = 4;

/** The page's figures on the same colour wash as Overview. */
export function QaMeshTray({
  isLoading = false,
  children,
}: {
  isLoading?: boolean;
  children: ReactNode;
}) {
  const intl = useIntl();
  return (
    <section
      className="relative overflow-clip rounded-2xl border border-border p-3"
      aria-label={intl.formatMessage(qaOverviewMessages.overviewLabel)}
      aria-busy={isLoading || undefined}
    >
      <Image
        src={QA_MESH_SRC}
        alt=""
        aria-hidden
        fill
        sizes="(min-width: 1280px) 72rem, 100vw"
        className="object-cover object-center"
        priority
      />
      <Box position="relative">
        {isLoading ? <StatGroupSkeleton variant="cards" charts count={4} /> : children}
      </Box>
    </section>
  );
}

type PartTone =
  | "critical"
  | "warning"
  | "positive"
  | "neutral"
  | "active"
  | "one"
  | "two"
  | "three"
  | "four";

const PART_COLORS: Record<PartTone, string> = {
  critical: "bg-destructive-solid",
  warning: "bg-warning-solid",
  positive: "bg-success-solid",
  active: "bg-primary-solid",
  neutral: "bg-muted-foreground/30",
  one: "bg-chart-1",
  two: "bg-chart-3",
  three: "bg-chart-4",
  four: "bg-chart-5",
};

const SERIES: readonly PartTone[] = ["one", "two", "three", "four"];

export type QaPart = { id: string; label: string; count: number; tone: PartTone };

/** The largest rows as parts of one bar, with the rest as one grey part. */
export function useQaParts(rows: readonly QaBreakdownRow[]): QaPart[] {
  const intl = useIntl();
  const shown = rows.length > MAX_PARTS + 1 ? rows.slice(0, MAX_PARTS) : rows.slice(0, 5);
  const rest = rows.slice(shown.length);
  return [
    ...shown.map((row, index) => ({
      id: row.id,
      label: row.label,
      count: row.count,
      tone: SERIES[index] ?? ("neutral" as const),
    })),
    ...(rest.length
      ? [
          {
            id: "",
            label: intl.formatMessage(messages.others, { count: rest.length }),
            count: rest.reduce((sum, row) => sum + row.count, 0),
            tone: "neutral" as const,
          },
        ]
      : []),
  ];
}

/** One bar split into parts, with their names and counts below. A name filters the findings. */
export function QaSplitBar({
  parts,
  selectedId,
  onSelect,
}: {
  parts: readonly QaPart[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const intl = useIntl();
  const visible = parts.filter((part) => part.count > 0);
  const hasSelection = visible.some((part) => part.id === selectedId);
  return (
    <Rows spacing="1u">
      <div aria-hidden className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full">
        {visible.map((part) => (
          <span
            key={part.id}
            className={cn(
              "h-full min-w-1",
              PART_COLORS[part.tone],
              hasSelection && part.id !== selectedId && "opacity-35",
            )}
            style={{ flex: `${part.count} 1 0` }}
          />
        ))}
      </div>
      <Rows spacing="0">
        {parts.map((part) => {
          const line = (
            <Row tagName="span" spacing="1u" alignY="center">
              <span
                aria-hidden
                className={cn("size-2 shrink-0 rounded-full", PART_COLORS[part.tone])}
              />
              <Box tagName="span" flexSize="fill" minWidth="0">
                <Text tagName="span" size="xsmall" tone="content" lineClamp={1}>
                  {part.label}
                </Text>
              </Box>
              <Text tagName="span" size="xsmall" weight="medium" tone="content" numeric="tabular">
                {intl.formatNumber(part.count)}
              </Text>
            </Row>
          );
          return onSelect && part.id ? (
            <Button
              key={part.id}
              variant={part.id === selectedId ? "secondary" : "ghost"}
              size="xs"
              width="full"
              align="start"
              aria-pressed={part.id === selectedId}
              onClick={() => onSelect(part.id)}
              className="-mx-1.5 w-[calc(100%+0.75rem)] px-1.5 font-normal"
            >
              {line}
            </Button>
          ) : (
            <Box key={part.id} paddingY="0.5u">
              {line}
            </Box>
          );
        })}
      </Rows>
    </Rows>
  );
}

/** A white card on the colour wash: a title, an optional figure, and a graph. */
export function QaGraphCard({
  title,
  value,
  children,
}: {
  title: string;
  value?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border"
    >
      <Text size="xsmall" weight="medium" tone="subtle">
        {title}
      </Text>
      {value}
      {children}
    </section>
  );
}

export function QaGraphCards({ children }: { children: ReactNode }) {
  return (
    <Grid columns={{ base: 1, small: 2, extraLarge: 4 }} spacing="1.5u">
      {children}
    </Grid>
  );
}

/** Errors in red and warnings in amber, as large figures beside each other. */
export function QaSeverityFigures({
  errors,
  warnings,
  errorsNote,
  warningsNote,
}: {
  errors: number;
  warnings: number;
  errorsNote?: ReactNode;
  warningsNote?: ReactNode;
}) {
  const intl = useIntl();
  return (
    <Row spacing="3u" alignY="start">
      {(
        [
          [errors, "critical", WarningCircleIcon, qaOverviewMessages.errorsMetric, errorsNote],
          [warnings, "warn", WarningIcon, qaOverviewMessages.warningsMetric, warningsNote],
        ] as const
      ).map(([count, tone, Icon, label, note]) => (
        <Rows key={tone} spacing="0.25u" minWidth="0">
          <Text tagName="span" size="xlarge" weight="semibold" tone={tone} numeric="tabular">
            {intl.formatNumber(count)}
          </Text>
          <Text tagName="span" size="xsmall" weight="medium" tone="content">
            <Icon
              aria-hidden
              weight="fill"
              className={cn(
                "me-1 inline size-3.5 align-text-bottom",
                tone === "critical" ? "text-destructive" : "text-warning",
              )}
            />
            {intl.formatMessage(label)}
          </Text>
          {note}
        </Rows>
      ))}
    </Row>
  );
}

/** The three rows with most of something, as small bars on one scale. */
export function QaTopBars({
  rows,
  tone,
}: {
  rows: readonly { id: string; label: string; count: number }[];
  tone: "critical" | "warning" | "active";
}) {
  const intl = useIntl();
  const top = rows
    .filter((row) => row.count > 0)
    .toSorted((a, b) => b.count - a.count)
    .slice(0, 3);
  const max = top[0]?.count ?? 1;
  return (
    <Rows spacing="0.75u">
      {top.map((row) => (
        <Rows key={row.id} spacing="0.25u">
          <Row spacing="1u" alignX="spaceBetween">
            <Text tagName="span" size="xsmall" tone="content" lineClamp={1}>
              {row.label}
            </Text>
            <Text tagName="span" size="xsmall" weight="medium" tone="content" numeric="tabular">
              {intl.formatNumber(row.count)}
            </Text>
          </Row>
          <span aria-hidden className="block h-1.5 rounded-full bg-muted">
            <span
              className={cn("block h-full rounded-full", PART_COLORS[tone])}
              style={{ width: `${(row.count / max) * 100}%` }}
            />
          </span>
        </Rows>
      ))}
    </Rows>
  );
}
