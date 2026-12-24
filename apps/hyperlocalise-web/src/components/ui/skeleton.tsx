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

import {
  type LayoutBreakpoint,
  type WithoutStyling,
  hideBelowClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

/**
 * A number is a step on the spacing scale (4px each, like `w-24`). A fraction or percentage is a
 * share of the parent.
 */
export type SkeletonLength = number | "full" | `${number}/${number}` | `${number}%`;

const shapeClassNames = {
  /** Cards, images and other blocks. */
  block: "rounded-xl",
  /** Buttons, inputs and other controls. */
  control: "rounded-lg",
  /** Tags, table cells and small tiles. */
  tile: "rounded-md",
  /** Avatars, pills and lines of text. */
  round: "rounded-full",
  /** Fills a frame that already clips its corners. */
  square: "rounded-none",
} as const;

export type SkeletonShape = keyof typeof shapeClassNames;

function toCssLength(length: SkeletonLength | undefined) {
  if (length === undefined) return undefined;
  if (length === "full") return "100%";
  if (typeof length === "number") return `calc(var(--spacing) * ${length})`;
  return length.endsWith("%") ? length : `calc(100% * ${length})`;
}

const alignClassNames = {
  start: undefined,
  center: "mx-auto",
  end: "ms-auto",
} as const;

export type SkeletonProps = WithoutStyling<React.ComponentProps<"div">> & {
  shape?: SkeletonShape;
  width?: SkeletonLength;
  /** The most the skeleton may take when `width` is larger than its container or a share of it. */
  maxWidth?: SkeletonLength;
  height?: SkeletonLength;
  /** Width and height at once, for squares and circles. */
  size?: number;
  /** Width divided by height, for media whose height follows its width. */
  aspectRatio?: number | `${number}/${number}`;
  /** Keep the given size in a flex row instead of shrinking to fit. */
  fixed?: boolean;
  /** Take the space left in a flex row. */
  grow?: boolean;
  /** Where the skeleton sits in the free space of its row. */
  align?: keyof typeof alignClassNames;
  /** Hide the skeleton below this breakpoint, like the content it stands in for. */
  hideBelow?: LayoutBreakpoint;
};

/**
 * A loading placeholder in the shape of what is coming. When you don't know the shape, use `Spinner`.
 *
 * It takes no `className` or `style`: space around it belongs to the parent
 * (`Rows`, `Row` or `Box` padding).
 */
function Skeleton({
  shape = "block",
  width,
  maxWidth,
  height,
  size,
  aspectRatio,
  fixed = false,
  grow = false,
  align = "start",
  hideBelow,
  ...props
}: SkeletonProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="skeleton"
      className={cn(
        "animate-pulse bg-skeleton",
        shapeClassNames[shape],
        fixed && "shrink-0",
        grow && "flex-1",
        alignClassNames[align],
        hideBelow && hideBelowClassNames[hideBelow],
      )}
      style={{
        width: toCssLength(width ?? size),
        maxWidth: toCssLength(maxWidth),
        height: toCssLength(height ?? size),
        aspectRatio,
      }}
    />
  );
}

export { Skeleton };
