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
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";
import { cn } from "@/lib/primitives/cn";

const inputAppearance = cva(
  "rounded-lg text-base text-foreground transition-colors outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 md:text-sm",
  {
    variants: {
      variant: {
        default:
          "border border-input bg-muted enabled:not-focus-visible:not-aria-invalid:hover:border-foreground/40 py-1 not-aria-invalid:focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20",
        inline:
          "border border-transparent bg-transparent shadow-none enabled:hover:bg-muted/60 not-aria-invalid:focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20",
        /** For a surface around it that draws the border and shows the focus, such as `InputGroup`. */
        bare: "rounded-none border-0 bg-transparent py-1 text-ellipsis shadow-none focus-visible:ring-0 [&::-webkit-search-cancel-button]:appearance-none",
        /** A name at the top of a page or dialog. It reads as a heading; `size="lg"` is for pages. */
        title:
          "rounded-none border-0 bg-transparent py-1 font-medium shadow-none focus-visible:ring-0",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/** `mono` is for keys, tokens, codes and paths. */
type InputFont = "sans" | "mono";

const INPUT_WIDTHS = {
  full: "w-full min-w-0",
  fill: "min-w-40 flex-1",
  "4xs": "w-20 shrink-0",
  "3xs": "w-24 shrink-0",
  "2xs": "w-32 shrink-0",
  xs: "w-40 shrink-0",
  sm: "w-full max-w-48 min-w-0",
  md: "w-full max-w-64 min-w-0",
  lg: "w-full max-w-72 min-w-0",
  xl: "w-full max-w-80 min-w-0",
} as const;

type InputStyleProps = VariantProps<typeof inputAppearance> & {
  size?: FieldControlSize | null;
};

function inputVariants({ variant = "default", size }: InputStyleProps = {}) {
  if (variant === "title") {
    return cn(
      inputAppearance({ variant }),
      size === "lg" ? "text-2xl md:text-2xl" : "text-base md:text-lg",
    );
  }
  if (variant === "bare" && !size) {
    return cn(inputAppearance({ variant }), "h-full flex-1", CONTROL_SIZES.default.padding);
  }
  // Inline fields predate size props and default to 32px.
  const resolvedSize = size === undefined ? (variant === "inline" ? "sm" : "default") : size;
  const sizing = resolvedSize && CONTROL_SIZES[resolvedSize];
  return cn(
    inputAppearance({ variant }),
    sizing && sizing.height,
    variant === "inline" ? "px-1.5" : resolvedSize === "lg" ? "px-3" : sizing && sizing.padding,
    resolvedSize === "lg" && "md:text-sm",
    resolvedSize === "compact" && "md:text-xs",
  );
}

type InputProps = WithoutStyling<Omit<React.ComponentProps<"input">, "size">> &
  Omit<InputStyleProps, "size"> & {
    size?: InputStyleProps["size"] | number;
    font?: InputFont;
    /**
     * `full` takes the whole line and shares it in a row. `fill` does the same in a row that wraps.
     * `4xs` to `xs` are fixed, for numbers and codes. `sm` to `xl` take the line up to that width.
     */
    width?: keyof typeof INPUT_WIDTHS;
    /** `end` lines numbers up in a column. */
    align?: "start" | "end";
    /** `tabular` keeps digits the same width, for amounts and counts. */
    numeric?: "proportional" | "tabular";
    "data-slot"?: string;
  };

/**
 * One line of text. For a secret use `PasswordInput`, and for a search box use `SearchField`. It takes
 * no `className` or `style`: `width` sets how much of the line it fills.
 */
function Input({
  type,
  variant = "default",
  size,
  font = "sans",
  width = "full",
  align = "start",
  numeric = "proportional",
  "data-slot": slot = "input",
  value,
  defaultValue,
  ...props
}: InputProps) {
  const viewOnly = useViewOnly();
  if (viewOnly && type !== "password" && type !== "file") {
    return (
      <ViewOnlyValue id={props.id} label={props["aria-label"]} font={font} dir={props.dir}>
        {String(value ?? defaultValue ?? "")}
      </ViewOnlyValue>
    );
  }
  // Numeric size still controls the native input's character width.
  const nativeSize = typeof size === "number" ? size : undefined;
  const controlSize = typeof size === "number" ? undefined : size;
  return (
    <SDK.Input
      {...withoutLayoutOverrides(props)}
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
        INPUT_WIDTHS[width],
        align === "end" && "text-end",
      )}
    />
  );
}

export { Input, inputVariants };
