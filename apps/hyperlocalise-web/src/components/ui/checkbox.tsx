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

import { cn } from "@/lib/primitives/cn";

type CheckedState = SDK.CheckedState;

function Checkbox({
  className,
  onCheckedChange,
  ...props
}: Omit<React.ComponentProps<typeof SDK.Checkbox>, "children" | "className" | "onCheckedChange"> & {
  className?: string;
  onCheckedChange?: (checked: CheckedState) => void;
}) {
  return (
    <SDK.Checkbox
      {...props}
      onCheckedChange={(checked) => onCheckedChange?.(checked)}
      className={cn(
        "peer group/checkbox inline-block size-4 shrink-0 align-middle rounded-sm border border-input bg-background shadow-resting outline-none transition-shadow focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-checked:border-primary data-checked:bg-primary-solid data-checked:text-primary-foreground data-indeterminate:border-primary data-indeterminate:bg-primary-solid data-indeterminate:text-primary-foreground dark:bg-input/30 dark:data-checked:bg-primary-solid dark:data-indeterminate:bg-primary-solid",
        className,
      )}
    >
      <SDK.CheckboxIndicator className="grid place-content-center text-current transition-none">
        <CheckIcon className="size-3.5 group-data-indeterminate/checkbox:hidden" />
        <MinusIcon className="hidden size-3.5 group-data-indeterminate/checkbox:block" />
      </SDK.CheckboxIndicator>
    </SDK.Checkbox>
  );
}

export { Checkbox };
