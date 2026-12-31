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
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { loadingShapesMessages as messages } from "./loading-shapes.messages";
import { Skeleton, type SkeletonLength } from "./skeleton";
import { VisuallyHidden } from "./visually-hidden";

type LoadingShapeProps = {
  /**
   * What is loading, such as "Loading members…". Only screen readers say it.
   * `null` when something around it says it already.
   */
  label?: ReactNode;
};

/** Says what is loading once, and stays unseen for a moment so that a fast load never flashes. */
function LoadingGroup({
  label = <FormattedMessage {...messages.fallback} />,
  className,
  children,
}: LoadingShapeProps & { className: string; children: ReactNode }) {
  return (
    <div
      role={label === null ? undefined : "status"}
      data-slot="loading"
      className={cn("w-full animate-skeleton-reveal", className)}
    >
      {label === null ? null : <VisuallyHidden>{label}</VisuallyHidden>}
      {children}
    </div>
  );
}

function times<T>(count: number, render: (index: number) => T) {
  return Array.from({ length: count }, (_, index) => render(index));
}

// Uneven lengths read as words. A column of equal bars reads as a table.
const TEXT_WIDTHS: SkeletonLength[] = ["full", "11/12", "3/4", "5/6"];
const NAME_WIDTHS: SkeletonLength[] = ["1/2", "1/3", "5/12", "1/4"];

const lineClassNames = { small: "h-5", xsmall: "h-4" } as const;

/** Lines of text that load: a guide, a description, a comment. */
export function LoadingText({
  label,
  lines = 3,
  size = "small",
}: LoadingShapeProps & {
  lines?: number;
  /** The size of the text that comes. */
  size?: keyof typeof lineClassNames;
}) {
  return (
    <LoadingGroup label={label} className="flex flex-col">
      {times(lines, (index) => (
        <div key={index} className={cn("flex items-center", lineClassNames[size])}>
          <Skeleton
            shape="round"
            height={size === "small" ? 3 : 2.5}
            width={
              lines > 1 && index === lines - 1 ? "2/5" : TEXT_WIDTHS[index % TEXT_WIDTHS.length]
            }
          />
        </div>
      ))}
    </LoadingGroup>
  );
}

const rowClassNames = {
  /** A menu or a list of ticks. */
  compact: "h-8 px-2",
  /** One line in a list. */
  "one-line": "h-9 px-3",
  /** A name with a line under it. */
  "two-lines": "h-14 px-3",
} as const;

/** Rows of a list, a menu or a tree that load. For a `GroupedTable`, set `loadingRows` instead. */
export function LoadingRows({
  label,
  rows = 3,
  density = "one-line",
  icon = false,
  value = false,
  flush = false,
  frame = "none",
}: LoadingShapeProps & {
  /** As many as last time (`useLoadingRows`), or as many as there usually are. */
  rows?: number;
  density?: keyof typeof rowClassNames;
  /** The rows start with an icon, a tick or a face. */
  icon?: boolean;
  /** The rows end with a value or a button. */
  value?: boolean;
  /** The rows start at the edge of what they are in. */
  flush?: boolean;
  /** `outline` when the list has a border of its own. */
  frame?: "none" | "outline";
}) {
  return (
    <LoadingGroup
      label={label}
      className={cn(
        "flex flex-col",
        density !== "compact" && "divide-y divide-border-faint",
        frame === "outline" && "overflow-hidden rounded-lg border border-border",
      )}
    >
      {times(rows, (index) => (
        <div
          key={index}
          className={cn("flex items-center gap-2.5", rowClassNames[density], flush && "px-0")}
        >
          {icon ? (
            <Skeleton
              shape={density === "two-lines" ? "round" : "tile"}
              size={density === "two-lines" ? 7 : 4}
              fixed
            />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton shape="round" height={3} width={NAME_WIDTHS[index % NAME_WIDTHS.length]} />
            {density === "two-lines" ? (
              <Skeleton
                shape="round"
                height={2.5}
                width={TEXT_WIDTHS[(index + 2) % 4]}
                maxWidth={80}
              />
            ) : null}
          </div>
          {value ? <Skeleton shape="round" height={3} width={16} fixed /> : null}
        </div>
      ))}
    </LoadingGroup>
  );
}

/** Labels with their fields that load: a form, a settings section. */
export function LoadingFields({
  label,
  fields = 3,
  tall = false,
}: LoadingShapeProps & {
  fields?: number;
  /** The fields hold whole sentences. */
  tall?: boolean;
}) {
  return (
    <LoadingGroup label={label} className="flex flex-col gap-4">
      {times(fields, (index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton shape="round" height={3} width={index % 2 === 0 ? 24 : 32} />
          <Skeleton shape="control" height={tall ? 20 : 9} width="full" />
        </div>
      ))}
    </LoadingGroup>
  );
}

/**
 * One value that loads inside a line: a count, the name in a button, a row of a menu. It is as tall
 * as the text around it, and the label is the text's stand-in for screen readers.
 */
export function LoadingValue({
  label = <FormattedMessage {...messages.fallback} />,
  width = "md",
}: LoadingShapeProps & { width?: keyof typeof valueClassNames }) {
  return (
    <span data-slot="loading" className="inline-flex h-[1lh] max-w-full items-center align-bottom">
      <VisuallyHidden>{label}</VisuallyHidden>
      <span
        aria-hidden="true"
        data-slot="skeleton"
        className={cn(
          "h-[0.75em] max-w-full animate-pulse rounded-full bg-skeleton",
          valueClassNames[width],
        )}
      />
    </span>
  );
}

const valueClassNames = { sm: "w-12", md: "w-24", lg: "w-40" } as const;
