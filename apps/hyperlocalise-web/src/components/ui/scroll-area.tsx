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

const MAX_HEIGHT_CLASS_NAMES = {
  none: undefined,
  small: "max-h-40",
  medium: "max-h-64",
  large: "max-h-96",
} as const;

type ScrollAreaProps = SlotProps<typeof SDK.ScrollArea> & {
  /** The area grows with its content up to this height, then scrolls. */
  maxHeight?: keyof typeof MAX_HEIGHT_CLASS_NAMES;
  /** `contain` stops the page behind from scrolling at the end. For dialogs and popups. */
  overscroll?: "auto" | "contain";
  /**
   * A keyboard can reach the area to scroll it when nothing inside takes focus. Turn this off when
   * the content has its own keys, such as the options of a list.
   */
  tabStop?: boolean;
  /**
   * The list part of a ui-sdk picker, to use as the scroller in place of `children`. ui-sdk only
   * brings a highlighted option into view when the list itself scrolls.
   */
  list?: React.ReactElement;
};

/**
 * Scrolls its content, with thin scrollbars. Content blurs and fades at each edge that has more
 * past it: at the bottom while there is more to read, and at the top once scrolled down.
 */
function ScrollArea({
  className,
  maxHeight = "none",
  overscroll = "auto",
  tabStop = true,
  list,
  children,
  ...props
}: ScrollAreaProps) {
  return (
    <SDK.ScrollArea
      className={cn(
        "scroll-edge-root relative isolate flex min-w-0 flex-col overflow-hidden",
        // The focus ring is drawn above the edges, or they would blur it.
        "after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-[inherit] after:ring-ring after:ring-inset has-[>[data-slot=scroll-area-viewport]:focus-visible]:after:ring-2",
        MAX_HEIGHT_CLASS_NAMES[maxHeight],
        className,
      )}
      {...props}
    >
      <SDK.ScrollAreaViewport
        {...(list && { render: list, tabIndex: -1 })}
        // ui-sdk always gives the viewport a tabindex, and a menu may only hold its items and groups
        // of them.
        {...(!list && !tabStop && { role: "group", tabIndex: -1 })}
        className={cn(
          "scroll-edge-viewport min-h-0 w-full flex-1 rounded-[inherit] outline-none",
          overscroll === "contain" && "overscroll-contain",
          list && "overflow-x-hidden!",
        )}
      >
        {list ? undefined : <SDK.ScrollAreaContent>{children}</SDK.ScrollAreaContent>}
      </SDK.ScrollAreaViewport>
      <div aria-hidden className="scroll-edge" data-edge="y-start" />
      <div aria-hidden className="scroll-edge" data-edge="y-end" />
      <div aria-hidden className="scroll-edge" data-edge="x-start" />
      <div aria-hidden className="scroll-edge" data-edge="x-end" />
      <ScrollBar />
      <SDK.ScrollAreaCorner />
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
        "z-20 flex p-px opacity-0 transition-[background-color,opacity] duration-feedback ease-out-quint hover:bg-muted data-visible:opacity-100",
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

export { ScrollArea, ScrollBar };
