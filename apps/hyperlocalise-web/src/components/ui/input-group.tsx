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
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import { CONTROL_SIZES, type FieldControlSize } from "@/components/ui/control-size";
import { Input } from "@/components/ui/input";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { Textarea } from "@/components/ui/textarea";
import { useViewOnly } from "@/components/ui/view-only-fields";

const FRAME =
  "rounded-lg border has-data-[align=block-end]:rounded-2xl has-data-[align=block-start]:rounded-2xl has-[:is([data-slot=input-group-control],[data-slot=combobox-input]):focus-visible]:border-ring has-[:is([data-slot=input-group-control],[data-slot=combobox-input]):focus-visible]:ring-[3px] has-[:is([data-slot=input-group-control],[data-slot=combobox-input]):focus-visible]:ring-ring/20 has-[[data-slot][aria-invalid=true]]:border-destructive has-[[data-slot][aria-invalid=true]:focus-visible]:ring-destructive/20 has-[textarea]:rounded-xl";

const VARIANTS = {
  outline: cn(
    FRAME,
    "border-input bg-muted not-focus-within:not-has-[:disabled]:not-has-[[aria-invalid=true]]:hover:border-foreground/40",
  ),
  ghost: cn(FRAME, "border-transparent bg-transparent hover:bg-accent-muted"),
  plain: "",
} as const;

/** Every width but `full` and `code` applies from the `sm` breakpoint: on a phone the field takes the row. */
const WIDTHS = {
  full: "w-full",
  // For a few letters or digits, so it stays short on a phone too.
  code: "w-20",
  small: "w-full sm:w-52",
  medium: "w-full sm:w-64",
  large: "w-full sm:w-80",
} as const;

type InputGroupStyleProps = {
  size?: FieldControlSize;
  /**
   * `ghost` reads as text until it is hovered or used, for a value that is edited in place. `plain`
   * has no border or focus ring, for the inside of something that has its own.
   */
  variant?: keyof typeof VARIANTS;
  width?: keyof typeof WIDTHS;
  shape?: "rounded" | "pill";
};

/**
 * One border around a text field and what belongs to it, such as an icon, a unit or a button. For a
 * search box use `SearchField`, and for a secret use `PasswordInput`.
 */
function InputGroup({
  size = "default",
  variant = "outline",
  width = "full",
  shape = "rounded",
  multiline = false,
  disabled = false,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> &
  InputGroupStyleProps & {
    /** Grows with text of several lines that isn't in an `InputGroupTextarea`, such as code. */
    multiline?: boolean;
    /** Fades the whole group at once, so an empty field also looks disabled. */
    disabled?: boolean;
  }) {
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <div
        {...withoutLayoutOverrides(props)}
        data-slot="input-group"
        role="group"
        className="inline-flex max-w-full min-w-0 items-center gap-1.5"
      />
    );
  }
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="input-group"
      data-size={size}
      role="group"
      className={cn(
        "group/input-group relative flex min-w-0 items-center transition-colors outline-none has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>textarea]:h-auto has-[>[data-align=block-end]]:[&>input]:pt-3 has-[>[data-align=block-start]]:[&>input]:pb-3 has-[>[data-align=inline-end]]:[&>input]:pe-1.5 has-[>[data-align=inline-start]]:[&>input]:ps-1.5",
        CONTROL_SIZES[size].height,
        size === "compact" && "pointer-coarse:h-8 [&>input]:px-2.5 md:[&>input]:text-xs",
        size === "lg" && "md:[&>input]:text-sm",
        VARIANTS[variant],
        WIDTHS[width],
        shape === "pill" && "rounded-full",
        multiline && "h-auto items-start",
        disabled && "opacity-50 [&_:disabled]:opacity-100",
      )}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-2 py-2 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 **:data-[slot=kbd]:rounded-lg **:data-[slot=kbd]:bg-accent **:data-[slot=kbd]:px-1.5 [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        "inline-start":
          "order-first ps-3 group-data-[size=compact]/input-group:ps-2.5 has-[>button]:-ms-1 has-[>kbd]:ms-[-0.15rem]",
        "inline-end":
          "order-last pe-3 group-data-[size=compact]/input-group:pe-1.5 has-[>button]:-me-1 has-[>kbd]:me-[-0.15rem]",
        "block-start":
          "order-first w-full justify-start px-3 pt-3 has-[button]:px-2 has-[button]:pt-2",
        "block-end":
          "order-last w-full justify-start px-3 pb-3 has-[button]:px-2 has-[button]:pb-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

/** Something at the start or end of the field, or a bar above or below a text of several lines. */
function InputGroupAddon({
  align = "inline-start",
  overflow = "visible",
  keepsRoom = false,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> &
  VariantProps<typeof inputGroupAddonVariants> & {
    /** `scroll` leaves room for the text and scrolls sideways, for chosen values before the text. */
    overflow?: "visible" | "scroll";
    /** For a bar of buttons that come and go, so that the group keeps its height without them. */
    keepsRoom?: boolean;
  }) {
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <div
        {...withoutLayoutOverrides(props)}
        data-slot="input-group-addon"
        className={cn(
          "flex shrink-0 items-center text-sm text-muted-foreground [&_svg:not([class*=size-])]:size-4",
          align === "inline-start" && "order-first",
        )}
      />
    );
  }
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- A larger click area for the input, which the keyboard reaches on its own.
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) {
          return;
        }
        e.currentTarget.parentElement?.querySelector<HTMLElement>("input, textarea")?.focus();
      }}
      {...withoutLayoutOverrides(props)}
      className={cn(
        inputGroupAddonVariants({ align }),
        keepsRoom && "min-h-10 px-2 pb-2",
        overflow === "scroll" &&
          "max-w-[60%] justify-start gap-1 overflow-x-auto py-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      )}
    />
  );
}

/** Sizes of a button in an addon. Icons stay 16px, like the icons of the group. */
const INPUT_GROUP_BUTTON_SIZES = {
  xs: "xs",
  sm: "default",
  compact: "compact",
  "icon-xs": "icon-xs",
  "icon-compact": "icon-compact",
  "icon-sm": "icon-sm",
} as const;

function InputGroupButton({
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: WithoutStyling<Omit<React.ComponentProps<typeof Button>, "size" | "type">> & {
  size?: keyof typeof INPUT_GROUP_BUTTON_SIZES | null;
  type?: "button" | "submit" | "reset";
}) {
  return (
    <Button
      {...withoutLayoutOverrides(props)}
      type={type}
      data-size={size}
      variant={variant}
      size={INPUT_GROUP_BUTTON_SIZES[size ?? "sm"]}
    />
  );
}

function InputGroupText(props: WithoutStyling<React.ComponentProps<"span">>) {
  return (
    <span
      {...withoutLayoutOverrides(props)}
      className="flex items-center gap-2 text-sm text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    />
  );
}

/** The group draws the border and the focus ring, and its `size` sets the height. */
function InputGroupInput(
  props: Omit<React.ComponentProps<typeof Input>, "size" | "variant" | "width">,
) {
  return <Input data-slot="input-group-control" {...props} variant="bare" />;
}

/** The group draws the border and the focus ring. */
function InputGroupTextarea(props: Omit<React.ComponentProps<typeof Textarea>, "variant">) {
  return <Textarea data-slot="input-group-control" {...props} variant="bare" />;
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
  type InputGroupStyleProps,
};
