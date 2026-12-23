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
import { CONTROL_ICONS, CONTROL_SIZES, type FieldControlSize } from "@/components/ui/control-size";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

function InputGroup({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"div"> & { size?: FieldControlSize }) {
  return (
    <div
      data-slot="input-group"
      data-size={size}
      role="group"
      className={cn(
        "group/input-group relative flex w-full min-w-0 items-center rounded-lg border border-input bg-muted not-focus-within:not-has-[:disabled]:not-has-[[aria-invalid=true]]:hover:border-foreground/40 transition-colors outline-none has-data-[align=block-end]:rounded-2xl has-data-[align=block-start]:rounded-2xl has-[:is([data-slot=input-group-control],[data-slot=combobox-input]):focus-visible]:border-ring has-[:is([data-slot=input-group-control],[data-slot=combobox-input]):focus-visible]:ring-[3px] has-[:is([data-slot=input-group-control],[data-slot=combobox-input]):focus-visible]:ring-ring/20 has-[[data-slot][aria-invalid=true]]:border-destructive has-[[data-slot][aria-invalid=true]:focus-visible]:ring-destructive/20 has-[textarea]:rounded-xl has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>textarea]:h-auto has-[>[data-align=block-end]]:[&>input]:pt-3 has-[>[data-align=block-start]]:[&>input]:pb-3 has-[>[data-align=inline-end]]:[&>input]:pe-1.5 has-[>[data-align=inline-start]]:[&>input]:ps-1.5",
        CONTROL_SIZES[size].height,
        size === "compact" && "[&>input]:px-2.5 md:[&>input]:text-xs",
        size === "lg" && "md:[&>input]:text-sm",
        className,
      )}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-2 py-2 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 **:data-[slot=kbd]:rounded-lg **:data-[slot=kbd]:bg-accent **:data-[slot=kbd]:px-1.5 [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        "inline-start": "order-first ps-3 has-[>button]:-ms-1 has-[>kbd]:ms-[-0.15rem]",
        "inline-end": "order-last pe-3 has-[>button]:-me-1 has-[>kbd]:me-[-0.15rem]",
        "block-start":
          "order-first w-full justify-start px-3 pt-3 group-has-[>input]/input-group:pt-3 [.border-b]:pb-3",
        "block-end":
          "order-last w-full justify-start px-3 pb-3 group-has-[>input]/input-group:pb-3 [.border-t]:pt-3",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- A larger click area for the input, which the keyboard reaches on its own.
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) {
          return;
        }
        e.currentTarget.parentElement?.querySelector("input")?.focus();
      }}
      {...props}
    />
  );
}

// The addon sizes predate Button's size menu. In particular, addon sm
// has always used Button's 36px height and an icon-xs addon has a 16px glyph.
const INPUT_GROUP_BUTTON_SIZES = {
  xs: {
    buttonSize: "default",
    className: cn(
      CONTROL_SIZES.xs.height,
      CONTROL_SIZES.xs.gap,
      "px-1.5 [&>svg:not([class*='size-'])]:size-3.5",
    ),
  },
  sm: { buttonSize: "default", className: "gap-2" },
  compact: { buttonSize: "compact", className: "" },
  "icon-xs": {
    buttonSize: "icon-xs",
    className: cn(CONTROL_SIZES.xs.square, CONTROL_ICONS.default, "p-0 has-[>svg]:p-0"),
  },
  "icon-compact": { buttonSize: "icon-compact", className: "" },
  "icon-sm": {
    buttonSize: "icon-sm",
    className: cn(CONTROL_SIZES.sm.square, "p-0 has-[>svg]:p-0"),
  },
} as const;

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "type"> & {
  size?: keyof typeof INPUT_GROUP_BUTTON_SIZES | null;
  type?: "button" | "submit" | "reset";
}) {
  const sizing = INPUT_GROUP_BUTTON_SIZES[size ?? "sm"];
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      size={sizing.buttonSize}
      className={cn("flex rounded-lg shadow-none", sizing.className, className)}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        "h-full flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupTextarea({ className, ...props }: React.ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        "flex-1 resize-none rounded-none border-0 bg-transparent py-2 shadow-none ring-0 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
};
