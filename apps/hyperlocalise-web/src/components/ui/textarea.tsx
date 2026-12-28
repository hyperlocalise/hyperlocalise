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
import { renderElement } from "@ui-sdk/react/primitive";
import * as SDK from "@ui-sdk/react/textarea";

import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";
import { cn } from "@/lib/primitives/cn";

const VARIANTS = {
  default:
    "rounded-xl border-input bg-input/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&[readonly]]:bg-transparent",
  /** Reads as text until it is hovered, for a value that is edited in place. */
  inline:
    "rounded-lg border-transparent bg-transparent px-2 hover:bg-accent-muted focus-visible:border-ring focus-visible:bg-accent-muted focus-visible:ring-[3px] focus-visible:ring-ring/50",
  /** A name edited in place at the top of a page. Its text lines up with what is below it. */
  title:
    "-mx-2 w-[calc(100%+1rem)] shrink-0 overflow-hidden rounded-lg border-transparent bg-transparent px-2 py-1 font-semibold text-balance hover:bg-accent-muted focus-visible:border-ring focus-visible:bg-accent-muted focus-visible:ring-[3px] focus-visible:ring-ring/50",
  /** For a surface around it that draws the border and shows the focus, such as `InputGroup`. */
  bare: "flex-1 rounded-none border-0 bg-transparent py-2",
} as const;

/** The sizes of the `section-title` and `page-title` roles, so reading and editing look the same. */
const TITLE_SIZES = {
  md: "text-lg md:text-lg",
  lg: "text-2xl md:text-2xl",
} as const;

const MIN_HEIGHTS = {
  line: "min-h-10 py-2",
  small: "min-h-16",
  medium: "min-h-20",
  large: "min-h-32",
  xlarge: "min-h-80",
  page: "min-h-160 leading-relaxed",
} as const;

const MAX_HEIGHTS = {
  none: "",
  small: "max-h-36",
  medium: "max-h-48",
  large: "max-h-60",
} as const;

type TextareaProps = WithoutStyling<Omit<React.ComponentProps<"textarea">, "onSubmit">> & {
  variant?: keyof typeof VARIANTS;
  /** Only for `variant="title"`. */
  titleSize?: keyof typeof TITLE_SIZES;
  /** Only for `variant="title"`. `content` is as wide as the name, for a `DoneMark` beside it. */
  width?: "full" | "content";
  /** `compact` is for a table cell. */
  size?: "default" | "compact";
  /** The field grows with its text from here. `page` is for a whole file. */
  minHeight?: keyof typeof MIN_HEIGHTS;
  /** The text scrolls once the field reaches this height. */
  maxHeight?: keyof typeof MAX_HEIGHTS;
  /** `vertical` lets people drag the field taller. */
  resize?: "none" | "vertical";
  /** `mono` is for code, JSON and templates. */
  font?: "sans" | "mono";
  "data-slot"?: string;
};

/** Several lines of text. It takes no `className` or `style`: `minHeight` and `maxHeight` size it. */
function Textarea({
  variant = "default",
  titleSize = "md",
  width = "full",
  size = "default",
  minHeight = "small",
  maxHeight = "none",
  resize = "none",
  font = "sans",
  "data-slot": slot = "textarea",
  value,
  defaultValue,
  ...props
}: TextareaProps) {
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <ViewOnlyValue
        id={props.id}
        label={props["aria-label"]}
        font={font}
        lines="several"
        dir={props.dir}
      >
        {String(value ?? defaultValue ?? "")}
      </ViewOnlyValue>
    );
  }
  return (
    <SDK.Textarea
      {...withoutLayoutOverrides(props)}
      value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      // ui-sdk names the slot itself, and only what it renders can rename it.
      render={(textareaProps) => renderElement("textarea", { ...textareaProps, "data-slot": slot })}
      className={cn(
        "flex field-sizing-content w-full border px-3 py-3 text-base text-foreground transition-colors outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm",
        VARIANTS[variant],
        variant === "title" ? TITLE_SIZES[titleSize] : MIN_HEIGHTS[minHeight],
        variant === "title" && width === "content" && "w-auto max-w-full min-w-0 shrink",
        size === "compact" && "min-h-8 min-w-32 px-2 py-1.5 leading-5",
        MAX_HEIGHTS[maxHeight],
        resize === "vertical" ? "resize-y" : "resize-none",
        font === "mono" && "font-mono",
      )}
    />
  );
}

export { Textarea };
