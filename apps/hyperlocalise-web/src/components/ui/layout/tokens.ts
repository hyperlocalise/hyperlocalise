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

import {
  type TypographyAlignment,
  type TypographyTone,
  typographyAlignmentClassNames,
  typographyToneClassNames,
} from "@/components/ui/typography-tokens";

/**
 * Semantic containers supported by layout primitives; div remains the default. `span` is for
 * layout inside a button, label or paragraph, where a div is not valid HTML, `li` for list items
 * that lay out their own content, and `p` for a line of text with an icon beside it.
 */
export type LayoutTagName =
  | "div"
  | "main"
  | "article"
  | "section"
  | "nav"
  | "aside"
  | "header"
  | "footer"
  | "li"
  | "p"
  | "span"
  | "ul"
  | "ol";

const textSizeClassNames = {
  small: "text-sm",
  xsmall: "text-xs",
  xxsmall: "text-2xs",
} as const;

const textWeightClassNames = {
  medium: "font-medium",
  semibold: "font-semibold",
} as const;

/** Text styles that everything inside the container inherits. */
export type LayoutTextProps = {
  textSize?: keyof typeof textSizeClassNames;
  textTone?: TypographyTone;
  textWeight?: keyof typeof textWeightClassNames;
  textAlign?: TypographyAlignment;
  /** `tabular` keeps digits the same width, so numbers line up and do not shift as they change. */
  textNumeric?: "tabular";
};

export function layoutTextClassNames({
  textSize,
  textTone,
  textWeight,
  textAlign,
  textNumeric,
}: LayoutTextProps) {
  return [
    textSize && textSizeClassNames[textSize],
    textTone && typographyToneClassNames[textTone],
    textWeight && textWeightClassNames[textWeight],
    textAlign && typographyAlignmentClassNames[textAlign],
    textNumeric === "tabular" && "tabular-nums",
  ];
}

export type LayoutProps = LayoutTextProps &
  {
    [Tag in LayoutTagName]: Omit<React.ComponentPropsWithRef<Tag>, "className" | "style"> &
      (Tag extends "div" ? { tagName?: Tag } : { tagName: Tag });
  }[LayoutTagName];

export type LayoutDivProps = Omit<React.ComponentProps<"div">, "className" | "style">;

/** A component's props without the ones that restyle it. Its typed props are the only way in. */
export type WithoutStyling<Props> = Omit<Props, "className" | "style">;

/** How the message starts. The stories look for it and fail (`.storybook/preview.tsx`). */
export const DROPPED_STYLES_MESSAGE = "A design system component dropped the styles it was given";

/**
 * The types refuse a written `className`, but not one inside spread props, such as when a wrapper
 * passes its own look through a tooltip trigger. The wrapper would lose that look without a sign.
 */
function reportDroppedStyles({ className, style }: { className?: unknown; style?: unknown }) {
  if (process.env.NODE_ENV === "production") return;
  if (!className && (!style || Object.keys(style).length === 0)) return;
  console.error(
    `${DROPPED_STYLES_MESSAGE}. Use its props, or style the element it renders. Dropped:`,
    className ?? style,
    React.captureOwnerStack?.() ?? "",
  );
}

/** The props without the ones that restyle a component. */
export function withoutLayoutOverrides<T extends object>(props: T): T {
  reportDroppedStyles(props);
  const {
    className: _className,
    style: _style,
    textSize: _textSize,
    textTone: _textTone,
    textWeight: _textWeight,
    textAlign: _textAlign,
    textNumeric: _textNumeric,
    ...rest
  } = props as T & {
    className?: unknown;
    style?: unknown;
  } & LayoutTextProps;
  return rest as T;
}

export const layoutSpaces = [
  "0",
  "0.25u",
  "0.5u",
  "0.75u",
  "1u",
  "1.25u",
  "1.5u",
  "2u",
  "2.5u",
  "3u",
  "4u",
  "5u",
  "6u",
  "8u",
  "12u",
] as const;

export type LayoutSpace = (typeof layoutSpaces)[number];
export type LayoutBreakpoint = "small" | "medium" | "large";

/**
 * Turns a horizontal group into a vertical stack below a breakpoint. Children stretch once
 * stacked, because the row's vertical alignment would otherwise narrow and shift them.
 */
export const collapseBelowClassNames = {
  small: "max-sm:flex-col max-sm:items-stretch",
  medium: "max-md:flex-col max-md:items-stretch",
  large: "max-lg:flex-col max-lg:items-stretch",
} as const satisfies Record<LayoutBreakpoint, string>;

export const hideBelowClassNames = {
  small: "max-sm:hidden",
  medium: "max-md:hidden",
  large: "max-lg:hidden",
  extraLarge: "max-xl:hidden",
} as const satisfies Record<LayoutBreakpoint | "extraLarge", string>;

export const hideAboveClassNames = {
  small: "sm:hidden",
  medium: "md:hidden",
  large: "lg:hidden",
} as const satisfies Record<LayoutBreakpoint, string>;

export const COLUMNS_GAP_CUSTOM_PROPERTY = "--layout-columns-gap";

export const gapClassNames = {
  "0": "gap-0",
  "0.25u": "gap-0.5",
  "0.5u": "gap-1",
  "0.75u": "gap-1.5",
  "1u": "gap-2",
  "1.25u": "gap-2.5",
  "1.5u": "gap-3",
  "2u": "gap-4",
  "2.5u": "gap-5",
  "3u": "gap-6",
  "4u": "gap-8",
  "5u": "gap-10",
  "6u": "gap-12",
  "8u": "gap-16",
  "12u": "gap-24",
} as const satisfies Record<LayoutSpace, string>;

export const gapXClassNames = {
  "0": "gap-x-0",
  "0.25u": "gap-x-0.5",
  "0.5u": "gap-x-1",
  "0.75u": "gap-x-1.5",
  "1u": "gap-x-2",
  "1.25u": "gap-x-2.5",
  "1.5u": "gap-x-3",
  "2u": "gap-x-4",
  "2.5u": "gap-x-5",
  "3u": "gap-x-6",
  "4u": "gap-x-8",
  "5u": "gap-x-10",
  "6u": "gap-x-12",
  "8u": "gap-x-16",
  "12u": "gap-x-24",
} as const satisfies Record<LayoutSpace, string>;

export const gapYClassNames = {
  "0": "gap-y-0",
  "0.25u": "gap-y-0.5",
  "0.5u": "gap-y-1",
  "0.75u": "gap-y-1.5",
  "1u": "gap-y-2",
  "1.25u": "gap-y-2.5",
  "1.5u": "gap-y-3",
  "2u": "gap-y-4",
  "2.5u": "gap-y-5",
  "3u": "gap-y-6",
  "4u": "gap-y-8",
  "5u": "gap-y-10",
  "6u": "gap-y-12",
  "8u": "gap-y-16",
  "12u": "gap-y-24",
} as const satisfies Record<LayoutSpace, string>;

export const paddingClassNames = {
  "0": "p-0",
  "0.25u": "p-0.5",
  "0.5u": "p-1",
  "0.75u": "p-1.5",
  "1u": "p-2",
  "1.25u": "p-2.5",
  "1.5u": "p-3",
  "2u": "p-4",
  "2.5u": "p-5",
  "3u": "p-6",
  "4u": "p-8",
  "5u": "p-10",
  "6u": "p-12",
  "8u": "p-16",
  "12u": "p-24",
} as const satisfies Record<LayoutSpace, string>;

export const paddingXClassNames = {
  "0": "px-0",
  "0.25u": "px-0.5",
  "0.5u": "px-1",
  "0.75u": "px-1.5",
  "1u": "px-2",
  "1.25u": "px-2.5",
  "1.5u": "px-3",
  "2u": "px-4",
  "2.5u": "px-5",
  "3u": "px-6",
  "4u": "px-8",
  "5u": "px-10",
  "6u": "px-12",
  "8u": "px-16",
  "12u": "px-24",
} as const satisfies Record<LayoutSpace, string>;

export const paddingYClassNames = {
  "0": "py-0",
  "0.25u": "py-0.5",
  "0.5u": "py-1",
  "0.75u": "py-1.5",
  "1u": "py-2",
  "1.25u": "py-2.5",
  "1.5u": "py-3",
  "2u": "py-4",
  "2.5u": "py-5",
  "3u": "py-6",
  "4u": "py-8",
  "5u": "py-10",
  "6u": "py-12",
  "8u": "py-16",
  "12u": "py-24",
} as const satisfies Record<LayoutSpace, string>;

export const paddingTopClassNames = {
  "0": "pt-0",
  "0.25u": "pt-0.5",
  "0.5u": "pt-1",
  "0.75u": "pt-1.5",
  "1u": "pt-2",
  "1.25u": "pt-2.5",
  "1.5u": "pt-3",
  "2u": "pt-4",
  "2.5u": "pt-5",
  "3u": "pt-6",
  "4u": "pt-8",
  "5u": "pt-10",
  "6u": "pt-12",
  "8u": "pt-16",
  "12u": "pt-24",
} as const satisfies Record<LayoutSpace, string>;

export const paddingBottomClassNames = {
  "0": "pb-0",
  "0.25u": "pb-0.5",
  "0.5u": "pb-1",
  "0.75u": "pb-1.5",
  "1u": "pb-2",
  "1.25u": "pb-2.5",
  "1.5u": "pb-3",
  "2u": "pb-4",
  "2.5u": "pb-5",
  "3u": "pb-6",
  "4u": "pb-8",
  "5u": "pb-10",
  "6u": "pb-12",
  "8u": "pb-16",
  "12u": "pb-24",
} as const satisfies Record<LayoutSpace, string>;

export const paddingStartClassNames = {
  "0": "ps-0",
  "0.25u": "ps-0.5",
  "0.5u": "ps-1",
  "0.75u": "ps-1.5",
  "1u": "ps-2",
  "1.25u": "ps-2.5",
  "1.5u": "ps-3",
  "2u": "ps-4",
  "2.5u": "ps-5",
  "3u": "ps-6",
  "4u": "ps-8",
  "5u": "ps-10",
  "6u": "ps-12",
  "8u": "ps-16",
  "12u": "ps-24",
} as const satisfies Record<LayoutSpace, string>;

export const paddingEndClassNames = {
  "0": "pe-0",
  "0.25u": "pe-0.5",
  "0.5u": "pe-1",
  "0.75u": "pe-1.5",
  "1u": "pe-2",
  "1.25u": "pe-2.5",
  "1.5u": "pe-3",
  "2u": "pe-4",
  "2.5u": "pe-5",
  "3u": "pe-6",
  "4u": "pe-8",
  "5u": "pe-10",
  "6u": "pe-12",
  "8u": "pe-16",
  "12u": "pe-24",
} as const satisfies Record<LayoutSpace, string>;

export const alignItemsClassNames = {
  stretch: "items-stretch",
  start: "items-start",
  center: "items-center",
  end: "items-end",
  baseline: "items-baseline",
} as const;

export const justifyContentClassNames = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  spaceBetween: "justify-between",
  spaceAround: "justify-around",
} as const;

export const alignSelfClassNames = {
  stretch: "self-stretch",
  start: "self-start",
  center: "self-center",
  end: "self-end",
  baseline: "self-baseline",
} as const;

export const justifyItemsClassNames = {
  stretch: "justify-items-stretch",
  start: "justify-items-start",
  center: "justify-items-center",
  end: "justify-items-end",
} as const;
