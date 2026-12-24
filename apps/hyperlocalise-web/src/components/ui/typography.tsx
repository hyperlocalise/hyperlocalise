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
  type LayoutBreakpoint,
  type WithoutStyling,
  hideBelowClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import {
  type TypographyAlignment,
  type TypographyTone,
  typographyAlignmentClassNames,
  typographyToneClassNames,
} from "@/components/ui/typography-tokens";
import { cn } from "@/lib/primitives/cn";

export {
  type TypographyAlignment,
  type TypographyTone,
  typographyAlignmentClassNames,
  typographyAlignments,
  typographyToneClassNames,
  typographyTones,
} from "@/components/ui/typography-tokens";

type IntentColorName = "primary" | "destructive" | "success" | "warning" | "info" | "neutral";
type CategoryColorName = `category-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;

/** A semantic color variable: an intent or category, as its base, `-solid` or `-muted` slot. */
export type ColorTokenCssVariable =
  `--color-${IntentColorName | CategoryColorName}${"" | "-solid" | "-muted"}`;

export const typographyWeights = ["regular", "medium", "semibold", "bold"] as const;
export type TypographyWeight = (typeof typographyWeights)[number];

export const typographyWrapStyles = ["unset", "balance", "pretty"] as const;
export type TypographyWrapStyle = (typeof typographyWrapStyles)[number];

export const typographyCapitalizations = ["default", "uppercase", "label"] as const;
export type TypographyCapitalization = (typeof typographyCapitalizations)[number];

export const typographyFonts = ["sans", "mono"] as const;
export type TypographyFont = (typeof typographyFonts)[number];

export const typographyNumerics = ["proportional", "tabular"] as const;
export type TypographyNumeric = (typeof typographyNumerics)[number];

export const typographyBreaks = ["normal", "word", "anywhere", "all"] as const;
export type TypographyBreak = (typeof typographyBreaks)[number];

export const typographyFlexSizes = ["fixed", "grow"] as const;
export type TypographyFlexSize = (typeof typographyFlexSizes)[number];

export const typographyLineHeights = ["none", "snug", "relaxed"] as const;
export type TypographyLineHeight = (typeof typographyLineHeights)[number];

/** Text also has `loose`, one step (4px) above the size's own line height. */
export type TextLineHeight = TypographyLineHeight | "loose";

export const typographySizes = [
  "xxlarge",
  "xlarge",
  "large",
  "medium",
  "small",
  "xsmall",
  "xxsmall",
] as const;
export type TypographySize = (typeof typographySizes)[number];
/**
 * `inherit` keeps the size, line height and font of the surrounding text. `editor` is the size that
 * the translator chose for the content editor, so use it for source and target text only.
 */
export type TextTypographySize = TypographySize | "inherit" | "editor";
export type TitleTypographySize = Exclude<TypographySize, "xxlarge">;

export type TextTagName = "p" | "div" | "span" | "li" | "blockquote";
export type TitleTagName = "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | TextTagName;

type TypographyHtmlProps = Omit<React.HTMLAttributes<HTMLElement>, "color">;

export type SharedTypographyProps = TypographyHtmlProps & {
  alignment?: TypographyAlignment;
  /** `label` is for small group labels: uppercase, spaced out so it stays readable. */
  capitalization?: TypographyCapitalization;
  /** `tabular` keeps digits the same width, so numbers line up and do not shift as they change. */
  numeric?: TypographyNumeric;
  /**
   * Where a long unbroken string may wrap. `word` breaks a word only when it cannot fit on its own
   * line, `anywhere` also lets a flex or grid item shrink below that word, and `all` breaks at any
   * character (keys, hashes).
   */
  breakBehavior?: TypographyBreak;
  lineClamp?: number;
  /** Each size has its own line height. `relaxed` suits long passages, `snug` and `none` labels. */
  lineHeight?: TypographyLineHeight;
  /** In a flex row or column, `fixed` keeps the text at its own size and `grow` takes the free space. */
  flexSize?: TypographyFlexSize;
  /** `0` lets the text shrink inside a flex or grid parent, so it can truncate or wrap. */
  minWidth?: "0";
  tone?: TypographyTone;
  wrapStyle?: TypographyWrapStyle;
  /** Keeps the line breaks and spaces of text that people or files provide. */
  preserveWhitespace?: boolean;
};

export type TextProps = Omit<WithoutStyling<SharedTypographyProps>, "lineHeight"> & {
  /**
   * Each size has its own line height. `loose` adds 4px per line for copy that needs air, `relaxed`
   * suits long passages, `snug` and `none` labels.
   */
  lineHeight?: TextLineHeight;
  /** `block` puts a `span` on its own line, which it also needs to truncate. */
  display?: "block";
  /** `mono` is for code, keys, IDs and file paths. */
  font?: TypographyFont;
  /** Hides a detail that a narrower window has no room for, also from screen readers. */
  hideBelow?: LayoutBreakpoint;
  /**
   * The widest a line gets. Long copy reads best below `"42rem"`. A name or path that is cut off
   * there, such as at `"10rem"`, needs `lineClamp={1}` too.
   */
  maxWidth?: `${number}rem`;
  /** `italic` marks words that stand in for missing content, such as "No translation yet". */
  fontStyle?: "italic";
  /** `line-through` crosses out what no longer counts, such as a problem that is solved. */
  decoration?: "line-through";
  size?: TextTypographySize;
  tagName?: TextTagName;
  weight?: TypographyWeight;
};

interface TypographyHeadingBlobOptions {
  colorToken?: ColorTokenCssVariable;
  className?: string;
}

type LegacyTitleVariant = {
  typographyRole?: never;
  size?: TitleTypographySize;
  tagName?: TitleTagName;
};

type TitleRoleVariant = {
  typographyRole: TitleTypographyRole;
  size?: never;
  tagName: TitleTagName;
};

type TitleBaseProps = SharedTypographyProps & {
  floatingBlob?: boolean | TypographyHeadingBlobOptions;
  weight?: TypographyWeight;
};

export type TitleProps = TitleBaseProps & (LegacyTitleVariant | TitleRoleVariant);
type TypographyHeadingProps = TitleBaseProps & LegacyTitleVariant;

const textSizeClasses = {
  xxlarge: "font-sans text-2xl leading-8",
  xlarge: "font-sans text-xl",
  large: "font-sans text-lg",
  medium: "font-sans leading-7",
  small: "font-sans text-sm",
  xsmall: "font-sans text-xs",
  xxsmall: "font-sans text-2xs",
  inherit: undefined,
  editor: "font-sans text-(length:--editor-font-size) leading-(--editor-line-height)",
} as const satisfies Record<TextTypographySize, string | undefined>;

const titleRoleClasses = {
  "page-title": "scroll-m-20 font-sans text-2xl font-semibold",
  "section-title": "scroll-m-20 font-sans text-lg font-semibold",
  "card-title": "scroll-m-20 font-sans text-base font-semibold",
  /** A part of a section or form. */
  "group-title": "scroll-m-20 font-sans text-sm font-semibold",
  /** A row in a list or table, or a heading beside figures and titles that are already large. */
  "row-title": "scroll-m-20 font-sans text-sm font-medium",
  /** A quiet heading over a small group inside a panel. */
  "label-title": "scroll-m-20 font-sans text-xs font-medium",
  display: "font-heading scroll-m-20 text-3xl tracking-[-0.04em] font-semibold md:text-6xl",
} as const;

export type TitleTypographyRole = keyof typeof titleRoleClasses;

/** Visual classes for a title role, for named parts (card, empty-state) that own their element. */
export function titleTypographyRoleClassName(role: TitleTypographyRole) {
  return titleRoleClasses[role];
}

const titleSizeClasses = {
  xlarge: titleRoleClasses.display,
  large: "font-heading scroll-m-20 text-2xl font-semibold md:text-5xl",
  medium: "scroll-m-20 font-sans text-xl font-semibold tracking-wide md:text-3xl",
  small: "scroll-m-20 font-sans text-lg font-semibold tracking-wide",
  xsmall: "scroll-m-20 font-sans text-base font-semibold",
  xxsmall: "scroll-m-20 font-sans text-sm font-semibold",
} as const satisfies Record<TitleTypographySize, string>;

const weightClasses = {
  regular: "font-normal",
  medium: "font-medium",
  semibold: "font-semibold",
  bold: "font-bold",
} as const satisfies Record<TypographyWeight, string>;

const wrapStyleClasses = {
  unset: undefined,
  balance: "text-balance",
  pretty: "text-pretty",
} as const satisfies Record<TypographyWrapStyle, string | undefined>;

const fontClasses = {
  sans: undefined,
  mono: "font-mono",
} as const satisfies Record<TypographyFont, string | undefined>;

const numericClasses = {
  proportional: undefined,
  tabular: "tabular-nums",
} as const satisfies Record<TypographyNumeric, string | undefined>;

const breakClasses = {
  normal: undefined,
  word: "wrap-break-word",
  anywhere: "wrap-anywhere",
  all: "break-all",
} as const satisfies Record<TypographyBreak, string | undefined>;

const flexSizeClasses = {
  fixed: "shrink-0",
  grow: "flex-1",
} as const satisfies Record<TypographyFlexSize, string>;

const lineHeightClasses = {
  none: "leading-none",
  snug: "leading-snug",
  relaxed: "leading-relaxed",
} as const satisfies Record<TypographyLineHeight, string>;

const looseLineHeightClasses = {
  xxlarge: "leading-9",
  xlarge: "leading-8",
  large: "leading-8",
  medium: "leading-8",
  small: "leading-6",
  xsmall: "leading-5",
  xxsmall: "leading-5",
  inherit: "leading-loose",
  editor: "leading-loose",
} as const satisfies Record<TextTypographySize, string>;

const lineClampClasses = {
  1: "truncate",
  2: "line-clamp-2",
  3: "line-clamp-3",
  4: "line-clamp-4",
  5: "line-clamp-5",
  6: "line-clamp-6",
} as const;

function defaultTitleTagName(size: TitleTypographySize): TitleTagName {
  switch (size) {
    case "xlarge":
      return "h1";
    case "large":
      return "h2";
    case "medium":
      return "h3";
    case "small":
      return "h4";
    case "xsmall":
      return "h5";
    case "xxsmall":
      return "h6";
  }
}

function lineClampClass(lineClamp: number | undefined) {
  if (lineClamp == null || lineClamp < 1) {
    return undefined;
  }

  if (lineClamp in lineClampClasses) {
    return lineClampClasses[lineClamp as keyof typeof lineClampClasses];
  }

  return "overflow-hidden";
}

function lineClampStyle(
  lineClamp: number | undefined,
  style: React.CSSProperties | undefined,
): React.CSSProperties | undefined {
  if (lineClamp == null || lineClamp <= 6) {
    return style;
  }

  return {
    ...style,
    display: "-webkit-box",
    overflow: "hidden",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: lineClamp,
  };
}

function typographyUtilityClasses({
  alignment,
  breakBehavior,
  capitalization = "default",
  flexSize,
  lineClamp,
  lineHeight,
  minWidth,
  numeric,
  preserveWhitespace,
  tone,
  wrapStyle,
}: Omit<SharedTypographyProps, keyof TypographyHtmlProps>) {
  return cn(
    alignment ? typographyAlignmentClassNames[alignment] : undefined,
    tone ? typographyToneClassNames[tone] : undefined,
    wrapStyle ? wrapStyleClasses[wrapStyle] : undefined,
    numeric ? numericClasses[numeric] : undefined,
    breakBehavior ? breakClasses[breakBehavior] : undefined,
    lineClampClass(lineClamp),
    lineHeight ? lineHeightClasses[lineHeight] : undefined,
    flexSize ? flexSizeClasses[flexSize] : undefined,
    minWidth === "0" ? "min-w-0" : undefined,
    capitalization === "uppercase" ? "uppercase" : undefined,
    capitalization === "label" ? "tracking-wide uppercase" : undefined,
    preserveWhitespace ? "whitespace-pre-wrap" : undefined,
  );
}

function HeadingContent({ children, floatingBlob }: Pick<TitleProps, "children" | "floatingBlob">) {
  if (!floatingBlob) {
    return <>{children}</>;
  }

  const blobOptions = typeof floatingBlob === "object" ? floatingBlob : undefined;

  return (
    <span className="relative inline-block">
      <span className="relative z-10">{children}</span>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-[-0.01em] end-[-0.1em] z-0 h-4 w-4 rounded-full",
          blobOptions?.className,
        )}
        style={{
          backgroundColor: `var(${blobOptions?.colorToken ?? "--color-destructive-solid"})`,
        }}
      />
    </span>
  );
}

/**
 * All text that isn't a title: paragraphs, details and names in a row. Set `tagName="span"` inside
 * another line of text. For a heading, use `Title`.
 */
function Text({
  alignment,
  breakBehavior,
  capitalization = "default",
  decoration,
  display,
  font,
  fontStyle,
  flexSize,
  hideBelow,
  lineClamp,
  lineHeight,
  maxWidth,
  minWidth,
  numeric,
  preserveWhitespace,
  size = "medium",
  tagName = "p",
  tone,
  weight,
  wrapStyle,
  ...props
}: TextProps) {
  const Tag = tagName;

  return (
    <Tag
      data-slot="text"
      {...withoutLayoutOverrides(props)}
      data-size={size}
      className={cn(
        textSizeClasses[size],
        display === "block" ? "block" : undefined,
        font ? fontClasses[font] : undefined,
        fontStyle === "italic" ? "italic" : undefined,
        decoration,
        hideBelow ? hideBelowClassNames[hideBelow] : undefined,
        weight ? weightClasses[weight] : undefined,
        typographyUtilityClasses({
          alignment,
          breakBehavior,
          capitalization,
          flexSize,
          lineClamp,
          lineHeight: lineHeight === "loose" ? undefined : lineHeight,
          minWidth,
          numeric,
          preserveWhitespace,
          tone,
          wrapStyle,
        }),
        lineHeight === "loose" ? looseLineHeightClasses[size] : undefined,
      )}
      style={lineClampStyle(lineClamp, maxWidth ? { maxWidth } : undefined)}
    />
  );
}

/**
 * A heading. `typographyRole` sets how it looks and `tagName` its level, so the outline of the page
 * stays right. For the title of a page, `PageHeader` brings its own.
 */
function Title({
  alignment,
  breakBehavior,
  capitalization = "default",
  children,
  className,
  floatingBlob,
  flexSize,
  lineClamp,
  lineHeight,
  minWidth,
  numeric,
  preserveWhitespace,
  size,
  style,
  tagName,
  tone,
  typographyRole,
  weight,
  wrapStyle,
  ...props
}: TitleProps) {
  const legacySize = size ?? "medium";
  const Tag = tagName ?? defaultTitleTagName(legacySize);
  const resolvedWrapStyle =
    wrapStyle ?? (typographyRole === "display" || size === "xlarge" ? "balance" : undefined);

  return (
    <Tag
      data-slot="title"
      data-size={typographyRole === undefined ? legacySize : undefined}
      data-typography-role={typographyRole}
      className={cn(
        typographyRole === undefined
          ? titleSizeClasses[legacySize]
          : titleRoleClasses[typographyRole],
        weight ? weightClasses[weight] : undefined,
        typographyUtilityClasses({
          alignment,
          breakBehavior,
          capitalization,
          flexSize,
          lineClamp,
          lineHeight,
          minWidth,
          numeric,
          preserveWhitespace,
          tone,
          wrapStyle: resolvedWrapStyle,
        }),
        className,
      )}
      style={lineClampStyle(lineClamp, style)}
      {...props}
    >
      <HeadingContent floatingBlob={floatingBlob}>{children}</HeadingContent>
    </Tag>
  );
}

function TypographyH1({ size = "xlarge", tagName = "h1", ...props }: TypographyHeadingProps) {
  return <Title size={size} tagName={tagName} {...props} />;
}

function TypographyH2({
  className,
  size = "large",
  tagName = "h2",
  ...props
}: TypographyHeadingProps) {
  return (
    <Title size={size} tagName={tagName} className={cn("pb-2 first:mt-0", className)} {...props} />
  );
}

function TypographyH3({ size = "medium", tagName = "h3", ...props }: TypographyHeadingProps) {
  return <Title size={size} tagName={tagName} {...props} />;
}

function TypographyH4({ size = "small", tagName = "h4", ...props }: TypographyHeadingProps) {
  return <Title size={size} tagName={tagName} {...props} />;
}

function TypographyP(props: TextProps) {
  return <Text {...props} />;
}

function TypographyBlockquote({ wrapStyle = "unset", ...props }: Omit<TextProps, "tagName">) {
  return (
    <blockquote data-slot="blockquote" className="border-s-2 ps-6">
      <Text wrapStyle={wrapStyle} fontStyle="italic" {...props} />
    </blockquote>
  );
}

function TypographyInlineCode({
  alignment,
  breakBehavior,
  capitalization,
  flexSize,
  lineClamp,
  lineHeight,
  minWidth,
  numeric,
  preserveWhitespace,
  tone,
  wrapStyle,
  ...props
}: WithoutStyling<SharedTypographyProps>) {
  return (
    <code
      {...withoutLayoutOverrides(props)}
      data-slot="inline-code"
      className={cn(
        "bg-muted relative rounded-sm px-[0.3rem] py-[0.2rem] font-mono text-sm font-normal",
        typographyUtilityClasses({
          alignment,
          breakBehavior,
          capitalization,
          flexSize,
          lineClamp,
          lineHeight,
          minWidth,
          numeric,
          preserveWhitespace,
          tone,
          wrapStyle,
        }),
      )}
      style={lineClampStyle(lineClamp, undefined)}
    />
  );
}

function TypographyLead({ size = "xlarge", tone = "subtle", ...props }: TextProps) {
  return <Text size={size} tone={tone} {...props} />;
}

function TypographyLarge({
  size = "large",
  tagName = "div",
  weight = "bold",
  ...props
}: TextProps) {
  return <Text size={size} tagName={tagName} weight={weight} {...props} />;
}

function TypographySmall({
  size = "small",
  tagName = "div",
  weight = "medium",
  ...props
}: TextProps) {
  return <Text size={size} tagName={tagName} weight={weight} {...props} />;
}

function TypographyMuted({
  size = "small",
  tagName = "div",
  tone = "subtle",
  ...props
}: TextProps) {
  return <Text size={size} tagName={tagName} tone={tone} {...props} />;
}

export {
  Text,
  Title,
  TypographyBlockquote,
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyH4,
  TypographyInlineCode,
  TypographyLarge,
  TypographyLead,
  TypographyMuted,
  TypographyP,
  TypographySmall,
};
