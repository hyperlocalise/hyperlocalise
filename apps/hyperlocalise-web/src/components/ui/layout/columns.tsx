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
  COLUMNS_GAP_CUSTOM_PROPERTY,
  justifyContentClassNames,
  layoutTextClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";

export type ColumnsAlign = keyof typeof justifyContentClassNames;
export type ColumnsAlignY = keyof typeof alignItemsClassNames;
export type ColumnsHeight = "unset" | "full";
export type ColumnsCollapseBelow = LayoutBreakpoint;

export type ColumnsProps = LayoutProps & {
  spacing: LayoutSpace;
  /** @deprecated Use alignX. */
  align?: ColumnsAlign;
  alignX?: ColumnsAlign;
  alignY?: ColumnsAlignY;
  height?: ColumnsHeight;
  reversed?: boolean;
  collapseBelow?: ColumnsCollapseBelow;
};

const heightClassNames = {
  unset: undefined,
  full: "h-full",
} as const;

const collapseBelowClassNames = {
  small:
    "max-sm:flex-col max-sm:[&>[data-slot=column]]:w-full max-sm:[&>[data-slot=column]]:flex-none max-sm:[&>[data-slot=column]]:basis-auto",
  medium:
    "max-md:flex-col max-md:[&>[data-slot=column]]:w-full max-md:[&>[data-slot=column]]:flex-none max-md:[&>[data-slot=column]]:basis-auto",
  large:
    "max-lg:flex-col max-lg:[&>[data-slot=column]]:w-full max-lg:[&>[data-slot=column]]:flex-none max-lg:[&>[data-slot=column]]:basis-auto",
} as const;

/**
 * Parts of a page or panel side by side, each in a `Column` with its width. For a few controls on one
 * line, use `Row`.
 */
function Columns({
  spacing,
  align = "start",
  alignX,
  alignY = "stretch",
  height = "unset",
  reversed = false,
  collapseBelow,
  tagName = "div",
  ...props
}: ColumnsProps) {
  // One layout unit is two steps on Tailwind’s spacing scale.
  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "columns",
    className: cn(
      "flex w-full min-w-0 gap-(--layout-columns-gap)",
      reversed ? "flex-row-reverse" : "flex-row",
      justifyContentClassNames[alignX ?? align],
      alignItemsClassNames[alignY],
      heightClassNames[height],
      collapseBelow ? collapseBelowClassNames[collapseBelow] : undefined,
      layoutTextClassNames(props),
    ),
    style: {
      [COLUMNS_GAP_CUSTOM_PROPERTY]: `calc(var(--spacing) * ${Number.parseFloat(spacing) * 2})`,
    } as React.CSSProperties,
  });
}

export { Columns };
