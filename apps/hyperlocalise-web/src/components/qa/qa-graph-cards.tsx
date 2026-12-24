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

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Meter, MeterSwatch, type MeterTone } from "@/components/ui/meter";
import { StatGroupSkeleton } from "@/components/ui/stat";
import { Text } from "@/components/ui/typography";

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
    <Box
      tagName="section"
      position="relative"
      overflow="hidden"
      borderRadius="large"
      border="standard"
      padding="1.5u"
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
          <Box entrance="fade">{children}</Box>
        )}
      </Box>
    </Box>
  );
}

export type QaPart = { id: string; label: string; count: number; tone: MeterTone };

/** One bar split into parts, with their names and counts below. */
export function QaSplitBar({ parts }: { parts: readonly QaPart[] }) {
  const intl = useIntl();
  return (
    <Rows spacing="1u">
      <Meter
        size="large"
        segments={parts.map((part) => ({ value: part.count, tone: part.tone }))}
        max={parts.reduce((sum, part) => sum + part.count, 0)}
      />
      <Rows spacing="1u">
        {parts.map((part) => (
          <Row key={part.id} tagName="span" spacing="1u" alignY="center">
            <MeterSwatch tone={part.tone} />
            <Box tagName="span" flexSize="fill" minWidth="0">
              <Text tagName="span" size="xsmall" tone="content" lineClamp={1}>
                {part.label}
              </Text>
            </Box>
            <Text tagName="span" size="xsmall" weight="medium" tone="content" numeric="tabular">
              {intl.formatNumber(part.count)}
            </Text>
          </Row>
        ))}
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
  tone: "critical" | "warning" | "primary";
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
          <Meter segments={[{ value: row.count, tone }]} max={max} size="small" />
        </Rows>
      ))}
    </Rows>
  );
}
