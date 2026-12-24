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
import * as SDK from "@ui-sdk/react/alert-dialog";

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import { MODAL_BACKDROP_CLASS_NAME, MODAL_PANEL_CLASS_NAME } from "@/components/ui/modal-surface";
import {
  ModalPanelContext,
  ModalPortalContext,
  useHydrated,
  useModalPanel,
  useTopLayerContainer,
} from "@/components/ui/popout-document";

/**
 * A question that must be answered before going on: a press outside doesn't close it. For a plain
 * "are you sure", use `ConfirmDialog`, which also shows progress and errors. Renders like `Dialog`,
 * and takes the same `container`.
 */
function AlertDialog({ container, ...props }: SDK.AlertDialogProps) {
  const defaultContainer = useTopLayerContainer();
  return <SDK.AlertDialog container={container ?? defaultContainer} {...props} />;
}

/** Unstyled. Pass a `Button` or another control as `render`. */
function AlertDialogTrigger(
  props: WithoutStyling<React.ComponentProps<typeof SDK.AlertDialogTrigger>>,
) {
  return <SDK.AlertDialogTrigger {...withoutLayoutOverrides(props)} />;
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
  size = "default",
  children,
  ref,
  ...props
}: WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.AlertDialogContent>, "children" | "container">
> & {
  children?: React.ReactNode;
  /** `xl` is for a confirmation that lists or compares what will change. */
  size?: "default" | "sm" | "xl";
}) {
  const [panel, panelRef] = useModalPanel(ref);
  // The server has no page to render it into.
  if (!useHydrated()) return null;
  return (
    <>
      <SDK.AlertDialogBackdrop className={cn(MODAL_BACKDROP_CLASS_NAME, "bg-overlay")} />
      <SDK.AlertDialogContent
        {...withoutLayoutOverrides(props)}
        ref={panelRef}
        // The parts lay out for a wide or a narrow panel, and `xl` is only a wider one.
        data-size={size === "sm" ? "sm" : "default"}
        className={cn(
          MODAL_PANEL_CLASS_NAME,
          "group/alert-dialog-content gap-6 p-6",
          // On a low window or a phone the whole question scrolls, so its buttons can be reached.
          "max-h-[calc(100dvh-1rem)] overflow-auto overscroll-contain",
          alertDialogSizeClassNames[size],
        )}
      >
        <ModalPortalContext value>
          <ModalPanelContext value={panel}>{children}</ModalPanelContext>
        </ModalPortalContext>
      </SDK.AlertDialogContent>
    </>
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
  props: WithoutStyling<React.ComponentProps<typeof SDK.AlertDialogTitle>>,
) {
  return (
    <SDK.AlertDialogTitle
      {...withoutLayoutOverrides(props)}
      className="text-lg font-semibold text-balance wrap-anywhere sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2"
    />
  );
}

function AlertDialogDescription(
  props: WithoutStyling<React.ComponentProps<typeof SDK.AlertDialogDescription>>,
) {
  return (
    <SDK.AlertDialogDescription
      {...withoutLayoutOverrides(props)}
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
}: WithoutStyling<React.ComponentProps<typeof SDK.AlertDialogClose>> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <SDK.AlertDialogClose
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
  AlertDialogTitle,
  AlertDialogTrigger,
};
