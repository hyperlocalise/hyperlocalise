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
import * as React from "react";
import * as SDK from "@ui-sdk/react/popover";

import {
  type LayoutSpace,
  type WithoutStyling,
  gapClassNames,
  paddingClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { POPUP_MOTION_CLASS_NAME } from "@/components/ui/popup-motion";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = WithoutStyling<React.ComponentProps<T>>;

/**
 * A few fields or details beside the button that opens them. For a list of actions, use
 * `DropdownMenu`, and for text shown on hover, `Tooltip` or `HoverCard`. `presentation="auto"` shows
 * a sheet on small touch screens.
 */
function Popover(props: SDK.PopoverProps) {
  return <SDK.Popover {...props} />;
}

/** Has no look of its own. Pass `render` with a `Button`, or another control of your own. */
function PopoverTrigger(props: SlotProps<typeof SDK.PopoverTrigger>) {
  return <SDK.PopoverTrigger {...withoutLayoutOverrides(props)} />;
}

const popoverWidthClassNames = {
  auto: "w-auto",
  /** As wide as the trigger. */
  anchor: "w-(--anchor-width)",
  sm: "w-64",
  md: "w-72",
  lg: "w-80",
  xl: "w-96",
  "2xl": "w-md",
} as const;

export type PopoverWidth = keyof typeof popoverWidthClassNames;

const popoverOverflowClassNames = {
  visible: "",
  auto: "max-h-(--available-height) overflow-y-auto",
  hidden: "max-h-(--available-height) overflow-hidden",
} as const;

function PopoverContent({
  width = "md",
  padding = "2u",
  spacing = "2u",
  overflow = "visible",
  animated = true,
  align = "center",
  side = "bottom",
  sideOffset = 4,
  container,
  ...props
}: SlotProps<typeof SDK.PopoverContent> & {
  width?: PopoverWidth;
  padding?: LayoutSpace;
  /** Gap between the direct children. */
  spacing?: LayoutSpace;
  /**
   * `auto` scrolls content that is taller than the room on the screen. `hidden` is for a child that
   * scrolls itself.
   */
  overflow?: keyof typeof popoverOverflowClassNames;
  /** Turn it off for a popover opened from the keyboard. */
  animated?: boolean;
}) {
  const defaultContainer = useTopLayerContainer();
  return (
    <SDK.PopoverContent
      {...withoutLayoutOverrides(props)}
      align={align}
      side={side}
      sideOffset={sideOffset}
      container={container ?? defaultContainer}
      className={cn(
        "flex max-w-(--available-width) flex-col rounded-2xl bg-popover text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-hidden",
        POPUP_MOTION_CLASS_NAME,
        // A sheet on small touch screens, with `presentation="auto"`. ui-sdk slides it in.
        "data-[presentation=sheet]:max-h-[85dvh] data-[presentation=sheet]:w-auto data-[presentation=sheet]:max-w-none data-[presentation=sheet]:overflow-y-auto data-[presentation=sheet]:rounded-b-none",
        popoverWidthClassNames[width],
        paddingClassNames[padding],
        gapClassNames[spacing],
        popoverOverflowClassNames[overflow],
        !animated && "transition-none",
      )}
    />
  );
}

function PopoverHeader(props: SlotProps<"div">) {
  return (
    <div
      data-slot="popover-header"
      {...withoutLayoutOverrides(props)}
      className="flex flex-col gap-1 text-sm wrap-anywhere"
    />
  );
}

function PopoverTitle({
  visuallyHidden = false,
  ...props
}: SlotProps<typeof SDK.PopoverTitle> & {
  /** Names the popover for screen readers only. */
  visuallyHidden?: boolean;
}) {
  return (
    <SDK.PopoverTitle
      {...withoutLayoutOverrides(props)}
      className={visuallyHidden ? "sr-only" : "text-sm font-semibold text-balance"}
    />
  );
}

function PopoverDescription(props: SlotProps<typeof SDK.PopoverDescription>) {
  return (
    <SDK.PopoverDescription {...withoutLayoutOverrides(props)} className="text-muted-foreground" />
  );
}

/** Closes the popover around it. Pass `render` to use a button of your own. */
function PopoverClose(props: SlotProps<typeof SDK.PopoverClose>) {
  return <SDK.PopoverClose {...withoutLayoutOverrides(props)} />;
}

/** Opens and closes a popover from code, or connects triggers outside it. */
const createPopoverController = SDK.createPopoverController;
type PopoverController<Payload = unknown> = SDK.PopoverController<Payload>;

export {
  createPopoverController,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
};
export type { PopoverController };
