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
import { ProblemIcon } from "@/components/ui/app-icons";
import { useState, type ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Meter, type MeterSegment } from "@/components/ui/meter";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { LanguageFlag } from "@/components/ui/language";

import { qaBreakdownMessages as messages } from "./qa-breakdown.messages";
import { qaMessages as m } from "./qa.messages";

const MAX_ROWS = 8;
/** Keeps a language code in one piece when its name wraps. */
const NON_BREAKING_HYPHEN = "\u2011";

export type QaBreakdownRow = {
  id: string;
  label: string;
  /** A language code after the name. It stays in one piece when the name wraps. */
  code?: string;
  count: number;
  /** Red or amber when the row is one severity. */
  tone?: "critical" | "warning";
  /** Splits the row's count when the data has it. */
  severity?: { errors: number; warnings: number };
};

/** The column beside the findings. It hides where the findings need the whole width. */
export function QaBreakdownRail({ note, children }: { note?: boolean; children: ReactNode }) {
  const intl = useIntl();
  return (
    // Stays beside a long list, and scrolls by itself when it is taller than the page.
    <Box
      tagName="aside"
      position="sticky"
      overflow="scrollY"
      hideBelow="large"
      minWidth="0"
      aria-label={intl.formatMessage(messages.label)}
    >
      <Rows spacing="3u">
        {children}
        {note ? (
          <Box paddingX="1.5u">
            <Text size="small" tone="subtle">
              {intl.formatMessage(messages.countsNote)}
            </Text>
          </Box>
        ) : null}
      </Rows>
    </Box>
  );
}

/** One section of the column, such as the trend chart. */
export function QaBreakdownSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Rows tagName="section" aria-label={title} spacing="1u" minWidth="0">
      <Box paddingX="1.5u">
        <Title typographyRole="label-title" tagName="h2">
          {title}
        </Title>
      </Box>
      {children}
    </Rows>
  );
}

/** Counts per check, language or project, largest first. A row filters the findings by itself. */
export function QaBreakdown({
  title,
  rows,
  selectedId,
  onSelect,
}: {
  title: string;
  rows: readonly QaBreakdownRow[];
  selectedId?: string;
  /** Rows filter the findings when set; without it the section is read-only. */
  onSelect?: (id: string) => void;
}) {
  const intl = useIntl();
  const [showAll, setShowAll] = useState(false);
  if (!rows.length) return null;
  const max = Math.max(...rows.map((row) => row.count));
  const shown = showAll
    ? rows
    : rows.filter((row, index) => index < MAX_ROWS || row.id === selectedId);
  return (
    <QaBreakdownSection title={title}>
      <List spacing="0">
        {shown.map((row) => {
          const selected = row.id === selectedId;
          const content = <BreakdownRowContent row={row} max={max} />;
          return (
            <ListItem key={row.id}>
              {onSelect ? (
                <Button
                  variant="quiet"
                  size="sm"
                  tone="content"
                  width="full"
                  align="start"
                  aria-pressed={selected}
                  // The same blue as the selected view above the list.
                  data-active={selected ? "" : undefined}
                  onClick={() => onSelect(row.id)}
                  weight="regular"
                  height="content"
                >
                  {content}
                </Button>
              ) : (
                <Box paddingX="1.5u" paddingY="0.5u">
                  {content}
                </Box>
              )}
            </ListItem>
          );
        })}
      </List>
      {rows.length > MAX_ROWS ? (
        <Button
          variant="quiet"
          size="xs"
          width="content"
          aria-expanded={showAll}
          onClick={() => setShowAll((current) => !current)}
        >
          {showAll
            ? intl.formatMessage(messages.showFewer)
            : intl.formatMessage(messages.showAll, { count: rows.length })}
        </Button>
      ) : null}
    </QaBreakdownSection>
  );
}

function BreakdownRowContent({ row, max }: { row: QaBreakdownRow; max: number }) {
  const intl = useIntl();
  const segments: MeterSegment[] = row.severity
    ? [
        { value: row.severity.errors, tone: "critical" },
        { value: row.severity.warnings, tone: "warning" },
      ]
    : [{ value: row.count, tone: row.tone ?? "neutral" }];
  return (
    <Box tagName="span" flexSize="fill" minWidth="0">
      <Rows tagName="span" spacing="0.5u">
        <Row tagName="span" spacing="1u" alignY="start" alignX="spaceBetween">
          <Text tagName="span" size="small" breakBehavior="anywhere" lineClamp={3}>
            {row.code ? (
              <>
                <LanguageFlag locale={row.code} />{" "}
              </>
            ) : null}
            {row.label}
            {row.code ? ` (${row.code.replaceAll("-", NON_BREAKING_HYPHEN)})` : null}
          </Text>
          {row.severity ? null : (
            <Box tagName="span" flexSize="fixed">
              <Text tagName="span" size="small" weight="medium" numeric="tabular">
                {intl.formatNumber(row.count)}
              </Text>
            </Box>
          )}
        </Row>
        {row.severity ? (
          <Row tagName="span" spacing="1.5u">
            {row.severity.errors > 0 ? (
              <Text tagName="span" size="small" weight="medium" tone="critical" numeric="tabular">
                <VisuallyHidden>{intl.formatMessage(m.errorsFilter)} </VisuallyHidden>
                <ProblemIcon aria-hidden weight="fill" className="me-1 inline size-3.5" />
                {intl.formatNumber(row.severity.errors)}
              </Text>
            ) : null}
            {row.severity.warnings > 0 ? (
              <Text tagName="span" size="small" weight="medium" tone="warn" numeric="tabular">
                <VisuallyHidden>{intl.formatMessage(m.warningsFilter)} </VisuallyHidden>
                <WarningIcon aria-hidden weight="fill" className="me-1 inline size-3.5" />
                {intl.formatNumber(row.severity.warnings)}
              </Text>
            ) : null}
          </Row>
        ) : null}
        <Meter segments={segments} max={max} size="small" />
      </Rows>
    </Box>
  );
}
