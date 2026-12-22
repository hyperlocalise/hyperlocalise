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
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import { XIcon } from "@phosphor-icons/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { sheetMessages } from "@/components/ui/sheet.messages";
import { ModalPortalContext, usePopoutPortalContainer } from "@/components/ui/popout-document";
import { useEscapeAfterNestedPopup } from "@/components/ui/top-layer-escape";

function Sheet({ onOpenChange, ...props }: SheetPrimitive.Root.Props) {
  const handleOpenChange = useEscapeAfterNestedPopup(onOpenChange);
  return <SheetPrimitive.Root data-slot="sheet" onOpenChange={handleOpenChange} {...props} />;
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ container, children, className, ...props }: SheetPrimitive.Portal.Props) {
  const popoutContainer = usePopoutPortalContainer();
  return (
    <SheetPrimitive.Portal
      data-slot="sheet-portal"
      container={container === undefined ? popoutContainer : container}
      className={(state) =>
        cn("relative z-modal", typeof className === "function" ? className(state) : className)
      }
      {...props}
    >
      <ModalPortalContext value>{children}</ModalPortalContext>
    </SheetPrimitive.Portal>
  );
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 isolate z-overlay bg-overlay transition-opacity duration-enter ease-out-quint data-ending-style:opacity-0 data-ending-style:duration-exit data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs",
        className,
      )}
      {...props}
    />
  );
}

function SheetContent({
  className,
  portalContainer,
  children,
  side = "right",
  showCloseButton = true,
  ...props
}: SheetPrimitive.Popup.Props & {
  portalContainer?: SheetPrimitive.Portal.Props["container"];
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
}) {
  return (
    <SheetPortal container={portalContainer}>
      <SheetOverlay />
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "fixed z-dialog flex flex-col bg-surface-raised bg-clip-padding text-sm text-popover-foreground shadow-raised transition-[opacity,translate] duration-enter ease-out-quint data-ending-style:opacity-0 data-ending-style:duration-exit data-starting-style:opacity-0 motion-reduce:transition-opacity data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:data-ending-style:motion-safe:translate-y-[2.5rem] data-[side=bottom]:data-starting-style:motion-safe:translate-y-[2.5rem] data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-e data-[side=left]:data-ending-style:motion-safe:translate-x-[-2.5rem] rtl:data-[side=left]:data-ending-style:motion-safe:-translate-x-[-2.5rem] data-[side=left]:data-starting-style:motion-safe:translate-x-[-2.5rem] rtl:data-[side=left]:data-starting-style:motion-safe:-translate-x-[-2.5rem] data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-s data-[side=right]:data-ending-style:motion-safe:translate-x-[2.5rem] rtl:data-[side=right]:data-ending-style:motion-safe:-translate-x-[2.5rem] data-[side=right]:data-starting-style:motion-safe:translate-x-[2.5rem] rtl:data-[side=right]:data-starting-style:motion-safe:-translate-x-[2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-ending-style:motion-safe:translate-y-[-2.5rem] data-[side=top]:data-starting-style:motion-safe:translate-y-[-2.5rem] data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <Tooltip>
            <TooltipTrigger
              render={
                <SheetPrimitive.Close
                  data-slot="sheet-close"
                  render={
                    <Button variant="ghost" className="absolute top-4 end-4" size="icon-sm">
                      <XIcon />
                      <span className="sr-only">
                        <FormattedMessage {...sheetMessages.close} />
                      </span>
                    </Button>
                  }
                />
              }
            />
            <TooltipContent side="bottom" align="end">
              <FormattedMessage {...sheetMessages.close} />
            </TooltipContent>
          </Tooltip>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-6", className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-6", className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("text-base font-semibold text-balance text-foreground", className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
