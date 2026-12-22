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
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import {
  ModalPanelContext,
  ModalPortalContext,
  useModalPanel,
  usePopoutPortalContainer,
} from "@/components/ui/popout-document";
import { useEscapeAfterNestedPopup } from "@/components/ui/top-layer-escape";

function AlertDialog({ onOpenChange, ...props }: AlertDialogPrimitive.Root.Props) {
  const handleOpenChange = useEscapeAfterNestedPopup(onOpenChange);
  return (
    <AlertDialogPrimitive.Root
      data-slot="alert-dialog"
      onOpenChange={handleOpenChange}
      {...props}
    />
  );
}

/** Unstyled. Pass a `Button` or another control as `render`. */
function AlertDialogTrigger(props: WithoutStyling<AlertDialogPrimitive.Trigger.Props>) {
  return (
    <AlertDialogPrimitive.Trigger
      data-slot="alert-dialog-trigger"
      {...withoutLayoutOverrides(props)}
    />
  );
}

function AlertDialogPortal({
  container,
  children,
  ...props
}: WithoutStyling<AlertDialogPrimitive.Portal.Props>) {
  const popoutContainer = usePopoutPortalContainer();
  return (
    <AlertDialogPrimitive.Portal
      {...withoutLayoutOverrides(props)}
      data-slot="alert-dialog-portal"
      container={container === undefined ? popoutContainer : container}
      className="relative z-modal"
    >
      <ModalPortalContext value>{children}</ModalPortalContext>
    </AlertDialogPrimitive.Portal>
  );
}

function AlertDialogOverlay(props: WithoutStyling<AlertDialogPrimitive.Backdrop.Props>) {
  return (
    <AlertDialogPrimitive.Backdrop
      {...withoutLayoutOverrides(props)}
      data-slot="alert-dialog-overlay"
      className="fixed inset-0 isolate z-overlay bg-overlay transition-opacity duration-enter ease-out-quint data-ending-style:opacity-0 data-ending-style:duration-exit data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs"
    />
  );
}

const alertDialogSizeClassNames = {
  sm: "max-w-xs",
  default: "max-w-xs sm:max-w-md",
  xl: "max-w-xs sm:max-w-xl",
} as const;

/**
 * The panel of a confirmation. Like every part in this file it takes no `className` or `style`;
 * use the props, or change the layout of the children.
 */
function AlertDialogContent({
  portalContainer,
  size = "default",
  children,
  ref,
  ...props
}: WithoutStyling<AlertDialogPrimitive.Popup.Props> & {
  portalContainer?: AlertDialogPrimitive.Portal.Props["container"];
  /** `xl` is for a confirmation that lists or compares what will change. */
  size?: "default" | "sm" | "xl";
}) {
  const [panel, panelRef] = useModalPanel(ref);
  return (
    <AlertDialogPortal container={portalContainer}>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Popup
        {...withoutLayoutOverrides(props)}
        ref={panelRef}
        data-slot="alert-dialog-content"
        // The parts lay out for a wide or a narrow panel, and `xl` is only a wider one.
        data-size={size === "sm" ? "sm" : "default"}
        className={cn(
          "group/alert-dialog-content fixed top-1/2 start-1/2 z-dialog grid w-full -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 gap-6 rounded-lg bg-surface-raised p-6 text-popover-foreground shadow-raised ring-1 ring-border transition-[opacity,scale] duration-enter ease-out-quint data-ending-style:duration-exit motion-reduce:transition-opacity outline-none data-starting-style:opacity-0 data-ending-style:opacity-0 motion-safe:data-starting-style:scale-95 motion-safe:data-ending-style:scale-95",
          alertDialogSizeClassNames[size],
        )}
      >
        <ModalPanelContext value={panel}>{children}</ModalPanelContext>
      </AlertDialogPrimitive.Popup>
    </AlertDialogPortal>
  );
}

function AlertDialogHeader(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="alert-dialog-header"
      className="grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-6 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-start sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]"
    />
  );
}

function AlertDialogFooter(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="alert-dialog-footer"
      className="flex flex-col-reverse gap-2 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end"
    />
  );
}

function AlertDialogMedia(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="alert-dialog-media"
      className="mb-2 inline-flex size-16 items-center justify-center rounded-full bg-muted sm:group-data-[size=default]/alert-dialog-content:row-span-2 *:[svg:not([class*='size-'])]:size-8"
    />
  );
}

function AlertDialogTitle(
  props: WithoutStyling<React.ComponentProps<typeof AlertDialogPrimitive.Title>>,
) {
  return (
    <AlertDialogPrimitive.Title
      {...withoutLayoutOverrides(props)}
      data-slot="alert-dialog-title"
      className="text-lg font-semibold text-balance wrap-anywhere sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2"
    />
  );
}

function AlertDialogDescription(
  props: WithoutStyling<React.ComponentProps<typeof AlertDialogPrimitive.Description>>,
) {
  return (
    <AlertDialogPrimitive.Description
      {...withoutLayoutOverrides(props)}
      data-slot="alert-dialog-description"
      className="text-sm leading-6 text-pretty wrap-anywhere text-muted-foreground antialiased *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground"
    />
  );
}

function AlertDialogAction(props: WithoutStyling<React.ComponentProps<typeof Button>>) {
  return <Button data-slot="alert-dialog-action" {...withoutLayoutOverrides(props)} />;
}

function AlertDialogCancel({
  variant = "outline",
  size = "default",
  ...props
}: WithoutStyling<AlertDialogPrimitive.Close.Props> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <AlertDialogPrimitive.Close
      data-slot="alert-dialog-cancel"
      render={<Button variant={variant} size={size} />}
      {...withoutLayoutOverrides(props)}
    />
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
};
