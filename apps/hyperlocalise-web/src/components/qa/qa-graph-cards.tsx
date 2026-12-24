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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Meter } from "@/components/ui/meter";
import { StatGroupSkeleton } from "@/components/ui/stat";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { qaOverviewMessages } from "./qa-overview.messages";

const QA_MESH_SRC = "/images/mesh/mesh-gradient-1784864145512.jpg";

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
        {isLoading ? (
          <StatGroupSkeleton variant="cards" charts count={4} />
        ) : (
          <div className="fade-in-on-mount">{children}</div>
        )}
      </Box>
    </section>
  );
}

type PartTone = "critical" | "warning" | "positive" | "neutral" | "active";

const PART_COLORS: Record<PartTone, string> = {
  critical: "bg-destructive-solid",
  warning: "bg-warning-solid",
  positive: "bg-success-solid",
  active: "bg-primary-solid",
  neutral: "bg-muted-foreground/30",
};

export type QaPart = { id: string; label: string; count: number; tone: PartTone };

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
              "h-full min-w-1 transition-[flex-grow] duration-progress ease-out-quint motion-reduce:transition-none",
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
          <Meter
            segments={[{ value: row.count, tone: tone === "active" ? "primary" : tone }]}
            max={max}
            size="small"
          />
        </Rows>
      ))}
    </Rows>
  );
}
