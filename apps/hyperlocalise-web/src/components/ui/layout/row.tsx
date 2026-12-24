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
  type LayoutBreakpoint,
  type LayoutProps,
  type LayoutSpace,
  alignItemsClassNames,
  collapseBelowClassNames,
  gapClassNames,
  gapYClassNames,
  justifyContentClassNames,
  layoutTextClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";

export type RowAlign = keyof typeof justifyContentClassNames;
export type RowAlignY = keyof typeof alignItemsClassNames;

export type RowProps = LayoutProps & {
  spacing: LayoutSpace;
  /** Space between wrapped lines, when it differs from the space between items. */
  spacingY?: LayoutSpace;
  /** @deprecated Use alignX. */
  align?: RowAlign;
  alignX?: RowAlign;
  wrap?: "nowrap" | "wrap";
  /**
   * A wrapping Row keeps each child inside its width and lets the child's text wrap. Set to
   * `false` when children truncate or already handle long text.
   */
  constrainChildren?: boolean;
  /** `auto` sizes the Row like any other element, for a Row inside another flex group. */
  width?: "full" | "content" | "auto";
  /** `0` lets a Row with `width="auto"` shrink, so its content can truncate. */
  minWidth?: "0";
  alignY?: RowAlignY;
  /** Stack the children vertically below this breakpoint. */
  collapseBelow?: LayoutBreakpoint;
  /** Moves the Row to the end of the flex row around it. */
  pushToEnd?: boolean;
};

// A stacked Row is one column. Wrapping would let it grow as wide as its widest child.
const stackedNowrapClassNames = {
  small: "max-sm:flex-nowrap",
  medium: "max-md:flex-nowrap",
  large: "max-lg:flex-nowrap",
} as const satisfies Record<LayoutBreakpoint, string>;

const widthClassNames = {
  full: "w-full min-w-0 max-w-full",
  content: "w-fit min-w-0 max-w-full",
  auto: undefined,
} as const;

/** Things side by side, with an even gap. For parts with set widths, use `Columns`. */
function Row({
  spacing,
  spacingY,
  align = "start",
  alignX,
  alignY = "stretch",
  wrap = "nowrap",
  constrainChildren = true,
  width = "full",
  minWidth,
  collapseBelow,
  pushToEnd,
  tagName = "div",
  ...props
}: RowProps) {
  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "row",
    className: cn(
      "flex",
      widthClassNames[width],
      minWidth === "0" && "min-w-0",
      wrap === "wrap" ? "flex-wrap" : "flex-nowrap",
      wrap === "wrap" && constrainChildren
        ? "[&>*]:min-w-0 [&>*]:max-w-full [&>*]:whitespace-normal [&>*]:[overflow-wrap:anywhere]"
        : undefined,
      gapClassNames[spacing],
      spacingY && gapYClassNames[spacingY],
      justifyContentClassNames[alignX ?? align],
      alignItemsClassNames[alignY],
      collapseBelow ? collapseBelowClassNames[collapseBelow] : undefined,
      collapseBelow ? stackedNowrapClassNames[collapseBelow] : undefined,
      pushToEnd && "ms-auto",
      layoutTextClassNames(props),
    ),
  });
}

export { Row };
