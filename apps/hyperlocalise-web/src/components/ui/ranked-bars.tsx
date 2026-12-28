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

import { cn } from "@/lib/primitives/cn";

import { CHART_FILLS, type ChartColor } from "./chart-color";

export type RankedBar = {
  key: string;
  label: ReactNode;
  value: number;
  /** The number at the end, already formatted. */
  valueLabel: ReactNode;
  /** A second number, such as its share. */
  detail?: ReactNode;
  /** Only when a color means something here, such as a match band. Blue when left out. */
  color?: ChartColor;
};

/**
 * Things compared by one number, a bar each, all from the same line. For the share of one whole that
 * is done or used, use `Meter`. When people also compare other columns, use `Table`.
 */
export function RankedBars({
  label,
  rows,
}: {
  /** What the list compares. */
  label: string;
  /** In the order to show them, usually the largest first. */
  rows: readonly RankedBar[];
}) {
  const highest = Math.max(0, ...rows.map((row) => row.value));
  const withDetail = rows.some((row) => row.detail !== undefined);
  return (
    // One grid, so that every bar starts at the same place and the numbers line up.
    <ul
      data-slot="ranked-bars"
      aria-label={label}
      className={cn(
        "grid gap-x-3 gap-y-2 text-sm",
        withDetail
          ? "grid-cols-[fit-content(45%)_minmax(2rem,1fr)_auto_auto]"
          : "grid-cols-[fit-content(45%)_minmax(2rem,1fr)_auto]",
      )}
    >
      {rows.map((row) => (
        <li key={row.key} className="col-span-full grid grid-cols-subgrid items-center">
          <span className="min-w-0 truncate">{row.label}</span>
          <span aria-hidden className="h-2">
            <span
              data-color={row.color ?? "blue"}
              className={cn(
                "block h-full min-w-0.5 rounded-e-sm",
                CHART_FILLS[row.color ?? "blue"],
                row.value > 0 || "invisible",
              )}
              style={{ width: `${highest > 0 ? (row.value / highest) * 100 : 0}%` }}
            />
          </span>
          <span className="text-end font-medium tabular-nums">{row.valueLabel}</span>
          {withDetail ? (
            <span className="text-end text-xs text-muted-foreground tabular-nums">
              {row.detail}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
