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

import { cn } from "@/lib/primitives/cn";

import { gapClassNames } from "./layout/tokens";

type PageShellProps = ComponentProps<"main"> & {
  /** The gap between the page's parts. */
  spacing?: "2u" | "2.5u" | "3u";
  /** `0` lets the page shrink beside other content, so wide parts scroll or truncate. */
  minWidth?: "0";
};

/** The `main` element of a page, with an even gap between its parts. */
export function PageShell({
  children,
  className,
  spacing = "2u",
  minWidth,
  ...props
}: PageShellProps) {
  return (
    <main
      data-slot="page-shell"
      className={cn(
        "flex w-full flex-col",
        gapClassNames[spacing],
        minWidth === "0" && "min-w-0",
        className,
      )}
      {...props}
    >
      {children}
    </main>
  );
}
