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
import type * as React from "react";
import { CheckIcon, MinusIcon } from "@phosphor-icons/react";
import * as SDK from "@ui-sdk/react/checkbox";

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

import { SwitchValue } from "./switch";
import { useViewOnly } from "./view-only-fields";

type CheckedState = SDK.CheckedState;

/**
 * Ticks an item in a list or form. To turn a setting on at once use `Switch`. It takes no
 * `className` or `style`: space around it belongs to the parent.
 */
function Checkbox({
  align = "center",
  decorative = false,
  revealOnHover = false,
  onCheckedChange,
  onMouseDown,
  ...props
}: WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.Checkbox>, "children" | "onCheckedChange">
> & {
  /** `text` lines it up with the first line of a label that can wrap or has a description below. */
  align?: "center" | "text";
  /** Only shows the state. The row around it takes the press and says whether it is checked. */
  decorative?: boolean;
  /**
   * Hides it until the `group` around it is hovered or it has focus. It stays visible once checked,
   * and on touch screens.
   */
  revealOnHover?: boolean;
  /** `shiftKey` is for lists where Shift selects a range: see `useRangeSelection`. */
  onCheckedChange?: (checked: CheckedState, details: { shiftKey: boolean }) => void;
}) {
  const viewOnly = useViewOnly();
  if (viewOnly && !decorative) {
    return (
      <span id={props.id}>
        <SwitchValue checked={(props.checked ?? props.defaultChecked) === true} />
      </span>
    );
  }
  const checkbox = (
    <SDK.Checkbox
      {...withoutLayoutOverrides(props)}
      onCheckedChange={(checked, { event }) =>
        onCheckedChange?.(checked, {
          shiftKey: event !== undefined && "shiftKey" in event && event.shiftKey === true,
        })
      }
      onMouseDown={(event) => {
        onMouseDown?.(event);
        // Shift-click would otherwise select the page's text from the last click to this one.
        if (event.shiftKey) {
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
      className={cn(
        "peer group/checkbox touch-area relative inline-block size-4 shrink-0 align-middle rounded-sm border border-input bg-background shadow-resting outline-none transition-shadow focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-checked:border-primary data-checked:bg-primary-solid data-checked:text-primary-foreground data-indeterminate:border-primary data-indeterminate:bg-primary-solid data-indeterminate:text-primary-foreground dark:bg-input/30 dark:data-checked:bg-primary-solid dark:data-indeterminate:bg-primary-solid",
        align === "text" && "mt-0.5",
        revealOnHover &&
          "opacity-0 transition-[opacity,box-shadow] group-hover:opacity-100 focus-visible:opacity-100 data-checked:opacity-100 data-indeterminate:opacity-100 pointer-coarse:opacity-100",
      )}
    >
      <SDK.CheckboxIndicator className="grid place-content-center text-current transition-none">
        <CheckIcon className="size-3.5 group-data-indeterminate/checkbox:hidden" />
        <MinusIcon className="hidden size-3.5 group-data-indeterminate/checkbox:block" />
      </SDK.CheckboxIndicator>
    </SDK.Checkbox>
  );
  if (!decorative) return checkbox;
  // `inert` also covers the hidden input beside the box. A negative tabindex would leave both
  // reachable for screen readers inside the row that owns the press.
  return (
    <span inert aria-hidden className="contents">
      {checkbox}
    </span>
  );
}

export { Checkbox };
