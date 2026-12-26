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
  type LayoutSpace,
  alignItemsClassNames,
  gapClassNames,
  layoutTextClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";

export type RowsAlign = "start" | "center" | "end" | "stretch";

export type RowsProps = LayoutProps & {
  spacing: LayoutSpace;
  /** @deprecated Use alignX. */
  align?: RowsAlign;
  alignX?: RowsAlign;
  /** `0` lets the stack shrink inside a flex or grid parent, so its content can truncate. */
  minWidth?: "0";
  /**
   * Draws a line between the children. Give them their own padding, and the stack no spacing.
   * `faint` is for rows inside another bordered area.
   */
  dividers?: boolean | "faint";
};

/** Things in a stack, with an even gap. For things people read as a list, use `List`. */
function Rows({
  spacing,
  align = "stretch",
  alignX,
  minWidth,
  dividers,
  tagName = "div",
  ...props
}: RowsProps) {
  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "rows",
    className: cn(
      "flex flex-col",
      minWidth === "0" && "min-w-0",
      dividers && "divide-y",
      dividers && (dividers === "faint" ? "divide-border-faint" : "divide-border"),
      gapClassNames[spacing],
      alignItemsClassNames[alignX ?? align],
      layoutTextClassNames(props),
    ),
  });
}

export { Rows };
