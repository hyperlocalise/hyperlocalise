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
  justifyContentClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";

export type RowAlign = keyof typeof justifyContentClassNames;
export type RowAlignY = keyof typeof alignItemsClassNames;

export type RowProps = LayoutProps & {
  spacing: LayoutSpace;
  /** @deprecated Use alignX. */
  align?: RowAlign;
  alignX?: RowAlign;
  wrap?: "nowrap" | "wrap";
  width?: "full" | "content";
  alignY?: RowAlignY;
  /** Stack the children vertically below this breakpoint. */
  collapseBelow?: LayoutBreakpoint;
};

function Row({
  spacing,
  align = "start",
  alignX,
  alignY = "stretch",
  wrap = "nowrap",
  width = "full",
  collapseBelow,
  tagName = "div",
  ...props
}: RowProps) {
  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "row",
    className: cn(
      "flex min-w-0 max-w-full",
      width === "full" ? "w-full" : "w-fit",
      wrap === "wrap"
        ? "flex-wrap [&>*]:min-w-0 [&>*]:max-w-full [&>*]:whitespace-normal [&>*]:[overflow-wrap:anywhere]"
        : "flex-nowrap",
      gapClassNames[spacing],
      justifyContentClassNames[alignX ?? align],
      alignItemsClassNames[alignY],
      collapseBelow ? collapseBelowClassNames[collapseBelow] : undefined,
    ),
  });
}

export { Row };
