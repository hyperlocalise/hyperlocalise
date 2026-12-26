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
import * as SDK from "@ui-sdk/react/dialog";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { MODAL_BACKDROP_CLASS_NAME, MODAL_PANEL_CLASS_NAME } from "@/components/ui/modal-surface";
import { XIcon } from "@phosphor-icons/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dialogMessages } from "@/components/ui/dialog.messages";
import {
  ModalPanelContext,
  ModalPortalContext,
  useHydrated,
  useModalPanel,
  useTopLayerContainer,
} from "@/components/ui/popout-document";

/**
 * A task to finish or leave before going back to the page, such as a short form. To ask "are you
 * sure", use `ConfirmDialog`. For something long beside the page, use `Sheet`. It renders at the end
 * of the page, or of the modal around it. Pass `container` to keep the theme of a light or dark area.
 */
function Dialog({ container, ...props }: SDK.DialogProps) {
  const defaultContainer = useTopLayerContainer();
  return <SDK.Dialog container={container ?? defaultContainer} {...props} />;
}

/** Unstyled. Pass a `Button` or another control as `render`. */
function DialogTrigger(props: WithoutStyling<React.ComponentProps<typeof SDK.DialogTrigger>>) {
  return <SDK.DialogTrigger {...withoutLayoutOverrides(props)} />;
}

/** Unstyled. Pass a `Button` or another control as `render`. */
function DialogClose(props: WithoutStyling<React.ComponentProps<typeof SDK.DialogClose>>) {
  return <SDK.DialogClose {...withoutLayoutOverrides(props)} />;
}

const dialogOverlayToneClassNames = {
  standard: "bg-overlay",
  /** Nearly black in both themes, for viewing images and video. */
  media: "bg-black/85 dark:bg-black/90",
} as const;

type DialogSurfaceProps = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.DialogContent>, "children" | "container">
> & { children?: React.ReactNode };

/** The focused element, also inside the shadow root of a web component such as the file tree. */
function focusedElement(root: DocumentOrShadowRoot): HTMLElement | null {
  const active = root.activeElement;
  if (active?.shadowRoot?.activeElement) return focusedElement(active.shadowRoot);
  return active instanceof HTMLElement && active !== document.body ? active : null;
}

/**
 * Notes what had the focus before the dialog. It must come before the dialog's children: a field
 * with `autoFocus` takes the focus while the page is still being drawn, before the dialog looks
 * where the focus was, so a dialog without a trigger could not give it back.
 */
function RememberOpener({ openerRef }: { openerRef: React.RefObject<HTMLElement | null> }) {
  const ownerDocument = useTopLayerContainer()?.ownerDocument;
  React.useLayoutEffect(() => {
    openerRef.current = focusedElement(ownerDocument ?? document);
    // Only when the dialog opens: later the focus is inside it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** The backdrop and an unstyled panel, for `DialogContent` and full-screen viewers. */
function DialogSurface({
  overlayTone = "standard",
  panelClassName,
  children,
  ref,
  finalFocus,
  ...props
}: DialogSurfaceProps & {
  overlayTone?: keyof typeof dialogOverlayToneClassNames;
  panelClassName: string;
}) {
  const [panel, panelRef] = useModalPanel(ref);
  const openerRef = React.useRef<HTMLElement | null>(null);
  // The server has no page to render it into.
  if (!useHydrated()) return null;
  return (
    <>
      <SDK.DialogBackdrop
        className={cn(MODAL_BACKDROP_CLASS_NAME, dialogOverlayToneClassNames[overlayTone])}
      />
      <SDK.DialogContent
        {...withoutLayoutOverrides(props)}
        // Nothing noted, or it is gone: the focus goes to the trigger or to what is near it.
        finalFocus={finalFocus ?? (() => openerRef.current)}
        ref={panelRef}
        className={panelClassName}
      >
        <RememberOpener openerRef={openerRef} />
        <ModalPortalContext value>
          <ModalPanelContext value={panel}>{children}</ModalPanelContext>
        </ModalPortalContext>
      </SDK.DialogContent>
    </>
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
  // The panel has no space of its own, so the edges blur across its full width.
  content: "flex max-h-[90dvh] flex-col overflow-hidden",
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
  children,
  showCloseButton = true,
  closeCorner = "inset",
  ...props
}: DialogSurfaceProps & {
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
  /** `snug` lines the close button up with the title of a `DialogHeader inset="compact"`. */
  closeCorner?: "inset" | "snug";
}) {
  const layoutClassName = cn(paddingClassNames[padding], gapClassNames[spacing]);
  const scrollsAsOne = scroll === "content";
  const closeButton = showCloseButton && (
    <Tooltip>
      <TooltipTrigger
        render={
          <SDK.DialogClose
            render={
              <Button variant="ghost" corner={closeCorner} size="icon-sm">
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
  );
  return (
    <DialogSurface
      {...props}
      panelClassName={cn(
        MODAL_PANEL_CLASS_NAME,
        "max-w-[calc(100%-2rem)] text-sm",
        dialogSizeClassNames[size],
        !scrollsAsOne && layoutClassName,
        dialogScrollClassNames[scroll],
        dialogHeightClassNames[height],
      )}
    >
      {scrollsAsOne ? (
        <ScrollArea overscroll="contain" frame="inherit">
          <div className={cn("relative grid", layoutClassName)}>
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
    </DialogSurface>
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
    // The bleed keeps focus rings of full-width fields inside the scroll area.
    <ScrollArea overscroll="contain" height="fill" bleed="0.5u">
      <div {...withoutLayoutOverrides(props)} data-slot="dialog-body" />
    </ScrollArea>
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
        <SDK.DialogClose render={<Button variant="outline" />}>
          <FormattedMessage {...dialogMessages.close} />
        </SDK.DialogClose>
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
}: WithoutStyling<Omit<React.ComponentProps<typeof SDK.DialogTitle>, "children">> &
  DialogTextProps & {
    variant?: keyof typeof dialogTitleVariantClassNames;
    children?: React.ReactNode;
    /** Shown before the title. */
    icon?: React.ReactNode;
  }) {
  return (
    <SDK.DialogTitle
      {...withoutLayoutOverrides(props)}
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
    </SDK.DialogTitle>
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
}: WithoutStyling<React.ComponentProps<typeof SDK.DialogDescription>> &
  DialogTextProps & {
    /** `critical` warns about what the action will do. */
    tone?: keyof typeof dialogDescriptionToneClassNames;
  }) {
  return (
    <SDK.DialogDescription
      {...withoutLayoutOverrides(props)}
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
  DialogSurface,
  DialogTitle,
  DialogTrigger,
};
export type { DialogOpenChangeDetails } from "@ui-sdk/react/dialog";
