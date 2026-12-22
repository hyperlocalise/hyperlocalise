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
import * as SDK from "@ui-sdk/react/drawer";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { XIcon } from "@phosphor-icons/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { sheetMessages } from "@/components/ui/sheet.messages";
import {
  ModalPanelContext,
  ModalPortalContext,
  useHydrated,
  useModalPanel,
  useTopLayerContainer,
} from "@/components/ui/popout-document";

type SheetSide = NonNullable<SDK.DrawerProps["side"]>;

const SheetSideContext = React.createContext<SheetSide>("end");

/**
 * A panel from the edge of the screen. `side="end"` is the right in English and the left in Arabic.
 * It can be swiped away on touch screens. Renders at the end of the page, or of the modal around
 * it. Pass `container` to keep the theme of a light or dark area.
 */
function Sheet({ side = "end", container, children, ...props }: SDK.DrawerProps) {
  const defaultContainer = useTopLayerContainer();
  return (
    <SDK.Drawer side={side} container={container ?? defaultContainer} {...props}>
      <SheetSideContext value={side}>{children}</SheetSideContext>
    </SDK.Drawer>
  );
}

function SheetTrigger(props: React.ComponentProps<typeof SDK.DrawerTrigger>) {
  return <SDK.DrawerTrigger {...props} />;
}

function SheetClose(props: React.ComponentProps<typeof SDK.DrawerClose>) {
  return <SDK.DrawerClose {...props} />;
}

function SheetContent({
  className,
  children,
  scroll = "none",
  showCloseButton = true,
  ref,
  ...props
}: Omit<React.ComponentProps<typeof SDK.DrawerContent>, "children" | "className" | "container"> & {
  className?: string;
  children?: React.ReactNode;
  /**
   * `content` scrolls everything in the sheet together. To keep the header and footer in place,
   * leave this out and put the part between them in a `SheetBody`.
   */
  scroll?: "none" | "content";
  showCloseButton?: boolean;
}) {
  const side = React.useContext(SheetSideContext);
  const [panel, panelRef] = useModalPanel(ref);
  const closeButton = showCloseButton && (
    <Tooltip>
      <TooltipTrigger
        render={
          <SDK.DrawerClose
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
  );
  // The server has no page to render it into.
  if (!useHydrated()) return null;
  return (
    <>
      <SDK.DrawerBackdrop className="bg-overlay supports-backdrop-filter:backdrop-blur-xs" />
      <SDK.DrawerContent
        ref={panelRef}
        className={cn(
          // ui-sdk places and slides it. Moving it here too would fight a swipe.
          "relative flex flex-col bg-surface-raised bg-clip-padding text-sm text-popover-foreground shadow-raised outline-none data-[side=top]:border-b data-[side=right]:border-l data-[side=bottom]:border-t data-[side=left]:border-r",
          side === "top" || side === "bottom" ? "h-auto w-full" : "h-full w-3/4 sm:max-w-sm",
          className,
        )}
        {...props}
      >
        <ModalPortalContext value>
          <ModalPanelContext value={panel}>
            {scroll === "content" ? (
              <ScrollArea overscroll="contain" className="min-h-0 flex-1">
                <div className="relative flex flex-col">
                  {children}
                  {closeButton}
                </div>
              </ScrollArea>
            ) : (
              <>
                {children}
                {closeButton}
              </>
            )}
          </ModalPanelContext>
        </ModalPortalContext>
      </SDK.DrawerContent>
    </>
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

/** The part between the header and the footer. It scrolls while they stay in place. */
function SheetBody(props: Omit<React.ComponentProps<"div">, "className" | "style">) {
  return (
    <ScrollArea overscroll="contain" className="min-h-0 flex-1">
      <div {...props} data-slot="sheet-body" className="px-6 pb-6" />
    </ScrollArea>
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

function SheetTitle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof SDK.DrawerTitle>, "className"> & { className?: string }) {
  return (
    <SDK.DrawerTitle
      className={cn("text-base font-semibold text-balance text-foreground", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: Omit<React.ComponentProps<typeof SDK.DrawerDescription>, "className"> & {
  className?: string;
}) {
  return (
    <SDK.DrawerDescription className={cn("text-sm text-muted-foreground", className)} {...props} />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
