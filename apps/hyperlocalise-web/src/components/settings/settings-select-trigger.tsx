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
import type { ComponentProps } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/primitives/cn";

export function SettingsSelectTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectTrigger>) {
  return (
    <SelectTrigger
      {...props}
      showIcon={false}
      className={cn(
        "gap-2 border-transparent bg-transparent px-1 text-muted-foreground hover:bg-accent-muted",
        className,
      )}
    >
      {children}
      <CaretDownIcon className="size-4 shrink-0" aria-hidden="true" />
    </SelectTrigger>
  );
}
