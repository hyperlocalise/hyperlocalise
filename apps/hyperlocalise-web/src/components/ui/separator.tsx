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
import type * as React from "react";
import * as SDK from "@ui-sdk/react/separator";

import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "children" | "className"
> & {
  children?: React.ReactNode;
  className?: string;
};

/**
 * A thin line between parts. Between all the items of a stack use `dividers` on `Rows`, and at the
 * edge of a panel a `border` on `Box`.
 */
function Separator({
  className,
  orientation = "horizontal",
  length = "full",
  ...props
}: SlotProps<typeof SDK.Separator> & {
  /** `short` is for a vertical line between groups of buttons in a toolbar. */
  length?: "full" | "short";
}) {
  return (
    <SDK.Separator
      data-slot="separator"
      orientation={orientation}
      className={cn(
        "shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch",
        length === "short" && "data-vertical:mx-1 data-vertical:h-4 data-vertical:self-center",
        className,
      )}
      {...props}
    />
  );
}

export { Separator };
