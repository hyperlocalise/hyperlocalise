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
import type { ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Round icon button for list toolbars (search, filter, display), on the right of the view pills. */
export const TOOLBAR_TOOL_CLASS =
  "size-7 rounded-full border border-border text-muted-foreground hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground";

/** An icon tool with a tooltip; the wrapper span lets menu and popover triggers keep their own render. */
export function ToolbarTool({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Box tagName="span" display="inline-flex" />}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
