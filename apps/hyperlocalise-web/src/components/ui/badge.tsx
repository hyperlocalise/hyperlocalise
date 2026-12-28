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
import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/primitives/cn";
import { withoutLayoutOverrides, type WithoutStyling } from "./layout/tokens";
import {
  semanticIntentClasses,
  type SemanticAppearance,
  type SemanticIntent,
  type SemanticIntentProps,
} from "./semantic-intent";

const legacyBadgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 has-[>button]:pe-1 [button]:cursor-pointer aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3.5!",
  {
    variants: {
      variant: {
        default: "bg-primary-solid text-primary-foreground [a]:hover:bg-primary-solid-hover",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-secondary-hover",
        destructive:
          "bg-destructive-muted text-destructive focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:border-destructive-border [a]:hover:bg-destructive-muted-hover",
        success:
          "border-success-solid bg-success-solid text-success-foreground focus-visible:ring-success/25 [a]:hover:bg-success-solid-hover",
        warning:
          "border-warning-border bg-warning-muted text-warning focus-visible:ring-warning/20 dark:focus-visible:ring-warning/30 [a]:hover:bg-warning-muted-hover",
        outline:
          "border-border bg-input/30 text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost: "hover:bg-muted hover:text-muted-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        /** Changes that are not saved yet, in the color of the editor's unsaved dots. */
        unsaved: "border-category-3-border bg-category-3-muted text-category-3",
        /** Over a picture, where the ground can be any color. */
        "on-picture": "h-7 bg-black/60 px-3 text-sm text-white",
      },
      size: {
        default: "",
        sm: "px-1.5 text-2xs",
        /** 16px high, for a count or a tag inside a line of small text. */
        xs: "h-4 px-1.5 py-0 text-2xs leading-none",
      },
      font: {
        sans: "",
        mono: "font-mono",
      },
      /** `regular` for a detail beside other text, such as a tag or a name. */
      weight: {
        medium: "",
        regular: "font-normal",
      },
      /** For values that arrive in lower case, such as a status from an API. */
      capitalization: {
        default: "",
        capitalize: "capitalize",
        uppercase: "uppercase",
      },
      /** `tabular` keeps digits the same width, so a count does not shift as it changes. */
      numeric: {
        proportional: "",
        tabular: "tabular-nums",
      },
      /** `full` keeps a long label inside its container. Give the text a `Text lineClamp={1}`. */
      maxWidth: {
        none: "",
        full: "max-w-full min-w-0 shrink",
      },
      /** Grows with a label that wraps, for long translations in a narrow card. */
      multiline: {
        true: "h-auto min-h-5 whitespace-normal",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/** Colored border and text without a fill. */
const OUTLINE_INTENT_CLASSES = {
  primary: "border-primary-border text-primary",
  info: "border-info-border text-info",
  destructive: "border-destructive-border text-destructive",
  success: "border-success-border text-success",
  warning: "border-warning-border text-warning",
  neutral: "border-neutral-border text-neutral",
} satisfies Record<SemanticIntent, string>;

type BadgeIntentProps = Omit<SemanticIntentProps, "appearance"> & {
  /** `outline` has no fill, for a quiet mark beside other content or on a tinted surface. */
  appearance?: SemanticAppearance | "outline";
};

function badgeVariants({
  intent,
  appearance,
  ...props
}: NonNullable<Parameters<typeof legacyBadgeVariants>[0]> & BadgeIntentProps = {}) {
  if (intent === undefined && appearance === undefined) {
    return legacyBadgeVariants(props);
  }

  return cn(
    legacyBadgeVariants({ ...props, variant: null, class: undefined, className: undefined }),
    appearance === "outline"
      ? OUTLINE_INTENT_CLASSES[intent ?? "primary"]
      : semanticIntentClasses(intent ?? "primary", appearance ?? "solid"),
    props.class,
    props.className,
  );
}

export type BadgeProps = WithoutStyling<React.ComponentProps<"span">> &
  BadgeIntentProps &
  Omit<VariantProps<typeof legacyBadgeVariants>, "class" | "className"> & { render?: RenderProp };

/**
 * A short label for a state, a kind or a count. It isn't a control: for something to press use
 * `Button`. For a state in a dense list, `StatusDot` with its name is quieter.
 */
function Badge({
  variant = "default",
  intent,
  appearance,
  size,
  font,
  weight,
  capitalization,
  numeric,
  maxWidth,
  multiline,
  render,
  ...props
}: BadgeProps) {
  return renderElement(
    "span",
    {
      "data-slot": "badge",
      "data-variant": variant,
      "data-intent": intent ?? (appearance !== undefined ? "primary" : undefined),
      "data-appearance": appearance ?? (intent !== undefined ? "solid" : undefined),
      ...withoutLayoutOverrides(props),
      className: cn(
        badgeVariants({
          variant,
          intent,
          appearance,
          size,
          font,
          weight,
          capitalization,
          numeric,
          maxWidth,
          multiline,
        }),
      ),
    },
    render,
  );
}

export { Badge, badgeVariants };
