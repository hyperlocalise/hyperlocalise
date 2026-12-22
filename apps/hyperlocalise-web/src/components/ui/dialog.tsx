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
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { FormattedMessage } from "react-intl";

import { type LayoutSpace, gapClassNames, paddingClassNames } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import { XIcon } from "@phosphor-icons/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dialogMessages } from "@/components/ui/dialog.messages";
import {
  ModalPanelContext,
  ModalPortalContext,
  useModalPanel,
  usePopoutPortalContainer,
} from "@/components/ui/popout-document";
import { useEscapeAfterNestedPopup } from "@/components/ui/top-layer-escape";

function Dialog({ onOpenChange, ...props }: DialogPrimitive.Root.Props) {
  const handleOpenChange = useEscapeAfterNestedPopup(onOpenChange);
  return <DialogPrimitive.Root data-slot="dialog" onOpenChange={handleOpenChange} {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ container, children, className, ...props }: DialogPrimitive.Portal.Props) {
  const popoutContainer = usePopoutPortalContainer();
  return (
    <DialogPrimitive.Portal
      data-slot="dialog-portal"
      container={container === undefined ? popoutContainer : container}
      className={(state) =>
        cn("relative z-modal", typeof className === "function" ? className(state) : className)
      }
      {...props}
    >
      <ModalPortalContext value>{children}</ModalPortalContext>
    </DialogPrimitive.Portal>
  );
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-overlay bg-overlay transition-opacity duration-enter ease-out-quint data-ending-style:opacity-0 data-ending-style:duration-exit data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs",
        className,
      )}
      {...props}
    />
  );
}

const dialogSizeClassNames = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-xl",
  "2xl": "sm:max-w-2xl",
  "3xl": "sm:max-w-3xl",
  "4xl": "sm:max-w-4xl",
  "5xl": "sm:max-w-5xl",
} as const;

export type DialogSize = keyof typeof dialogSizeClassNames;

const dialogScrollClassNames = {
  none: undefined,
  content: "max-h-[90dvh] overflow-y-auto",
  body: "flex max-h-[90dvh] flex-col overflow-hidden",
} as const;

export type DialogScroll = keyof typeof dialogScrollClassNames;

function DialogContent({
  className,
  size = "md",
  scroll = "none",
  padding = "3u",
  spacing = "3u",
  portalContainer,
  children,
  showCloseButton = true,
  ref,
  ...props
}: DialogPrimitive.Popup.Props & {
  portalContainer?: DialogPrimitive.Portal.Props["container"];
  /** Maximum width from the `sm` breakpoint up. Phones always get the full width. */
  size?: DialogSize;
  /**
   * How a dialog taller than the screen scrolls. `content` scrolls the whole panel. `body` keeps
   * the header and footer in place and scrolls the `DialogBody` between them.
   */
  scroll?: DialogScroll;
  padding?: LayoutSpace;
  /** Gap between the header, body and footer. */
  spacing?: LayoutSpace;
  showCloseButton?: boolean;
}) {
  const [panel, panelRef] = useModalPanel(ref);
  return (
    <DialogPortal container={portalContainer}>
      <DialogOverlay />
      <DialogPrimitive.Popup
        ref={panelRef}
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 start-1/2 z-dialog grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 rounded-lg bg-surface-raised text-sm text-popover-foreground shadow-raised ring-1 ring-border transition-[opacity,scale] duration-enter ease-out-quint data-ending-style:duration-exit motion-reduce:transition-opacity outline-none data-starting-style:opacity-0 data-ending-style:opacity-0 motion-safe:data-starting-style:scale-95 motion-safe:data-ending-style:scale-95",
          dialogSizeClassNames[size],
          paddingClassNames[padding],
          gapClassNames[spacing],
          dialogScrollClassNames[scroll],
          className,
        )}
        {...props}
      >
        <ModalPanelContext value={panel}>{children}</ModalPanelContext>
        {showCloseButton && (
          <Tooltip>
            <TooltipTrigger
              render={
                <DialogPrimitive.Close
                  data-slot="dialog-close"
                  render={
                    <Button variant="ghost" className="absolute top-4 end-4" size="icon-sm">
                      <XIcon />
                      <span className="sr-only">
                        <FormattedMessage {...dialogMessages.close} />
                      </span>
                    </Button>
                  }
                />
              }
            />
            <TooltipContent side="bottom" align="end">
              <FormattedMessage {...dialogMessages.close} />
            </TooltipContent>
          </Tooltip>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-header" className={cn("flex flex-col gap-2", className)} {...props} />
  );
}

/** The part of a `scroll="body"` dialog that scrolls. */
function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      // The negative margin keeps focus rings of full-width fields inside the scroll area.
      className={cn("-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          <FormattedMessage {...dialogMessages.close} />
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-base leading-none font-semibold text-balance", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm leading-6 text-pretty text-muted-foreground antialiased *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
