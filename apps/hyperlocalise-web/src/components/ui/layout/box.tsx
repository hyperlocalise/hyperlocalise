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
  gapClassNames,
  hideAboveClassNames,
  hideBelowClassNames,
  paddingBottomClassNames,
  paddingClassNames,
  paddingEndClassNames,
  paddingStartClassNames,
  paddingTopClassNames,
  paddingXClassNames,
  paddingYClassNames,
  alignItemsClassNames,
  collapseBelowClassNames,
  justifyContentClassNames,
  layoutTextClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";

const displayClassNames = {
  block: "block",
  flex: "flex",
  "inline-flex": "inline-flex",
  grid: "grid",
  none: "hidden",
} as const;

const flexDirectionClassNames = {
  row: "flex-row",
  column: "flex-col",
  "row-reverse": "flex-row-reverse",
  "column-reverse": "flex-col-reverse",
} as const;

const flexWrapClassNames = {
  nowrap: "flex-nowrap",
  wrap: "flex-wrap",
} as const;

const widthClassNames = {
  auto: "w-auto",
  full: "w-full",
} as const;

const heightClassNames = {
  auto: "h-auto",
  full: "h-full",
} as const;

const maxWidthClassNames = {
  form: "max-w-xl",
  article: "max-w-3xl",
  wide: "max-w-5xl",
  page: "max-w-7xl",
  workspace: "max-w-[96rem]",
  document: "max-w-[46rem]",
} as const;

const minHeightClassNames = {
  "0": "min-h-0",
  bar: "min-h-10",
  header: "min-h-12",
  section: "min-h-48",
  frame: "min-h-56",
  screen: "min-h-screen",
} as const;

const flexSizeClassNames = {
  fill: "min-h-0 min-w-0 flex-1",
  fixed: "shrink-0",
  grow: "flex-1",
  "grow-or-full-row": "min-w-0 basis-full lg:flex-1",
} as const;

const overflowClassNames = {
  hidden: "overflow-hidden",
  scrollX: "overflow-x-auto",
  scrollY: "overflow-y-auto",
} as const;

const backgroundClassNames = {
  canvas: "bg-background",
  surface: "bg-card",
  muted: "bg-muted",
  faint: "bg-muted-faint",
  primary: "bg-primary-muted",
  info: "bg-info-muted",
  positive: "bg-success-muted",
  warn: "bg-warning-muted",
  critical: "bg-destructive-muted",
  transparent: "bg-transparent",
} as const;

const borderClassNames = {
  none: "border-0",
  standard: "border",
  top: "border-t",
  bottom: "border-b",
  start: "border-s",
  end: "border-e",
} as const;

const borderToneClassNames = {
  standard: "border-border",
  faint: "border-border-faint",
  critical: "border-destructive",
} as const;

const borderRadiusClassNames = {
  none: "rounded-none",
  standard: "rounded-md",
  medium: "rounded-lg",
  panel: "rounded-xl",
  large: "rounded-2xl",
  full: "rounded-full",
} as const;

export type BoxDisplay = keyof typeof displayClassNames;
export type BoxFlexDirection = keyof typeof flexDirectionClassNames;
export type BoxFlexWrap = keyof typeof flexWrapClassNames;
export type BoxAlignItems = keyof typeof alignItemsClassNames;
export type BoxJustifyContent = keyof typeof justifyContentClassNames;
export type BoxSize = keyof typeof widthClassNames;
export type BoxBackground = keyof typeof backgroundClassNames;
export type BoxBorder = keyof typeof borderClassNames;
export type BoxBorderTone = keyof typeof borderToneClassNames;
export type BoxBorderRadius = keyof typeof borderRadiusClassNames;

export type BoxProps = LayoutProps & {
  padding?: LayoutSpace;
  paddingX?: LayoutSpace;
  paddingY?: LayoutSpace;
  paddingTop?: LayoutSpace;
  paddingBottom?: LayoutSpace;
  paddingStart?: LayoutSpace;
  paddingEnd?: LayoutSpace;
  display?: BoxDisplay;
  flexDirection?: BoxFlexDirection;
  flexWrap?: BoxFlexWrap;
  /** @deprecated Use alignY. */
  alignItems?: BoxAlignItems;
  /** @deprecated Use alignX. */
  justifyContent?: BoxJustifyContent;
  /** @deprecated Use spacing. */
  gap?: LayoutSpace;
  spacing?: LayoutSpace;
  alignX?: BoxJustifyContent;
  alignY?: BoxAlignItems;
  maxWidth?: keyof typeof maxWidthClassNames;
  /**
   * `fill` takes the remaining space and can shrink below its content, `grow` takes it without
   * shrinking below its content, and `fixed` keeps the intrinsic size. `grow-or-full-row` has a row
   * of its own below the `lg` breakpoint, in a parent that wraps, and grows from there up.
   */
  flexSize?: keyof typeof flexSizeClassNames;
  overflow?: keyof typeof overflowClassNames;
  /** Keeps room for the scrollbar on both sides, so centred content does not shift when it appears. */
  scrollbarGutter?: "both";
  centered?: boolean;
  /**
   * `0` lets a flex or grid child shrink, so its own content can scroll or truncate. `bar` and
   * `header` are the strips at the edge of a panel, so panels side by side line up. `section`
   * keeps room for a loading, empty or error state, and `frame` for one that stands in for a file
   * or picture.
   */
  minHeight?: keyof typeof minHeightClassNames;
  minWidth?: "0";
  /** @deprecated Use textTone="content". */
  textColor?: "foreground";
  /** `relative` anchors an absolutely placed overlay or badge to this box. */
  position?: "relative";
  width?: BoxSize;
  height?: BoxSize;
  /** `info`, `positive`, `warn` and `critical` are the tints behind a status, `primary` a selection. */
  background?: BoxBackground;
  border?: BoxBorder;
  /** `faint` is for dividers and cards inside another bordered area, `critical` for invalid input. */
  borderTone?: BoxBorderTone;
  /** `dashed` marks the place where a file or picture will appear. */
  borderStyle?: "dashed";
  borderRadius?: BoxBorderRadius;
  shadow?: "resting";
  /** Stacks a flex row vertically below this breakpoint, for a row that is also a card. */
  collapseBelow?: LayoutBreakpoint;
  /** Leaves the box out below this breakpoint. */
  hideBelow?: LayoutBreakpoint;
  /** Leaves the box out from this breakpoint up. */
  hideAbove?: LayoutBreakpoint;
  /** Moves the box to the end of its flex row, and keeps it there when the row wraps. */
  pushToEnd?: boolean;
};

function Box({
  padding,
  paddingX,
  paddingY,
  paddingTop,
  paddingBottom,
  paddingStart,
  paddingEnd,
  display,
  flexDirection,
  flexWrap,
  alignItems,
  justifyContent,
  gap,
  spacing,
  alignX,
  alignY,
  maxWidth,
  flexSize,
  overflow,
  scrollbarGutter,
  centered,
  minHeight,
  minWidth,
  textColor,
  position,
  width,
  height,
  background,
  border,
  borderTone = "standard",
  borderStyle,
  borderRadius,
  shadow,
  collapseBelow,
  hideBelow,
  hideAbove,
  pushToEnd,
  tagName = "div",
  ...props
}: BoxProps) {
  const horizontalAlignment = alignX ?? justifyContent;
  const verticalAlignment = alignY ?? alignItems;
  const resolvedSpacing = spacing ?? gap;

  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "box",
    className: cn(
      position === "relative" && "relative",
      display ? displayClassNames[display] : undefined,
      maxWidth && maxWidthClassNames[maxWidth],
      flexSize && flexSizeClassNames[flexSize],
      overflow && overflowClassNames[overflow],
      scrollbarGutter === "both" && "scrollbar-gutter-both",
      centered ? "mx-auto" : undefined,
      minHeight && minHeightClassNames[minHeight],
      textColor === "foreground" ? "text-foreground" : undefined,
      maxWidth || minWidth === "0" ? "min-w-0" : undefined,
      flexDirection ? flexDirectionClassNames[flexDirection] : undefined,
      flexWrap ? flexWrapClassNames[flexWrap] : undefined,
      verticalAlignment ? alignItemsClassNames[verticalAlignment] : undefined,
      horizontalAlignment ? justifyContentClassNames[horizontalAlignment] : undefined,
      resolvedSpacing ? gapClassNames[resolvedSpacing] : undefined,
      padding ? paddingClassNames[padding] : undefined,
      paddingX ? paddingXClassNames[paddingX] : undefined,
      paddingY ? paddingYClassNames[paddingY] : undefined,
      paddingTop ? paddingTopClassNames[paddingTop] : undefined,
      paddingBottom ? paddingBottomClassNames[paddingBottom] : undefined,
      paddingStart ? paddingStartClassNames[paddingStart] : undefined,
      paddingEnd ? paddingEndClassNames[paddingEnd] : undefined,
      width ? widthClassNames[width] : undefined,
      height ? heightClassNames[height] : undefined,
      background ? backgroundClassNames[background] : undefined,
      border ? borderClassNames[border] : undefined,
      border && border !== "none" ? borderToneClassNames[borderTone] : undefined,
      borderStyle === "dashed" && "border-dashed",
      borderRadius ? borderRadiusClassNames[borderRadius] : undefined,
      shadow === "resting" && "shadow-resting",
      collapseBelow && collapseBelowClassNames[collapseBelow],
      hideBelow && hideBelowClassNames[hideBelow],
      hideAbove && hideAboveClassNames[hideAbove],
      pushToEnd && "ms-auto",
      layoutTextClassNames(props),
    ),
  });
}

export { Box };
