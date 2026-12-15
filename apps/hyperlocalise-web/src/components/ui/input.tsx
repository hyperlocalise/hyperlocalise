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
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva, type VariantProps } from "class-variance-authority";

import { CONTROL_SIZES, type FieldControlSize } from "@/components/ui/control-size";
import { cn } from "@/lib/primitives/cn";

const inputAppearance = cva(
  "w-full min-w-0 rounded-lg text-base transition-colors outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
  {
    variants: {
      variant: {
        default:
          "border border-input bg-input/30 py-1 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        inline:
          "border border-transparent bg-transparent shadow-none hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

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
    variant === "inline" ? "px-1.5" : sizing && sizing.padding,
    resolvedSize === "compact" && "md:text-xs",
  );
}

type InputProps = Omit<React.ComponentProps<"input">, "size"> &
  Omit<InputStyleProps, "size"> & {
    size?: InputStyleProps["size"] | number;
  };

function Input({ className, type, variant = "default", size, ...props }: InputProps) {
  // Numeric size still controls the native input's character width.
  const nativeSize = typeof size === "number" ? size : undefined;
  const controlSize = typeof size === "number" ? undefined : size;
  return (
    <InputPrimitive
      type={type}
      size={nativeSize}
      data-slot="input"
      data-variant={variant}
      className={cn(inputVariants({ variant, size: controlSize }), className)}
      {...props}
    />
  );
}

export { Input, inputVariants };
