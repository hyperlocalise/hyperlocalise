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
import * as SDK from "@ui-sdk/react/scroll-area";

import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "children" | "className"
> & {
  children?: React.ReactNode;
  className?: string;
};

/** Scrolls its content, with thin scrollbars and a fade at each edge that has more behind it. */
function ScrollArea({ className, children, ...props }: SlotProps<typeof SDK.ScrollArea>) {
  return (
    <SDK.ScrollArea className={cn("relative overflow-hidden", className)} {...props}>
      <SDK.ScrollAreaViewport className="focus-ring size-full rounded-[inherit]">
        <SDK.ScrollAreaContent>{children}</SDK.ScrollAreaContent>
      </SDK.ScrollAreaViewport>
      <ScrollBar />
      <SDK.ScrollAreaCorner />
      <ScrollFade edge="y-start" className="inset-x-0 top-0 bg-linear-to-b" />
      <ScrollFade edge="y-end" className="inset-x-0 bottom-0 bg-linear-to-t" />
      <ScrollFade edge="x-start" className="inset-y-0 start-0 bg-linear-to-r rtl:bg-linear-to-l" />
      <ScrollFade edge="x-end" className="inset-y-0 end-0 bg-linear-to-l rtl:bg-linear-to-r" />
    </SDK.ScrollArea>
  );
}

function ScrollBar({
  className,
  orientation = "vertical",
  ...props
}: SlotProps<typeof SDK.ScrollAreaScrollbar>) {
  return (
    <SDK.ScrollAreaScrollbar
      orientation={orientation}
      className={cn(
        "flex p-px opacity-0 transition-[background-color,opacity] duration-feedback ease-out-quint hover:bg-muted data-visible:opacity-100",
        orientation === "vertical" && "w-2.5 border-s border-s-transparent",
        orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent",
        className,
      )}
      {...props}
    >
      <SDK.ScrollAreaThumb
        className={cn(
          "relative flex-1 rounded-full bg-border transition-[scale]",
          orientation === "vertical" && "active:scale-y-95",
          orientation === "horizontal" && "active:scale-x-98",
        )}
      />
    </SDK.ScrollAreaScrollbar>
  );
}

/** Grows with the distance scrolled past its edge, up to 30px, so scrolling never renders React. */
function ScrollFade({
  edge,
  className,
}: {
  edge: "y-start" | "y-end" | "x-start" | "x-end";
  className: string;
}) {
  const distance = `--scroll-area-overflow-${edge}`;
  const size = `min(var(${distance}, 0px), 30px)`;

  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute z-10 from-background to-transparent", className)}
      style={{ [distance]: "inherit", [edge.startsWith("y") ? "height" : "width"]: size }}
    />
  );
}

export { ScrollArea, ScrollBar };
