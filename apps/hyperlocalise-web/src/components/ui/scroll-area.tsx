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

import {
  type LayoutSpace,
  paddingXClassNames,
  withoutLayoutOverrides,
  type WithoutStyling,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  WithoutStyling<React.ComponentProps<T>>,
  "children"
> & {
  children?: React.ReactNode;
};

const HEIGHT_CLASS_NAMES = {
  content: undefined,
  fill: "h-full min-h-0 flex-1",
  medium: "h-64",
  large: "h-[min(24rem,45dvh)]",
} as const;

const MAX_HEIGHT_CLASS_NAMES = {
  none: undefined,
  xsmall: "max-h-24",
  small: "max-h-40",
  medium: "max-h-64",
  large: "max-h-96",
  screen: "max-h-[60dvh]",
} as const;

/** `outline` and `card` match `List` and `Table`. */
const FRAME_CLASS_NAMES = {
  none: undefined,
  outline: "rounded-xl border border-border",
  card: "rounded-xl border border-border bg-card",
  /** A floating list, such as the suggestions under a text cursor. */
  popover:
    "w-80 rounded-xl border border-border bg-popover text-popover-foreground shadow-floating",
  /** Follows the rounded corners of the panel it fills. */
  inherit: "rounded-[inherit]",
} as const;

const BLEED_CLASS_NAMES = {
  "0": undefined,
  "0.5u": "-mx-1",
  "1u": "-mx-2",
  "3u": "-mx-6",
} as const satisfies Partial<Record<LayoutSpace, string | undefined>>;

type ScrollAreaProps = SlotProps<typeof SDK.ScrollArea> & {
  /**
   * `fill` takes the space its parent has left. `medium` and `large` are set heights, for results
   * that would otherwise resize the dialog around them.
   */
  height?: keyof typeof HEIGHT_CLASS_NAMES;
  /** The area grows with its content up to this height, then scrolls. */
  maxHeight?: keyof typeof MAX_HEIGHT_CLASS_NAMES;
  frame?: keyof typeof FRAME_CLASS_NAMES;
  /**
   * Widens the area past its parent's sides and pads the content by the same amount, so focus rings
   * and row highlights at the edges aren't cut off.
   */
  bleed?: keyof typeof BLEED_CLASS_NAMES;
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
  height = "content",
  maxHeight = "none",
  frame = "none",
  bleed = "0",
  overscroll = "auto",
  tabStop = true,
  list,
  children,
  ...props
}: ScrollAreaProps) {
  return (
    <SDK.ScrollArea
      {...withoutLayoutOverrides(props)}
      className={cn(
        "scroll-edge-root relative isolate flex min-w-0 flex-col overflow-hidden",
        // The focus ring is drawn above the edges, or they would blur it.
        "after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-[inherit] after:ring-ring after:ring-inset has-[>[data-slot=scroll-area-viewport]:focus-visible]:after:ring-2",
        HEIGHT_CLASS_NAMES[height],
        MAX_HEIGHT_CLASS_NAMES[maxHeight],
        FRAME_CLASS_NAMES[frame],
        BLEED_CLASS_NAMES[bleed],
        // An empty list would hold the space open.
        height === "fill" && list && "has-[>[data-slot=command-list]:empty]:hidden",
      )}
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
        {list ? undefined : (
          <SDK.ScrollAreaContent className={bleed === "0" ? undefined : paddingXClassNames[bleed]}>
            {children}
          </SDK.ScrollAreaContent>
        )}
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
  orientation = "vertical",
  ...props
}: SlotProps<typeof SDK.ScrollAreaScrollbar>) {
  return (
    <SDK.ScrollAreaScrollbar
      {...withoutLayoutOverrides(props)}
      orientation={orientation}
      className={cn(
        "z-20 flex p-px opacity-0 transition-[background-color,opacity] duration-feedback ease-out-quint hover:bg-muted data-visible:opacity-100",
        orientation === "vertical" && "w-2.5 border-s border-s-transparent",
        orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent",
      )}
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
