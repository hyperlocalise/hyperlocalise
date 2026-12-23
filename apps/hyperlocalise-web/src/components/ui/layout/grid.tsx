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
export type ResponsiveGridColumns = { base: GridColumns } & Partial<
  Record<GridBreakpoint, GridColumns>
>;
export type GridAlign = keyof typeof justifyItemsClassNames;
export type GridAlignY = "stretch" | "start" | "center" | "end";

export type GridProps = LayoutProps & {
  columns: GridColumns | ResponsiveGridColumns;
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

function getColumnClasses(columns: GridProps["columns"]) {
  if (typeof columns === "number") {
    return columnsClassNames[columns];
  }

  return [
    columnsClassNames[columns.base],
    columns.small && responsiveColumnsClassNames.small[columns.small],
    columns.medium && responsiveColumnsClassNames.medium[columns.medium],
    columns.large && responsiveColumnsClassNames.large[columns.large],
    columns.extraLarge && responsiveColumnsClassNames.extraLarge[columns.extraLarge],
  ];
}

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
  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "grid",
    className: cn(
      "grid w-full min-w-0",
      getColumnClasses(columns),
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
