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
import * as ResizablePrimitive from "react-resizable-panels";

import {
  hideBelowClassNames,
  type LayoutBreakpoint,
  type WithoutStyling,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

/**
 * Panels whose widths, or heights, people set by dragging the line between them. For a workspace
 * that people keep open. For a layout with set widths, use `Columns`.
 */
function ResizablePanelGroup(props: WithoutStyling<ResizablePrimitive.GroupProps>) {
  return (
    <ResizablePrimitive.Group
      {...withoutLayoutOverrides(props)}
      data-slot="resizable-panel-group"
      className="flex h-full min-h-0 w-full flex-1 overflow-hidden aria-[orientation=vertical]:flex-col"
    />
  );
}

function ResizablePanel(props: WithoutStyling<ResizablePrimitive.PanelProps>) {
  return (
    <ResizablePrimitive.Panel
      {...withoutLayoutOverrides(props)}
      data-slot="resizable-panel"
      className="min-h-0 min-w-0 overflow-hidden"
    />
  );
}

function ResizableHandle({
  withHandle,
  hideBelow,
  ...props
}: WithoutStyling<ResizablePrimitive.SeparatorProps> & {
  /** Shows a grip in the middle of the line, so people notice that it moves. */
  withHandle?: boolean;
  /** Hides the line on narrower screens, where only one of the panels shows. */
  hideBelow?: LayoutBreakpoint;
}) {
  return (
    <ResizablePrimitive.Separator
      {...withoutLayoutOverrides(props)}
      data-slot="resizable-handle"
      className={cn(
        "relative flex w-px items-center justify-center bg-border ring-offset-background after:absolute after:inset-y-0 after:start-1/2 after:w-1 after:-translate-x-1/2 rtl:after:translate-x-1/2 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:start-0 aria-[orientation=horizontal]:after:h-1 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:translate-x-0 rtl:aria-[orientation=horizontal]:after:-translate-x-0 aria-[orientation=horizontal]:after:-translate-y-1/2 [&[aria-orientation=horizontal]>div]:rotate-90",
        hideBelow && hideBelowClassNames[hideBelow],
      )}
    >
      {withHandle && <div className="z-10 flex h-6 w-1 shrink-0 rounded-lg bg-border" />}
    </ResizablePrimitive.Separator>
  );
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup };
