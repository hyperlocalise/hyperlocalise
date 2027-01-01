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
  /** Takes no part in the layout, as if only its children were there. */
  contents: "contents",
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
  list: "h-[min(26rem,45dvh)]",
} as const;

const maxWidthClassNames = {
  step: "max-w-[460px]",
  form: "max-w-xl",
  setup: "max-w-[40rem]",
  article: "max-w-3xl",
  detail: "max-w-4xl",
  wide: "max-w-5xl",
  report: "max-w-[70rem]",
  page: "max-w-7xl",
  workspace: "max-w-[96rem]",
  document: "max-w-[46rem]",
} as const;

const minHeightClassNames = {
  "0": "min-h-0",
  control: "min-h-8",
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

const positionClassNames = {
  relative: "relative",
  // The page area is the window less the app's bars and the page's own padding.
  sticky: "sticky top-4 max-h-[calc(100dvh-9rem)]",
} as const;

const entranceClassNames = {
  fade: "fade-in-on-mount",
  slide:
    "transition-[opacity,translate] duration-enter ease-out-quint starting:opacity-0 motion-safe:starting:translate-x-3 motion-safe:rtl:starting:-translate-x-3",
} as const;

const backgroundClassNames = {
  canvas: "bg-background",
  surface: "bg-card",
  muted: "bg-muted",
  mutedOpaque: "bg-muted-opaque",
  faint: "bg-muted-faint",
  primary: "bg-primary-muted",
  info: "bg-info-muted",
  positive: "bg-success-muted",
  warn: "bg-warning-muted",
  critical: "bg-destructive-muted",
  field: "bg-input/30",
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
  primary: "border-primary-border",
  field: "border-input",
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

/** One space at every width, or a base with the breakpoints where it grows. */
export type ResponsiveLayoutSpace =
  | LayoutSpace
  | ({ base: LayoutSpace } & Partial<Record<LayoutBreakpoint, LayoutSpace>>);

type ResponsivePaddingProp = "padding" | "paddingX" | "paddingY";

/** Padding above a breakpoint goes through a CSS variable, because Tailwind can't see runtime values. */
const responsivePadding = {
  padding: {
    small: { className: "sm:p-(--box-p-small)", variable: "--box-p-small" },
    medium: { className: "md:p-(--box-p-medium)", variable: "--box-p-medium" },
    large: { className: "lg:p-(--box-p-large)", variable: "--box-p-large" },
  },
  paddingX: {
    small: { className: "sm:px-(--box-px-small)", variable: "--box-px-small" },
    medium: { className: "md:px-(--box-px-medium)", variable: "--box-px-medium" },
    large: { className: "lg:px-(--box-px-large)", variable: "--box-px-large" },
  },
  paddingY: {
    small: { className: "sm:py-(--box-py-small)", variable: "--box-py-small" },
    medium: { className: "md:py-(--box-py-medium)", variable: "--box-py-medium" },
    large: { className: "lg:py-(--box-py-large)", variable: "--box-py-large" },
  },
} as const satisfies Record<
  ResponsivePaddingProp,
  Record<LayoutBreakpoint, { className: string; variable: `--${string}` }>
>;

const BREAKPOINTS = ["small", "medium", "large"] as const satisfies readonly LayoutBreakpoint[];

const paddingBaseClassNames = {
  padding: paddingClassNames,
  paddingX: paddingXClassNames,
  paddingY: paddingYClassNames,
} as const;

/** One `u` is 8px, which is two steps of the spacing scale. */
function spaceLength(space: LayoutSpace) {
  return `calc(var(--spacing) * ${Number.parseFloat(space) * 2})`;
}

function getPaddingStyles(
  values: Record<ResponsivePaddingProp, ResponsiveLayoutSpace | undefined>,
) {
  const classNames: string[] = [];
  const variables: Record<`--${string}`, string> = {};

  for (const prop of ["padding", "paddingX", "paddingY"] as const) {
    const value = values[prop];
    if (value === undefined) continue;
    if (typeof value === "string") {
      classNames.push(paddingBaseClassNames[prop][value]);
      continue;
    }
    classNames.push(paddingBaseClassNames[prop][value.base]);
    for (const breakpoint of BREAKPOINTS) {
      const space = value[breakpoint];
      if (space === undefined) continue;
      const { className, variable } = responsivePadding[prop][breakpoint];
      classNames.push(className);
      variables[variable] = spaceLength(space);
    }
  }

  return {
    classNames,
    style: Object.keys(variables).length > 0 ? variables : undefined,
  };
}

export type BoxProps = LayoutProps & {
  /** Give a base and breakpoints for page edges, such as `{ base: "2u", small: "3u" }`. */
  padding?: ResponsiveLayoutSpace;
  paddingX?: ResponsiveLayoutSpace;
  paddingY?: ResponsiveLayoutSpace;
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
   * `0` lets a flex or grid child shrink, so its own content can scroll or truncate.
   * `control` keeps a row as tall as a button, so it doesn't jump when buttons come and go. `bar`
   * and `header` are the strips at the edge of a panel, so panels side by side line up. `section`
   * keeps room for a loading, empty or error state, and `frame` for one that stands in for a file
   * or picture.
   */
  minHeight?: keyof typeof minHeightClassNames;
  minWidth?: "0";
  /** @deprecated Use textTone="content". */
  textColor?: "foreground";
  /**
   * `relative` anchors an absolutely placed overlay or badge to this box. `sticky` keeps a column
   * or panel in view beside a long list, never taller than the page area, so give it an `overflow`.
   */
  position?: keyof typeof positionClassNames;
  /**
   * How the box appears when it is added to the page. `fade` is for content that replaces a
   * skeleton, `slide` for a panel that opens from the end of the page. Leave it out for anything
   * opened from the keyboard.
   */
  entrance?: keyof typeof entranceClassNames;
  /**
   * Dims the box while newer content for it loads. A quick answer never dims it. Use it with
   * `entrance`, which makes the change fade.
   */
  pending?: boolean;
  width?: BoxSize;
  /** `list` is for a list in a dialog that scrolls and measures itself, such as a tree of files. */
  height?: keyof typeof heightClassNames;
  /**
   * `info`, `positive`, `warn` and `critical` are the tints behind a status, `primary` a selection.
   * `field` looks like an `Input`, with the `field` border, for a value made of several parts.
   */
  background?: BoxBackground;
  border?: BoxBorder;
  /** `faint` is for dividers and cards inside another bordered area, `critical` for invalid input,
   * `primary` with the `primary` background for a selection. */
  borderTone?: BoxBorderTone;
  /** `dashed` marks the place where a file or picture will appear. */
  borderStyle?: "dashed";
  borderRadius?: BoxBorderRadius;
  shadow?: "resting";
  /** Stacks a flex row vertically below this breakpoint, for a row that is also a card. */
  collapseBelow?: LayoutBreakpoint;
  /** Leaves the box out below this breakpoint. */
  hideBelow?: LayoutBreakpoint | "extraLarge";
  /** Leaves the box out from this breakpoint up. */
  hideAbove?: LayoutBreakpoint;
  /** Moves the box to the end of its flex row, and keeps it there when the row wraps. */
  pushToEnd?: boolean;
};

/**
 * Padding, a border, a background or a size for what is inside. To place things in a line use `Row`,
 * in a stack `Rows`, and in a grid `Grid`. Like all layout components it takes no `className`.
 */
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
  entrance,
  pending,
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
  const paddingStyles = getPaddingStyles({ padding, paddingX, paddingY });

  return React.createElement(tagName, {
    ...withoutLayoutOverrides(props),
    "data-slot": "box",
    ...(pending && { "aria-busy": true }),
    ...(paddingStyles.style && { style: paddingStyles.style }),
    className: cn(
      position && positionClassNames[position],
      entrance && entranceClassNames[entrance],
      pending && "opacity-60 delay-150",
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
      paddingStyles.classNames,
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
