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

import {
  type LayoutSpace,
  paddingClassNames,
  type WithoutStyling,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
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

/** Renders a link. For anything else pass `render`, such as a `Button` that has its own look. */
function HoverCardTrigger(
  props: WithoutStyling<React.ComponentProps<typeof SDK.HoverCardTrigger>>,
) {
  return <SDK.HoverCardTrigger {...withoutLayoutOverrides(props)} data-slot="hover-card-trigger" />;
}

const widthClassNames = {
  /** As wide as its content, for a line or two. */
  auto: "w-auto min-w-44",
  md: "w-72",
  /** For rows with a name, a detail and a time, such as a `HoverPreview`. */
  lg: "w-96",
} as const;

type HoverCardContentProps<Payload> = WithoutStyling<
  React.ComponentProps<typeof SDK.HoverCardContent<Payload>>
> & {
  width?: keyof typeof widthClassNames;
  padding?: LayoutSpace;
};

function HoverCardContent<Payload = unknown>({
  width = "md",
  padding = "2u",
  side = "bottom",
  sideOffset = 4,
  align = "center",
  alignOffset = 4,
  container,
  ...props
}: HoverCardContentProps<Payload>) {
  const defaultContainer = useTopLayerContainer();
  return (
    <SDK.HoverCardContent
      {...withoutLayoutOverrides(props)}
      data-slot="hover-card-content"
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      container={container ?? defaultContainer}
      className={cn(
        "rounded-2xl bg-popover text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-hidden",
        POPUP_MOTION_CLASS_NAME,
        widthClassNames[width],
        paddingClassNames[padding],
      )}
    />
  );
}

/** Lets several triggers share one card, so moving from one to the next swaps what it shows. */
const createHoverCardController = SDK.createHoverCardController;

export { HoverCard, HoverCardTrigger, HoverCardContent, createHoverCardController };
