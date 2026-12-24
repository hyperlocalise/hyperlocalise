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
import * as React from "react";

import { cn } from "@/lib/primitives/cn";
import {
  type LayoutProps,
  type LayoutBreakpoint,
  type LayoutSpace,
  alignItemsClassNames,
  gapClassNames,
  gapXClassNames,
  gapYClassNames,
  justifyItemsClassNames,
  layoutTextClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";

export type GridColumns = 1 | 2 | 3 | 4 | 5 | 6;
type GridBreakpoint = LayoutBreakpoint | "extraLarge";
type GridLength = `${number}rem` | `${number}px` | `${number}%`;
type GridShare = `${number}fr`;
/**
 * The width of one column. `fill` takes the space that is left, `2fr` two shares of it, `auto` fits
 * the content. Shares can shrink below their content, so long text wraps or truncates. Give `min`
 * and `max` for a column that must not get narrower or wider than a length.
 */
export type GridTrack =
  | "auto"
  | "fill"
  | GridLength
  | GridShare
  | { min: GridLength | "0"; max: GridLength | GridShare };
export type GridTemplate = readonly [GridTrack, ...GridTrack[]];
type GridColumnsValue = GridColumns | GridTemplate;
export type ResponsiveGridColumns = { base: GridColumnsValue } & Partial<
  Record<GridBreakpoint, GridColumnsValue>
>;
export type GridAlign = keyof typeof justifyItemsClassNames;
export type GridAlignY = "stretch" | "start" | "center" | "end";

export type GridProps = LayoutProps & {
  /** A number of equal columns, or a list of column widths such as `["fill", "20rem"]`. */
  columns: GridColumnsValue | ResponsiveGridColumns;
  spacing?: LayoutSpace;
  spacingX?: LayoutSpace;
  spacingY?: LayoutSpace;
  alignX?: GridAlign;
  alignY?: GridAlignY;
};

const columnsClassNames = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
} as const;

const responsiveColumnsClassNames = {
  small: {
    1: "sm:grid-cols-1",
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-3",
    4: "sm:grid-cols-4",
    5: "sm:grid-cols-5",
    6: "sm:grid-cols-6",
  },
  medium: {
    1: "md:grid-cols-1",
    2: "md:grid-cols-2",
    3: "md:grid-cols-3",
    4: "md:grid-cols-4",
    5: "md:grid-cols-5",
    6: "md:grid-cols-6",
  },
  large: {
    1: "lg:grid-cols-1",
    2: "lg:grid-cols-2",
    3: "lg:grid-cols-3",
    4: "lg:grid-cols-4",
    5: "lg:grid-cols-5",
    6: "lg:grid-cols-6",
  },
  extraLarge: {
    1: "xl:grid-cols-1",
    2: "xl:grid-cols-2",
    3: "xl:grid-cols-3",
    4: "xl:grid-cols-4",
    5: "xl:grid-cols-5",
    6: "xl:grid-cols-6",
  },
} as const satisfies Record<GridBreakpoint, Record<GridColumns, string>>;

/** Column widths go through a CSS variable per breakpoint, because Tailwind can't see runtime values. */
const templateColumns = {
  base: { className: "grid-cols-(--grid-columns)", variable: "--grid-columns" },
  small: { className: "sm:grid-cols-(--grid-columns-small)", variable: "--grid-columns-small" },
  medium: { className: "md:grid-cols-(--grid-columns-medium)", variable: "--grid-columns-medium" },
  large: { className: "lg:grid-cols-(--grid-columns-large)", variable: "--grid-columns-large" },
  extraLarge: {
    className: "xl:grid-cols-(--grid-columns-extra-large)",
    variable: "--grid-columns-extra-large",
  },
} as const satisfies Record<
  "base" | GridBreakpoint,
  { className: string; variable: `--${string}` }
>;

const GRID_BREAKPOINTS = ["base", "small", "medium", "large", "extraLarge"] as const;

function isTemplate(columns: GridProps["columns"]): columns is GridTemplate {
  return Array.isArray(columns);
}

function trackSize(track: GridTrack) {
  if (track === "fill") return "minmax(0,1fr)";
  if (typeof track === "object") return `minmax(${track.min},${track.max})`;
  return track.endsWith("fr") ? `minmax(0,${track})` : track;
}

function getColumnStyles(columns: GridProps["columns"]) {
  const responsive: ResponsiveGridColumns =
    typeof columns === "number" || isTemplate(columns) ? { base: columns } : columns;
  const classNames: string[] = [];
  const variables: Record<`--${string}`, string> = {};

  for (const breakpoint of GRID_BREAKPOINTS) {
    const value = responsive[breakpoint];
    if (value === undefined) continue;
    if (typeof value === "number") {
      classNames.push(
        breakpoint === "base"
          ? columnsClassNames[value]
          : responsiveColumnsClassNames[breakpoint][value],
      );
    } else {
      const { className, variable } = templateColumns[breakpoint];
      classNames.push(className);
      variables[variable] = value.map(trackSize).join(" ");
    }
  }

  return {
    className: classNames.join(" "),
    style: Object.keys(variables).length > 0 ? variables : undefined,
  };
}

/** Things in rows and columns that line up both ways. For data with headings, use `Table`. */
function Grid({
  columns,
  spacing,
  spacingX,
  spacingY,
  alignX = "stretch",
  alignY = "stretch",
  tagName = "div",
  ...props
}: GridProps) {
  const columnStyles = getColumnStyles(columns);

  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "grid",
    ...(columnStyles.style && { style: columnStyles.style }),
    className: cn(
      "grid w-full min-w-0",
      columnStyles.className,
      spacing ? gapClassNames[spacing] : undefined,
      spacingX ? gapXClassNames[spacingX] : undefined,
      spacingY ? gapYClassNames[spacingY] : undefined,
      justifyItemsClassNames[alignX],
      alignItemsClassNames[alignY],
      layoutTextClassNames(props),
    ),
  });
}

export { Grid };
