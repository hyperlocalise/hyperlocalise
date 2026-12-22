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

import {
  type LayoutSpace,
  type WithoutStyling,
  gapClassNames,
  paddingClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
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

/** Unstyled. Pass a `Button` or another control as `render`. */
function DialogTrigger(props: WithoutStyling<DialogPrimitive.Trigger.Props>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...withoutLayoutOverrides(props)} />;
}

function DialogPortal({
  container,
  children,
  ...props
}: WithoutStyling<DialogPrimitive.Portal.Props>) {
  const popoutContainer = usePopoutPortalContainer();
  return (
    <DialogPrimitive.Portal
      {...withoutLayoutOverrides(props)}
      data-slot="dialog-portal"
      container={container === undefined ? popoutContainer : container}
      className="relative z-modal"
    >
      <ModalPortalContext value>{children}</ModalPortalContext>
    </DialogPrimitive.Portal>
  );
}

/** Unstyled. Pass a `Button` or another control as `render`. */
function DialogClose(props: WithoutStyling<DialogPrimitive.Close.Props>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...withoutLayoutOverrides(props)} />;
}

const dialogOverlayToneClassNames = {
  standard: "bg-overlay",
  /** Nearly black in both themes, for viewing images and video. */
  media: "bg-black/85 dark:bg-black/90",
} as const;

function DialogOverlay({
  tone = "standard",
  ...props
}: WithoutStyling<DialogPrimitive.Backdrop.Props> & {
  tone?: keyof typeof dialogOverlayToneClassNames;
}) {
  return (
    <DialogPrimitive.Backdrop
      {...withoutLayoutOverrides(props)}
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-overlay transition-opacity duration-enter ease-out-quint data-ending-style:opacity-0 data-ending-style:duration-exit data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs",
        dialogOverlayToneClassNames[tone],
      )}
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
  content: "max-h-[90dvh] overflow-y-auto overscroll-contain",
  body: "flex max-h-[90dvh] flex-col overflow-hidden",
} as const;

export type DialogScroll = keyof typeof dialogScrollClassNames;

const dialogHeightClassNames = {
  auto: undefined,
  tall: "h-[min(45rem,calc(100dvh-2rem))] max-h-none",
} as const;

export type DialogHeight = keyof typeof dialogHeightClassNames;

/**
 * The dialog panel. Like every part in this file it takes no `className` or `style`. When none of
 * the props fit, add one here or change the layout of the children.
 */
function DialogContent({
  size = "md",
  height = "auto",
  scroll = "none",
  padding = "3u",
  spacing = "3u",
  portalContainer,
  children,
  showCloseButton = true,
  ref,
  ...props
}: WithoutStyling<DialogPrimitive.Popup.Props> & {
  portalContainer?: DialogPrimitive.Portal.Props["container"];
  /** Maximum width from the `sm` breakpoint up. Phones always get the full width. */
  size?: DialogSize;
  /**
   * `tall` keeps one height while the content changes, such as a searchable list. Use it with
   * `scroll="body"`.
   */
  height?: DialogHeight;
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
        {...withoutLayoutOverrides(props)}
        ref={panelRef}
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 start-1/2 z-dialog grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 rounded-lg bg-surface-raised text-sm text-popover-foreground shadow-raised ring-1 ring-border transition-[opacity,scale] duration-enter ease-out-quint data-ending-style:duration-exit motion-reduce:transition-opacity outline-none data-starting-style:opacity-0 data-ending-style:opacity-0 motion-safe:data-starting-style:scale-95 motion-safe:data-ending-style:scale-95",
          dialogSizeClassNames[size],
          paddingClassNames[padding],
          gapClassNames[spacing],
          dialogScrollClassNames[scroll],
          dialogHeightClassNames[height],
        )}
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

const dialogHeaderInsetClassNames = {
  none: undefined,
  // Extra space at the end keeps the text clear of the close button.
  standard: "px-6 pt-6 pe-12 pb-4",
  compact: "px-5 pe-12 pt-4 pb-2",
} as const;

const dialogFooterInsetClassNames = {
  none: undefined,
  standard: "px-6 pt-4 pb-6",
  compact: "px-5 py-3",
} as const;

export type DialogInset = keyof typeof dialogHeaderInsetClassNames;

type DialogSectionProps = WithoutStyling<React.ComponentProps<"div">> & {
  /** The section's own padding, for a `DialogContent` with `padding="0"`. */
  inset?: DialogInset;
  /** A line between this section and the body. */
  divider?: boolean;
};

function DialogHeader({ inset = "none", divider = false, ...props }: DialogSectionProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="dialog-header"
      className={cn(
        "flex shrink-0 flex-col gap-2",
        dialogHeaderInsetClassNames[inset],
        divider && "border-b border-border",
      )}
    />
  );
}

/** The part of a `scroll="body"` dialog that scrolls. */
function DialogBody(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="dialog-body"
      // The negative margin keeps focus rings of full-width fields inside the scroll area.
      className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1"
    />
  );
}

const dialogFooterLayoutClassNames = {
  stack: "flex-col-reverse sm:flex-row sm:items-center",
  row: "flex-row items-center",
} as const;

const dialogFooterAlignClassNames = {
  stack: { end: "sm:justify-end", spaceBetween: "sm:justify-between" },
  row: { end: "justify-end", spaceBetween: "justify-between" },
} as const;

function DialogFooter({
  inset = "none",
  divider = false,
  layout = "stack",
  align = "end",
  wrap = false,
  showCloseButton = false,
  children,
  ...props
}: DialogSectionProps & {
  /** `stack` puts the actions above each other on phones. `row` keeps them side by side. */
  layout?: keyof typeof dialogFooterLayoutClassNames;
  /** `spaceBetween` is for a note or a secondary action opposite the main ones. */
  align?: "end" | "spaceBetween";
  /** Let a long row of actions wrap onto another line. */
  wrap?: boolean;
  showCloseButton?: boolean;
}) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="dialog-footer"
      className={cn(
        "flex shrink-0 gap-2",
        dialogFooterLayoutClassNames[layout],
        dialogFooterAlignClassNames[layout][align],
        dialogFooterInsetClassNames[inset],
        wrap && "flex-wrap",
        divider && "border-t border-border",
      )}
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

const dialogTitleVariantClassNames = {
  heading: "text-base leading-none font-semibold",
  /** A quiet line above a form whose first field reads as the heading. */
  label: "text-sm font-medium text-muted-foreground",
} as const;

type DialogTextProps = {
  /** Keep the text for screen readers only. */
  visuallyHidden?: boolean;
};

function DialogTitle({
  variant = "heading",
  icon,
  visuallyHidden = false,
  children,
  ...props
}: WithoutStyling<DialogPrimitive.Title.Props> &
  DialogTextProps & {
    variant?: keyof typeof dialogTitleVariantClassNames;
    /** Shown before the title. */
    icon?: React.ReactNode;
  }) {
  return (
    <DialogPrimitive.Title
      {...withoutLayoutOverrides(props)}
      data-slot="dialog-title"
      className={
        visuallyHidden
          ? "sr-only"
          : cn(
              "text-balance wrap-anywhere",
              dialogTitleVariantClassNames[variant],
              icon && "flex items-center gap-2",
            )
      }
    >
      {icon ? <span className="inline-flex shrink-0">{icon}</span> : null}
      {icon ? <span className="min-w-0">{children}</span> : children}
    </DialogPrimitive.Title>
  );
}

const dialogDescriptionToneClassNames = {
  subtle: "text-muted-foreground",
  critical: "text-destructive",
} as const;

function DialogDescription({
  tone = "subtle",
  visuallyHidden = false,
  ...props
}: WithoutStyling<DialogPrimitive.Description.Props> &
  DialogTextProps & {
    /** `critical` warns about what the action will do. */
    tone?: keyof typeof dialogDescriptionToneClassNames;
  }) {
  return (
    <DialogPrimitive.Description
      {...withoutLayoutOverrides(props)}
      data-slot="dialog-description"
      className={
        visuallyHidden
          ? "sr-only"
          : cn(
              "text-sm leading-6 text-pretty wrap-anywhere antialiased *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
              dialogDescriptionToneClassNames[tone],
            )
      }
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
