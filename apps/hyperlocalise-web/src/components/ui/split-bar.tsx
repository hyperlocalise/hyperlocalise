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
import { ChartSwatch } from "./chart-plot";

export type SplitBarPart = {
  key: string;
  label: ReactNode;
  value: number;
  /** The number beside the name, already formatted. */
  valueLabel: ReactNode;
  /** `empty` for what is left over, such as people who see no version. */
  color: ChartColor | "empty";
};

/**
 * One whole split into named parts, with a legend. For how much of something is done or used, and
 * for parts that are a status, use `Meter`.
 */
export function SplitBar({
  label,
  parts,
}: {
  /** What is split. */
  label: string;
  parts: readonly SplitBarPart[];
}) {
  return (
    <div data-slot="split-bar" className="flex flex-col gap-2">
      <div aria-hidden className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full">
        {parts
          .filter((part) => part.value > 0)
          .map((part) => (
            <span
              key={part.key}
              data-color={part.color}
              className={cn(
                "h-full min-w-0.5 basis-0",
                part.color === "empty" ? "bg-muted" : CHART_FILLS[part.color],
              )}
              style={{ flexGrow: part.value }}
            />
          ))}
      </div>
      <ul aria-label={label} className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
        {parts.map((part) => (
          <li key={part.key} className="inline-flex max-w-full min-w-0 items-center gap-1.5">
            {part.color === "empty" ? (
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-[3px] bg-muted ring-1 ring-border ring-inset"
              />
            ) : (
              <ChartSwatch color={part.color} />
            )}
            <span className="min-w-0 truncate">{part.label}</span>
            <span className="font-medium tabular-nums">{part.valueLabel}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
