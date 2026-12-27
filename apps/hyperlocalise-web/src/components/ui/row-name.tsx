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
import { WarningCircleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";

import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

import { useTableRowSize } from "./use-table-layout";

/**
 * What names a row in a list: its picture, its name, and a second line. In compact rows the second
 * line goes beside the name, so nothing is left out. On phones, and outside a list, it is below.
 */
export function RowName({
  leading,
  name,
  mark,
  detail,
}: {
  /** A tile or an avatar. */
  leading?: ReactNode;
  /** Usually a link. */
  name: ReactNode;
  /** Beside the name, such as "Added" or an Urgent badge. It is never cut off. */
  mark?: ReactNode;
  /** One line of text. */
  detail?: ReactNode;
}) {
  const isCompact = useTableRowSize() === "compact";
  const hasDetail = detail !== null && detail !== undefined && detail !== false && detail !== "";
  return (
    <div data-slot="row-name" className="flex max-w-full min-w-0 items-center gap-2">
      {leading}
      <div className={cn("min-w-0", isCompact && "sm:flex sm:items-center sm:gap-2")}>
        <div className="flex min-w-0 items-center gap-2">
          {/* Its own direction, or a name in another script is cut off at its start. */}
          <div
            dir="auto"
            lang=""
            className="min-w-0 truncate font-medium text-foreground [&_a]:underline-offset-2 [&_a:hover]:underline"
          >
            {name}
          </div>
          {mark ? <div className="shrink-0">{mark}</div> : null}
        </div>
        {hasDetail ? (
          <div
            className={cn(
              "truncate text-xs font-normal text-muted-foreground",
              // The name keeps its room. What is left goes to the second line.
              isCompact ? "max-sm:mt-0.5 sm:min-w-0 sm:shrink-[9999]" : "mt-0.5",
            )}
          >
            {detail}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** What is wrong with a row, as the `detail` of its `RowName`. All of it shows on hover. */
export function RowProblem({
  tone = "critical",
  children,
}: {
  /** `warning` is for a row that still works. */
  tone?: "critical" | "warning";
  children: ReactNode;
}) {
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={
          <span
            className="flex min-w-0 items-center gap-1 text-foreground"
            data-slot="row-problem"
          />
        }
      >
        <WarningCircleIcon
          aria-hidden
          weight="fill"
          className={cn(
            "size-3.5 shrink-0",
            tone === "critical" ? "text-destructive" : "text-warning",
          )}
        />
        <span className={cn("truncate", tone === "critical" && "text-destructive")}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{children}</TooltipContent>
    </Tooltip>
  );
}
