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
import * as React from "react";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { CONTROL_ICONS, CONTROL_SIZES } from "@/components/ui/control-size";
import { cn } from "@/lib/primitives/cn";

function buttonSize(size: keyof typeof CONTROL_SIZES, classes: string) {
  const { height, gap, padding, icon } = CONTROL_SIZES[size];
  return cn(height, gap, padding, icon, classes);
}

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 " +
    CONTROL_ICONS.default,
  {
    variants: {
      variant: {
        default: "bg-primary-solid text-primary-foreground hover:bg-primary-solid/80",
        outline:
          "border-border bg-input/30 hover:bg-input/50 hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground data-active:border-primary-border data-active:bg-primary-muted data-active:text-primary",
        // Toolbar toggles and round icon buttons. Pressed (aria-pressed / data-pressed) or open
        // fills with accent; `data-active` marks a control whose filter is applied.
        pill: "rounded-full border-border bg-background text-muted-foreground hover:bg-gray-alpha-100 hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-foreground data-pressed:border-transparent data-pressed:bg-accent data-pressed:text-foreground data-active:border-primary-border data-active:bg-primary-muted data-active:text-primary",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-gray-alpha-100 hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        // Ghost that rests muted: panel headers, row actions, dense editor chrome.
        quiet:
          "text-muted-foreground hover:bg-gray-alpha-100 hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground data-pressed:bg-accent data-pressed:text-foreground",
        destructive:
          "bg-destructive-muted text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: buttonSize(
          "default",
          "has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5",
        ),
        xs: buttonSize(
          "xs",
          "text-xs has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        ),
        compact: buttonSize(
          "compact",
          "text-xs has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        ),
        sm: buttonSize("sm", "has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2"),
        lg: buttonSize("lg", "has-data-[icon=inline-end]:pe-3 has-data-[icon=inline-start]:ps-3"),
        icon: CONTROL_SIZES.default.square,
        "icon-xs": cn(CONTROL_SIZES.xs.square, CONTROL_SIZES.xs.icon),
        "icon-compact": CONTROL_SIZES.compact.square,
        "icon-sm": CONTROL_SIZES.sm.square,
        "icon-lg": CONTROL_SIZES.lg.square,
      },
      width: {
        full: "w-full",
        /** Stays at its content width where a flex or grid parent would stretch it. */
        content: "w-fit",
        /** Fills the row on phones, content width from the `sm` breakpoint. */
        "full-on-mobile": "w-full sm:w-fit",
      },
      shape: {
        rounded: "",
        pill: "rounded-full",
      },
      align: {
        center: "",
        start: "justify-start text-start",
        between: "justify-between text-start",
      },
      /** Resting text color. `muted` turns to the normal text color on hover. */
      tone: {
        default: "",
        muted: "text-muted-foreground hover:text-foreground",
        critical: "text-destructive hover:text-destructive",
      },
      underline: {
        hover: "",
        always: "underline",
      },
    },
    compoundVariants: [
      {
        // A link sits in running text, so it takes no button height or padding.
        variant: "link",
        class: "h-auto px-0 has-data-[icon=inline-end]:pe-0 has-data-[icon=inline-start]:ps-0",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  width,
  shape,
  align,
  tone,
  underline,
  render,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    render?: React.ComponentProps<typeof ButtonPrimitive>["render"];
  }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(
        buttonVariants({ variant, size, width, shape, align, tone, underline, className }),
      )}
      render={render}
      {...props}
    >
      {children}
    </ButtonPrimitive>
  );
}

/** Trailing caret for a button that opens a menu. Flips while the menu is open. */
function ButtonChevron({ className, ...props }: React.ComponentProps<typeof CaretDownIcon>) {
  return (
    <CaretDownIcon
      aria-hidden
      data-icon="inline-end"
      data-slot="button-chevron"
      className={cn(
        "opacity-60 transition-transform group-aria-expanded/button:rotate-180",
        className,
      )}
      {...props}
    />
  );
}

/** Dot in the top corner of an icon button, e.g. when filters are set. */
function ButtonIndicator({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="button-indicator"
      className={cn(
        "absolute end-0.5 top-0.5 size-2 rounded-full bg-primary-solid ring-2 ring-background",
        className,
      )}
      {...props}
    />
  );
}

/** Count chip at the end of a pill toggle. */
function ButtonCount({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="button-count"
      className={cn(
        "-me-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-background px-1.5 font-mono text-2xs text-muted-foreground tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export { Button, ButtonChevron, ButtonCount, ButtonIndicator, buttonVariants };
