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
} as const;

export type SkeletonShape = keyof typeof shapeClassNames;

function toCssLength(length: SkeletonLength | undefined) {
  if (length === undefined) return undefined;
  if (length === "full") return "100%";
  if (typeof length === "number") return `calc(var(--spacing) * ${length})`;
  return length.endsWith("%") ? length : `calc(100% * ${length})`;
}

type SkeletonProps = React.ComponentProps<"div"> & {
  shape?: SkeletonShape;
  width?: SkeletonLength;
  height?: SkeletonLength;
  /** Width and height at once, for squares and circles. */
  size?: number;
  /** Keep the given size in a flex row instead of shrinking to fit. */
  fixed?: boolean;
};

function Skeleton({
  className,
  shape = "block",
  width,
  height,
  size,
  fixed = false,
  style,
  ...props
}: SkeletonProps) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "animate-pulse bg-skeleton",
        shapeClassNames[shape],
        fixed && "shrink-0",
        className,
      )}
      style={{ width: toCssLength(width ?? size), height: toCssLength(height ?? size), ...style }}
      {...props}
    />
  );
}

export { Skeleton };
