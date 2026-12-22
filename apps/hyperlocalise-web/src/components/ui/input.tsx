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
import * as SDK from "@ui-sdk/react/input";
import { renderElement } from "@ui-sdk/react/primitive";
import { cva, type VariantProps } from "class-variance-authority";

import { CONTROL_SIZES, type FieldControlSize } from "@/components/ui/control-size";
import { cn } from "@/lib/primitives/cn";

const inputAppearance = cva(
  "w-full min-w-0 rounded-lg text-base transition-colors outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 md:text-sm",
  {
    variants: {
      variant: {
        default:
          "border border-input bg-muted enabled:not-focus-visible:not-aria-invalid:hover:border-foreground/40 py-1 not-aria-invalid:focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20",
        inline:
          "border border-transparent bg-transparent shadow-none enabled:hover:bg-muted/60 not-aria-invalid:focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/** `mono` is for keys, tokens, codes and paths. */
type InputFont = "sans" | "mono";

type InputStyleProps = VariantProps<typeof inputAppearance> & {
  size?: FieldControlSize | null;
};

function inputVariants({ variant = "default", size }: InputStyleProps = {}) {
  // Inline fields predate size props and default to 32px.
  const resolvedSize = size === undefined ? (variant === "inline" ? "sm" : variant) : size;
  const sizing = resolvedSize && CONTROL_SIZES[resolvedSize];
  return cn(
    inputAppearance({ variant }),
    sizing && sizing.height,
    variant === "inline" ? "px-1.5" : resolvedSize === "lg" ? "px-3" : sizing && sizing.padding,
    resolvedSize === "lg" && "md:text-sm",
    resolvedSize === "compact" && "md:text-xs",
  );
}

type InputProps = Omit<React.ComponentProps<"input">, "size"> &
  Omit<InputStyleProps, "size"> & {
    size?: InputStyleProps["size"] | number;
    font?: InputFont;
    /** `tabular` keeps digits the same width, for amounts and counts. */
    numeric?: "proportional" | "tabular";
    "data-slot"?: string;
  };

function Input({
  className,
  type,
  variant = "default",
  size,
  font = "sans",
  numeric = "proportional",
  "data-slot": slot = "input",
  value,
  defaultValue,
  ...props
}: InputProps) {
  // Numeric size still controls the native input's character width.
  const nativeSize = typeof size === "number" ? size : undefined;
  const controlSize = typeof size === "number" ? undefined : size;
  return (
    <SDK.Input
      type={type}
      size={nativeSize}
      value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      // ui-sdk names the slot itself, and only what it renders can rename it. A number stays a
      // number here, so React doesn't rewrite "1.0" to "1" while someone types "1.05".
      render={(inputProps) =>
        renderElement("input", {
          ...inputProps,
          ...(value !== undefined && { value }),
          "data-slot": slot,
        })
      }
      data-variant={variant}
      className={cn(
        inputVariants({ variant, size: controlSize }),
        font === "mono" && "font-mono",
        numeric === "tabular" && "tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export { Input, inputVariants };
