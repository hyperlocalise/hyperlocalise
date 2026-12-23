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
import * as SDK from "@ui-sdk/react/hover-card";

import { useTopLayerContainer } from "@/components/ui/popout-document";
import { POPUP_MOTION_CLASS_NAME } from "@/components/ui/popup-motion";
import { cn } from "@/lib/primitives/cn";

type HoverCardProps = Omit<SDK.HoverCardProps, "delay"> & {
  /** Milliseconds the pointer or keyboard focus rests on the trigger before the card opens. */
  openDelay?: number;
};

/**
 * A preview of what a link or name leads to. Touch screens can't hover, so never put anything here
 * that can't be found elsewhere. For a few words, use `Tooltip`. For something to press, `Popover`.
 */
function HoverCard({ openDelay, ...props }: HoverCardProps) {
  return <SDK.HoverCard delay={openDelay} {...props} />;
}

function HoverCardTrigger(props: React.ComponentProps<typeof SDK.HoverCardTrigger>) {
  return <SDK.HoverCardTrigger {...props} />;
}

type HoverCardContentProps = Omit<
  React.ComponentProps<typeof SDK.HoverCardContent>,
  "className"
> & {
  className?: string;
};

function HoverCardContent({
  className,
  side = "bottom",
  sideOffset = 4,
  align = "center",
  alignOffset = 4,
  container,
  ...props
}: HoverCardContentProps) {
  const defaultContainer = useTopLayerContainer();
  return (
    <SDK.HoverCardContent
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      container={container ?? defaultContainer}
      className={cn(
        "w-72 rounded-2xl bg-popover p-4 text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-hidden",
        POPUP_MOTION_CLASS_NAME,
        className,
      )}
      {...props}
    />
  );
}

export { HoverCard, HoverCardTrigger, HoverCardContent };
