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

import { OptionalMark } from "@/components/ui/optional-mark";
import { cn } from "@/lib/primitives/cn";

import { type WithoutStyling, withoutLayoutOverrides } from "./layout/tokens";

const SIZE_CLASS_NAMES = { small: "text-sm", xsmall: "text-xs" } as const;

/** Names a control that is not in a `Field`. Inside one, use `FieldLabel`. */
function Label({
  size = "small",
  tone = "default",
  weight = "medium",
  font = "sans",
  lineClamp,
  visuallyHidden = false,
  optional = false,
  children,
  ...props
}: WithoutStyling<React.ComponentProps<"label">> & {
  size?: keyof typeof SIZE_CLASS_NAMES;
  tone?: "default" | "subtle";
  /** `regular` suits an option next to a checkbox or switch. `medium` names a control below it. */
  weight?: "regular" | "medium";
  /** `mono` suits a file path or an identifier. */
  font?: "sans" | "mono";
  /** Cuts a long label to one line. The parent decides how wide it can get. */
  lineClamp?: 1;
  /** Only screen readers get the label. For a control whose placeholder already names it. */
  visuallyHidden?: boolean;
  /** Says "Optional" after it, for a control that people can leave empty. */
  optional?: boolean;
}) {
  // A label above its control is one short line. The others can wrap, so they need line height.
  const tightLine = size === "small" && weight === "medium" && !lineClamp;
  return (
    <label
      data-slot="label"
      {...withoutLayoutOverrides(props)}
      className={
        visuallyHidden
          ? "sr-only"
          : cn(
              "select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
              SIZE_CLASS_NAMES[size],
              tightLine && "leading-none",
              tone === "subtle" && "text-muted-foreground",
              weight === "regular" ? "font-normal" : "font-medium",
              font === "mono" && "font-mono",
              // An ellipsis needs a block: a flex label cuts its text without one.
              lineClamp ? "block min-w-0 truncate" : "flex items-center gap-2",
            )
      }
    >
      {children}
      {optional ? (
        <>
          {" "}
          <OptionalMark />
        </>
      ) : null}
    </label>
  );
}

export { Label };
