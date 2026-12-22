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
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/primitives/cn";
import { semanticIntentClasses, type SemanticIntentProps } from "./semantic-intent";

const legacyBadgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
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
      },
      size: {
        default: "",
        sm: "px-1.5 text-2xs",
      },
      font: {
        sans: "",
        mono: "font-mono",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function badgeVariants({
  intent,
  appearance,
  ...props
}: NonNullable<Parameters<typeof legacyBadgeVariants>[0]> & SemanticIntentProps = {}) {
  if (intent === undefined && appearance === undefined) {
    return legacyBadgeVariants(props);
  }

  return cn(
    legacyBadgeVariants({ ...props, variant: null, class: undefined, className: undefined }),
    semanticIntentClasses(intent ?? "primary", appearance ?? "solid"),
    props.class,
    props.className,
  );
}

function Badge({
  className,
  variant = "default",
  intent,
  appearance,
  size,
  font,
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant, intent, appearance, size, font }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
      intent: intent ?? (appearance !== undefined ? "primary" : undefined),
      appearance: appearance ?? (intent !== undefined ? "solid" : undefined),
    },
  });
}

export { Badge, badgeVariants };
