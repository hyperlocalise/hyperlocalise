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

import { cn } from "@/lib/primitives/cn";

function Textarea({
  className,
  font = "sans",
  "data-slot": slot = "textarea",
  value,
  defaultValue,
  ...props
}: Omit<React.ComponentProps<"textarea">, "onSubmit"> & {
  /** `mono` is for code, JSON and templates. */
  font?: "sans" | "mono";
  "data-slot"?: string;
}) {
  return (
    <SDK.Textarea
      value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      // ui-sdk names the slot itself, and only what it renders can rename it.
      render={(textareaProps) => renderElement("textarea", { ...textareaProps, "data-slot": slot })}
      className={cn(
        "flex field-sizing-content min-h-16 w-full resize-none rounded-xl border border-input bg-input/30 px-3 py-3 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        font === "mono" && "font-mono",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
