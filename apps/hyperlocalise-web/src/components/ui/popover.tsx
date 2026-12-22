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
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";

import { type LayoutSpace, gapClassNames, paddingClassNames } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { usePopoutPortalContainer } from "@/components/ui/popout-document";
import { useEscapeAfterNestedPopup } from "@/components/ui/top-layer-escape";

function Popover({ onOpenChange, ...props }: PopoverPrimitive.Root.Props) {
  const handleOpenChange = useEscapeAfterNestedPopup(onOpenChange);
  return <PopoverPrimitive.Root data-slot="popover" onOpenChange={handleOpenChange} {...props} />;
}

function PopoverTrigger({
  render,
  children,
  ...props
}: PopoverPrimitive.Trigger.Props & {
  render?: React.ComponentProps<typeof PopoverPrimitive.Trigger>["render"];
}) {
  return (
    <PopoverPrimitive.Trigger data-slot="popover-trigger" render={render} {...props}>
      {children}
    </PopoverPrimitive.Trigger>
  );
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
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  anchor,
  ...props
}: PopoverPrimitive.Popup.Props &
  Pick<
    PopoverPrimitive.Positioner.Props,
    "align" | "alignOffset" | "anchor" | "side" | "sideOffset"
  > & {
    width?: PopoverWidth;
    padding?: LayoutSpace;
    /** Gap between the direct children. */
    spacing?: LayoutSpace;
  }) {
  const popoutContainer = usePopoutPortalContainer();
  return (
    <PopoverPrimitive.Portal container={popoutContainer}>
      <PopoverPrimitive.Positioner
        anchor={anchor}
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-popover"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            "flex max-w-(--available-width) origin-(--transform-origin) flex-col rounded-2xl bg-popover text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-hidden duration-enter data-closed:duration-exit motion-safe:data-[side=bottom]:slide-in-from-top-2 motion-safe:data-[side=inline-end]:slide-in-from-start-2 motion-safe:data-[side=inline-start]:slide-in-from-end-2 motion-safe:data-[side=left]:slide-in-from-right-2 motion-safe:data-[side=right]:slide-in-from-left-2 motion-safe:data-[side=top]:slide-in-from-bottom-2 ease-out-quint data-open:animate-in data-open:fade-in-0 motion-safe:data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 motion-safe:data-closed:zoom-out-95",
            popoverWidthClassNames[width],
            paddingClassNames[padding],
            gapClassNames[spacing],
            className,
          )}
          {...props}
        />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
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

function PopoverTitle({ className, ...props }: PopoverPrimitive.Title.Props) {
  return (
    <PopoverPrimitive.Title
      data-slot="popover-title"
      className={cn("text-base font-semibold text-balance", className)}
      {...props}
    />
  );
}

function PopoverDescription({ className, ...props }: PopoverPrimitive.Description.Props) {
  return (
    <PopoverPrimitive.Description
      data-slot="popover-description"
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  );
}

export { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger };
