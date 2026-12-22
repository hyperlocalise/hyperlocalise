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

import { type LayoutSpace, gapClassNames, paddingClassNames } from "@/components/ui/layout/tokens";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { POPUP_MOTION_CLASS_NAME } from "@/components/ui/popup-motion";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<React.ComponentProps<T>, "className"> & {
  className?: string;
};

/** Opens from a trigger. `presentation="auto"` shows a sheet on small touch screens. */
function Popover(props: SDK.PopoverProps) {
  return <SDK.Popover {...props} />;
}

function PopoverTrigger(props: React.ComponentProps<typeof SDK.PopoverTrigger>) {
  return <SDK.PopoverTrigger {...props} />;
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

function PopoverContent({
  className,
  width = "md",
  padding = "2u",
  spacing = "2u",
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
}) {
  const defaultContainer = useTopLayerContainer();
  return (
    <SDK.PopoverContent
      align={align}
      side={side}
      sideOffset={sideOffset}
      container={container ?? defaultContainer}
      className={cn(
        "flex max-w-(--available-width) flex-col rounded-2xl bg-popover text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-hidden",
        POPUP_MOTION_CLASS_NAME,
        // The top layer would keep it above a Base UI dialog. Remove with HL-1801.
        "data-base-ui-inert:aria-hidden:hidden",
        // A sheet on small touch screens, with `presentation="auto"`. ui-sdk slides it in.
        "data-[presentation=sheet]:max-h-[85dvh] data-[presentation=sheet]:w-auto data-[presentation=sheet]:max-w-none data-[presentation=sheet]:overflow-y-auto data-[presentation=sheet]:rounded-b-none",
        popoverWidthClassNames[width],
        paddingClassNames[padding],
        gapClassNames[spacing],
        className,
      )}
      {...props}
    />
  );
}

function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="popover-header"
      className={cn("flex flex-col gap-1 text-sm", className)}
      {...props}
    />
  );
}

function PopoverTitle({ className, ...props }: SlotProps<typeof SDK.PopoverTitle>) {
  return (
    <SDK.PopoverTitle
      className={cn("text-base font-semibold text-balance", className)}
      {...props}
    />
  );
}

function PopoverDescription({ className, ...props }: SlotProps<typeof SDK.PopoverDescription>) {
  return <SDK.PopoverDescription className={cn("text-muted-foreground", className)} {...props} />;
}

/** Closes the popover around it. Pass `render` to use a button of your own. */
function PopoverClose(props: React.ComponentProps<typeof SDK.PopoverClose>) {
  return <SDK.PopoverClose {...props} />;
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
