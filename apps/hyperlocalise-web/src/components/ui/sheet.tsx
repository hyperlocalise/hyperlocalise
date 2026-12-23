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

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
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
 * Details, settings or a longer form, on a panel from the edge of the screen. For a short task, use
 * `Dialog`. `side="end"` is the right in English and the left in Arabic.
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

/** Unstyled. Pass a `Button` or another control as `render`. */
function SheetTrigger(props: WithoutStyling<React.ComponentProps<typeof SDK.DrawerTrigger>>) {
  return <SDK.DrawerTrigger {...withoutLayoutOverrides(props)} />;
}

/** Unstyled. Pass a `Button`, a link or another control as `render`. */
function SheetClose(props: WithoutStyling<React.ComponentProps<typeof SDK.DrawerClose>>) {
  return <SDK.DrawerClose {...withoutLayoutOverrides(props)} />;
}

const sheetSizeClassNames = {
  /** For the app's side navigation. */
  xs: "w-72",
  /** Leaves part of the page visible on phones. */
  sm: "w-9/10 max-w-sm",
  md: "w-full sm:max-w-md",
  lg: "w-full sm:max-w-lg",
  xl: "w-full sm:max-w-xl",
  "2xl": "w-full sm:max-w-2xl",
  "4xl": "w-full sm:max-w-4xl",
} as const;

export type SheetSize = keyof typeof sheetSizeClassNames;

const sheetToneClassNames = {
  standard: "bg-surface-raised text-popover-foreground",
  sidebar: "bg-sidebar text-sidebar-foreground",
} as const;

export type SheetTone = keyof typeof sheetToneClassNames;

/**
 * The panel. Like every part in this file it takes no `className` or `style`. When none of the
 * props fit, add one here or change the layout of the children.
 */
function SheetContent({
  size = "sm",
  tone = "standard",
  children,
  scroll = "none",
  showCloseButton = true,
  ref,
  ...props
}: WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.DrawerContent>, "children" | "container">
> & {
  children?: React.ReactNode;
  /**
   * Width of a sheet at the start or end. From `md` up it covers the whole width of a phone. A
   * sheet at the top or bottom is always full width, and as tall as its content allows.
   */
  size?: SheetSize;
  /** `sidebar` matches the app's side navigation. */
  tone?: SheetTone;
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
        {...withoutLayoutOverrides(props)}
        ref={panelRef}
        className={cn(
          // ui-sdk places and slides it. Moving it here too would fight a swipe.
          "relative flex flex-col bg-clip-padding text-sm shadow-raised outline-none data-[side=top]:border-b data-[side=right]:border-l data-[side=bottom]:border-t data-[side=left]:border-r",
          sheetToneClassNames[tone],
          side === "top" || side === "bottom"
            ? "h-auto max-h-[85dvh] w-full overflow-hidden data-[side=bottom]:rounded-t-2xl data-[side=top]:rounded-b-2xl"
            : cn("h-full", sheetSizeClassNames[size]),
        )}
      >
        <ModalPortalContext value>
          <ModalPanelContext value={panel}>
            {scroll === "content" ? (
              <ScrollArea overscroll="contain" height="fill">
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

type SheetSectionProps = WithoutStyling<React.ComponentProps<"div">> & {
  /** A line between this section and the body. */
  divider?: boolean;
};

function SheetHeader({ divider = false, ...props }: SheetSectionProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sheet-header"
      className={cn(
        // Extra space at the end keeps the text clear of the close button.
        "flex shrink-0 flex-col gap-1.5 p-6 pe-14",
        divider && "border-b border-border",
      )}
    />
  );
}

/** The part between the header and the footer. It scrolls while they stay in place. */
function SheetBody(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <ScrollArea overscroll="contain" height="fill">
      <div {...withoutLayoutOverrides(props)} data-slot="sheet-body" className="px-6 pb-6" />
    </ScrollArea>
  );
}

const sheetFooterLayoutClassNames = {
  stack: "flex-col",
  row: "flex-row flex-wrap items-center justify-end",
} as const;

function SheetFooter({
  divider = false,
  layout = "stack",
  ...props
}: SheetSectionProps & {
  /** `stack` gives every action the full width. `row` puts them side by side at the end. */
  layout?: keyof typeof sheetFooterLayoutClassNames;
}) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sheet-footer"
      className={cn(
        "mt-auto flex shrink-0 gap-2 p-6",
        sheetFooterLayoutClassNames[layout],
        divider && "border-t border-border",
      )}
    />
  );
}

type SheetTextProps = {
  /** Keep the text for screen readers only. */
  visuallyHidden?: boolean;
};

function SheetTitle({
  visuallyHidden = false,
  ...props
}: WithoutStyling<React.ComponentProps<typeof SDK.DrawerTitle>> & SheetTextProps) {
  return (
    <SDK.DrawerTitle
      {...withoutLayoutOverrides(props)}
      className={
        visuallyHidden
          ? "sr-only"
          : "text-base font-semibold text-balance wrap-anywhere text-foreground"
      }
    />
  );
}

function SheetDescription({
  visuallyHidden = false,
  ...props
}: WithoutStyling<React.ComponentProps<typeof SDK.DrawerDescription>> & SheetTextProps) {
  return (
    <SDK.DrawerDescription
      {...withoutLayoutOverrides(props)}
      className={visuallyHidden ? "sr-only" : "text-sm wrap-anywhere text-muted-foreground"}
    />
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
