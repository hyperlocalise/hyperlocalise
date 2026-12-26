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
"use client";

import { NoValue } from "@/components/ui/no-value";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type BandCounts,
  MATCH_BUCKETS,
  type MatchBucket,
} from "@/packages/reports/measuring-work/match-bands";

import { bandLabel, formatCount } from "./report-format";
import { reportSectionMessages } from "./report-section.messages";

export type BandTableColumn<Row> = {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Numbers are right-aligned. */
  numeric?: boolean;
  muted?: boolean;
};

/** Bands shown only when some work has them: "not matched", and in context for memories with keys. */
const OCCASIONAL_BANDS: ReadonlySet<MatchBucket> = new Set(["unavailable", "101"]);

/**
 * The bands shown as columns: all but the occasional ones, which appear only when some work has
 * them.
 */
export function visibleBands(
  totals: BandCounts,
  rows: { bands: BandCounts }[] = [],
): MatchBucket[] {
  return MATCH_BUCKETS.filter(
    (bucket) =>
      !OCCASIONAL_BANDS.has(bucket) ||
      (totals[bucket] ?? 0) > 0 ||
      rows.some((row) => (row.bands[bucket] ?? 0) > 0),
  );
}

/**
 * Units by match band, one column per band, with leading columns that say what each row is
 * (project, task, language) and trailing ones that add to it (total, cost).
 */
export function MatchBandTable<Row extends { bands: BandCounts }>({
  label,
  rows,
  rowKey,
  leading,
  trailing,
  totals,
  bands,
  beforeRows,
}: {
  label: string;
  rows: Row[];
  rowKey: (row: Row) => string;
  leading: BandTableColumn<Row>[];
  trailing: BandTableColumn<Row>[];
  /** The total row: band totals and one cell per trailing column. */
  totals?: { bands: BandCounts; trailing: ReactNode[] };
  bands: MatchBucket[];
  /** A row above the data, such as the share of each band a rate card pays. */
  beforeRows?: { label: string; bands: Partial<Record<MatchBucket, ReactNode>> };
}) {
  const intl = useIntl();
  // A label that spans these columns would slide away on phones, where only the first one stays.
  const restOfLeading = leading.length > 1 ? <TableCell colSpan={leading.length - 1} /> : null;
  return (
    <Table stickyFirstColumn density="compact" rowHover aria-label={label}>
      <TableHeader>
        <TableRow>
          {leading.map((column) => (
            <TableHead key={column.key}>{column.header}</TableHead>
          ))}
          {bands.map((bucket) => (
            <TableHead key={bucket} numeric>
              {bandLabel(intl, bucket)}
            </TableHead>
          ))}
          {trailing.map((column) => (
            <TableHead key={column.key} numeric={column.numeric}>
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {beforeRows ? (
          <TableRow>
            <TableCell tone="subtle">{beforeRows.label}</TableCell>
            {restOfLeading}
            {bands.map((bucket) => (
              <TableCell key={bucket} numeric tone="subtle">
                {beforeRows.bands[bucket] ?? <NoValue />}
              </TableCell>
            ))}
            {trailing.map((column) => (
              <TableCell key={column.key} />
            ))}
          </TableRow>
        ) : null}
        {rows.map((row) => (
          <TableRow key={rowKey(row)}>
            {leading.map((column) => (
              <TableCell
                key={column.key}
                numeric={column.numeric}
                tone={column.muted ? "subtle" : undefined}
              >
                {column.cell(row)}
              </TableCell>
            ))}
            {bands.map((bucket) => (
              <TableCell key={bucket} numeric>
                {formatCount(intl, row.bands[bucket] ?? 0)}
              </TableCell>
            ))}
            {trailing.map((column) => (
              <TableCell
                key={column.key}
                numeric={column.numeric}
                tone={column.muted ? "subtle" : undefined}
              >
                {column.cell(row)}
              </TableCell>
            ))}
          </TableRow>
        ))}
        {totals ? (
          <TableRow weight="medium">
            <TableCell>{intl.formatMessage(reportSectionMessages.total)}</TableCell>
            {restOfLeading}
            {bands.map((bucket) => (
              <TableCell key={bucket} numeric>
                {formatCount(intl, totals.bands[bucket] ?? 0)}
              </TableCell>
            ))}
            {trailing.map((column, index) => (
              <TableCell key={column.key} numeric={column.numeric}>
                {totals.trailing[index] ?? null}
              </TableCell>
            ))}
          </TableRow>
        ) : null}
      </TableBody>
    </Table>
  );
}
