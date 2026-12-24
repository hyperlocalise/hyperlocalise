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

import { gapClassNames, type WithoutStyling, withoutLayoutOverrides } from "./layout/tokens";

const layoutClassNames = {
  full: "w-full",
  /** Stops at 1024px, for one long form. */
  column: "w-full max-w-5xl",
  /**
   * Fills the app's content area edge to edge and does not scroll, so each pane inside scrolls by
   * itself. It undoes the content area's padding, which the panes put back.
   */
  panes: "-mx-4 -my-4 min-h-0 w-auto flex-1 overflow-hidden sm:-mx-6 lg:-mx-8",
} as const;

type PageShellProps = WithoutStyling<ComponentProps<"main">> & {
  layout?: keyof typeof layoutClassNames;
  /** The gap between the page's parts. `panes` has none. */
  spacing?: "2u" | "3u";
  /** `0` lets the page shrink beside other content, so wide parts scroll or truncate. */
  minWidth?: "0";
};

/** The `main` element of a page, with an even gap between its parts. */
export function PageShell({
  children,
  layout = "full",
  spacing = "2u",
  minWidth,
  ...props
}: PageShellProps) {
  return (
    <main
      {...withoutLayoutOverrides(props)}
      data-slot="page-shell"
      className={cn(
        "flex flex-col",
        layoutClassNames[layout],
        layout !== "panes" && gapClassNames[spacing],
        minWidth === "0" && "min-w-0",
      )}
    >
      {children}
    </main>
  );
}
