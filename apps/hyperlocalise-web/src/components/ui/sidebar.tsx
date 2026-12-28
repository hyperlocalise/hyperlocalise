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
import { matchesShortcut } from "@ui-sdk/core/shortcuts";
import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import * as SeparatorSDK from "@ui-sdk/react/separator";

import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { HoverCardTrigger } from "@/components/ui/hover-card";
import { Skeleton, type SkeletonLength } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SidebarSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { sidebarMessages } from "@/components/ui/sidebar.messages";

const SIDEBAR_COOKIE_NAME = "sidebar_state";
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;
const SIDEBAR_WIDTH = "15rem";
const SIDEBAR_WIDTH_ICON = "4rem";
export const SIDEBAR_KEYBOARD_SHORTCUT = "mod+b";

type SidebarContextProps = {
  state: "expanded" | "collapsed";
  open: boolean;
  setOpen: (open: boolean) => void;
  openMobile: boolean;
  setOpenMobile: (open: boolean) => void;
  isMobile: boolean;
  /** `instant` skips the animation. Use it when the toggle comes from the keyboard. */
  toggleSidebar: (options?: { instant?: boolean }) => void;
};

const SidebarContext = React.createContext<SidebarContextProps | null>(null);

function useSidebar() {
  const context = React.useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }

  return context;
}

const providerLayoutClassNames = {
  page: "min-h-svh bg-background has-data-[variant=inset]:bg-sidebar",
  window: "h-svh max-h-svh flex-col overflow-hidden bg-sidebar",
} as const;

function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange: setOpenProp,
  layout = "page",
  measures,
  children,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * `page` puts the sidebar beside a page that scrolls. `window` stacks its children and never
   * scrolls, for an app with bars across the top and bottom.
   */
  layout?: keyof typeof providerLayoutClassNames;
  /** The heights of the app's own bars and panels, as CSS variables that the pages inside read. */
  measures?: Readonly<Record<`--app-shell-${string}`, string>>;
}) {
  const isMobile = useIsMobile();
  const [openMobile, setOpenMobile] = React.useState(false);
  // Above 0 while a toggle from the keyboard is being painted without transitions.
  const [instantToggles, setInstantToggles] = React.useState(0);

  // This is the internal state of the sidebar.
  // We use openProp and setOpenProp for control from outside the component.
  const [_open, _setOpen] = React.useState(defaultOpen);
  const open = openProp ?? _open;
  const setOpen = React.useCallback(
    (value: boolean | ((value: boolean) => boolean)) => {
      const openState = typeof value === "function" ? value(open) : value;
      if (setOpenProp) {
        setOpenProp(openState);
      } else {
        _setOpen(openState);
      }

      // This sets the cookie to keep the sidebar state.
      document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
    },
    [setOpenProp, open],
  );

  // Helper to toggle the sidebar.
  const toggleSidebar = React.useCallback(
    ({ instant = false }: { instant?: boolean } = {}) => {
      if (isMobile) {
        setOpenMobile((open) => !open);
        return;
      }
      setInstantToggles((count) => (instant ? count + 1 : 0));
      setOpen((open) => !open);
    },
    [isMobile, setOpen, setOpenMobile],
  );

  // Turns transitions back on once the new width has painted, so hover states still fade.
  React.useEffect(() => {
    if (instantToggles === 0) {
      return;
    }
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setInstantToggles(0));
    });
    return () => cancelAnimationFrame(frame);
  }, [instantToggles]);

  // Adds a keyboard shortcut to toggle the sidebar.
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // The content editor's files panel and bold text use the same keys, and come first.
      const isTakenByPage =
        event.defaultPrevented ||
        (event.target instanceof HTMLElement && event.target.isContentEditable);
      if (!isTakenByPage && matchesShortcut(event, SIDEBAR_KEYBOARD_SHORTCUT)) {
        event.preventDefault();
        toggleSidebar({ instant: true });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar]);

  // We add a state so that we can do data-state="expanded" or "collapsed".
  // This makes it easier to style the sidebar with Tailwind classes.
  const state = open ? "expanded" : "collapsed";

  const contextValue = React.useMemo<SidebarContextProps>(
    () => ({
      state,
      open,
      setOpen,
      isMobile,
      openMobile,
      setOpenMobile,
      toggleSidebar,
    }),
    [state, open, setOpen, isMobile, openMobile, setOpenMobile, toggleSidebar],
  );

  return (
    <SidebarContext.Provider value={contextValue}>
      <div
        {...withoutLayoutOverrides(props)}
        data-slot="sidebar-wrapper"
        data-instant={instantToggles > 0 || undefined}
        style={
          {
            "--sidebar-width": SIDEBAR_WIDTH,
            "--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
            ...measures,
          } as React.CSSProperties
        }
        className={cn(
          "group/sidebar-wrapper flex w-full text-foreground data-instant:[&_[data-slot=sidebar]_*]:transition-none!",
          providerLayoutClassNames[layout],
        )}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

/**
 * The navigation at the side of the app. On a phone it is a sheet. It goes in a `SidebarProvider`,
 * which remembers whether it is open. For a panel that belongs to one page, use `Columns`.
 */
function Sidebar({
  side = "start",
  variant = "sidebar",
  collapsible = "offcanvas",
  between,
  children,
  dir,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & {
  /** Follows the reading direction: `start` is the left edge in English, the right in Arabic. */
  side?: "start" | "end";
  variant?: "sidebar" | "floating" | "inset";
  collapsible?: "offcanvas" | "icon" | "none";
  /**
   * The heights of the bars above and below it, in an app with `layout="window"`. It then has no
   * line at its side. On a phone the sheet covers the bars.
   */
  between?: { top: string; bottom: string };
}) {
  const { isMobile, state, openMobile, setOpenMobile } = useSidebar();

  if (collapsible === "none") {
    return (
      <div
        {...withoutLayoutOverrides(props)}
        data-slot="sidebar"
        className="flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground"
      >
        {children}
      </div>
    );
  }

  if (isMobile) {
    return (
      <Sheet side={side} open={openMobile} onOpenChange={setOpenMobile}>
        <SheetContent
          dir={dir}
          data-sidebar="sidebar"
          data-mobile="true"
          size="xs"
          tone="sidebar"
          showCloseButton={false}
        >
          <SheetTitle visuallyHidden>
            <FormattedMessage {...sidebarMessages.mobileTitle} />
          </SheetTitle>
          <SheetDescription visuallyHidden>
            <FormattedMessage {...sidebarMessages.mobileDescription} />
          </SheetDescription>
          <div data-slot="sidebar" className="flex h-full w-full flex-col">
            {children}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <div
      className="group peer hidden text-sidebar-foreground md:block"
      data-state={state}
      data-collapsible={state === "collapsed" ? collapsible : ""}
      data-variant={variant}
      data-side={side}
      data-slot="sidebar"
    >
      {/* This is what handles the sidebar gap on desktop */}
      <div
        data-slot="sidebar-gap"
        className={cn(
          "relative w-(--sidebar-width) bg-transparent transition-[width] duration-move ease-out-quint motion-reduce:transition-none",
          "group-data-[collapsible=offcanvas]:w-0",
          "group-data-[side=end]:rotate-180",
          variant === "floating" || variant === "inset"
            ? "group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]"
            : "group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
        )}
      />
      <div
        {...withoutLayoutOverrides(props)}
        data-slot="sidebar-container"
        data-side={side}
        className={cn(
          "fixed z-10 hidden w-(--sidebar-width) transition-[left,right,width] duration-move ease-out-quint motion-reduce:transition-none data-[side=start]:start-0 data-[side=start]:group-data-[collapsible=offcanvas]:start-[calc(var(--sidebar-width)*-1)] data-[side=end]:end-0 data-[side=end]:group-data-[collapsible=offcanvas]:end-[calc(var(--sidebar-width)*-1)] md:flex",
          // Adjust the padding for floating and inset variants.
          variant === "floating" || variant === "inset"
            ? "p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]"
            : "group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
          variant === "sidebar" &&
            !between &&
            "group-data-[side=start]:border-e group-data-[side=end]:border-s",
          between ? undefined : "inset-y-0 h-svh",
        )}
        style={between}
      >
        <div
          data-sidebar="sidebar"
          data-slot="sidebar-inner"
          className="flex size-full flex-col bg-sidebar group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:shadow-resting group-data-[variant=floating]:ring-1 group-data-[variant=floating]:ring-sidebar-border"
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function SidebarTrigger({
  onClick,
  ...props
}: Omit<WithoutStyling<React.ComponentProps<typeof Button>>, "variant" | "size" | "children">) {
  const { state, toggleSidebar } = useSidebar();
  const intl = useIntl();

  const label = intl.formatMessage(
    state === "expanded" ? sidebarMessages.collapse : sidebarMessages.expand,
  );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            {...withoutLayoutOverrides(props)}
            data-sidebar="trigger"
            data-slot="sidebar-trigger"
            variant="ghost"
            size="icon-sm"
            onClick={(event) => {
              onClick?.(event);
              // A click with no pointer behind it came from Enter or Space.
              toggleSidebar({ instant: event.detail === 0 });
            }}
          >
            <SidebarSimpleIcon className="rtl:rotate-180" />
            <span className="sr-only">{label}</span>
          </Button>
        }
      />
      <TooltipContent side="bottom" align="start">
        {label}
        <Shortcut keys={SIDEBAR_KEYBOARD_SHORTCUT} />
      </TooltipContent>
    </Tooltip>
  );
}

function SidebarRail(props: WithoutStyling<React.ComponentProps<"button">>) {
  const { state, toggleSidebar } = useSidebar();
  const intl = useIntl();

  const label = intl.formatMessage(
    state === "expanded" ? sidebarMessages.collapse : sidebarMessages.expand,
  );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            {...withoutLayoutOverrides(props)}
            data-sidebar="rail"
            data-slot="sidebar-rail"
            aria-label={label}
            tabIndex={-1}
            onClick={() => toggleSidebar()}
            className={cn(
              "absolute inset-y-0 z-20 hidden w-4 transition-colors duration-feedback ease-out-quint group-data-[side=start]:-end-4 group-data-[side=end]:start-0 after:absolute after:inset-y-0 after:start-1/2 after:w-[2px] hover:after:bg-sidebar-border sm:flex -translate-x-1/2 rtl:translate-x-1/2",
              "in-data-[side=start]:cursor-w-resize rtl:in-data-[side=start]:cursor-e-resize in-data-[side=end]:cursor-e-resize rtl:in-data-[side=end]:cursor-w-resize",
              "[[data-side=start][data-state=collapsed]_&]:cursor-e-resize rtl:[[data-side=start][data-state=collapsed]_&]:cursor-w-resize [[data-side=end][data-state=collapsed]_&]:cursor-w-resize rtl:[[data-side=end][data-state=collapsed]_&]:cursor-e-resize",
              "group-data-[collapsible=offcanvas]:translate-x-0 rtl:group-data-[collapsible=offcanvas]:-translate-x-0 group-data-[collapsible=offcanvas]:after:start-full hover:group-data-[collapsible=offcanvas]:bg-sidebar",
              "[[data-side=start][data-collapsible=offcanvas]_&]:-end-2",
              "[[data-side=end][data-collapsible=offcanvas]_&]:-start-2",
            )}
          />
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const insetLayoutClassNames = {
  page: "bg-background md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ms-0 md:peer-data-[variant=inset]:rounded-xl md:peer-data-[variant=inset]:shadow-resting md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ms-2",
  window: "h-svh max-h-svh min-h-0 overflow-hidden bg-background",
  panel:
    "mx-2 my-1.5 min-h-0 min-w-0 flex-row overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-raised md:ms-0 md:me-3",
} as const;

/**
 * The area beside the sidebar. It is the page's `main` element. Pass `tagName="div"` when the pages
 * inside bring their own, as with `PageShell`: a document has one.
 */
function SidebarInset({
  tagName: Element = "main",
  layout = "page",
  ...props
}: WithoutStyling<Omit<React.ComponentProps<"main">, "ref">> & {
  tagName?: "main" | "div";
  /**
   * `page` grows with its content. `window` is as high as the window, and the parts inside scroll.
   * `panel` is a raised panel between the bars of a `SidebarProvider` with `layout="window"`, with
   * its parts side by side.
   */
  layout?: keyof typeof insetLayoutClassNames;
}) {
  return (
    <Element
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-inset"
      className={cn("relative flex w-full flex-1 flex-col", insetLayoutClassNames[layout])}
    />
  );
}

/** The top of the sidebar, above a line: the workspace's name, or a search field. */
function SidebarHeader(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-header"
      data-sidebar="header"
      className="flex min-h-14 shrink-0 flex-col justify-center gap-2 border-b border-sidebar-border px-3 group-data-[collapsible=icon]:items-center"
    />
  );
}

function SidebarFooter(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-footer"
      data-sidebar="footer"
      className="flex flex-col gap-2 p-2"
    />
  );
}

function SidebarSeparator(
  props: WithoutStyling<Omit<React.ComponentProps<typeof SeparatorSDK.Separator>, "children">>,
) {
  return (
    <SeparatorSDK.Separator
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-separator"
      data-sidebar="separator"
      className="mx-2 shrink-0 bg-sidebar-border data-horizontal:h-px data-vertical:w-px data-vertical:self-stretch"
    />
  );
}

function SidebarContent(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-content"
      data-sidebar="content"
      className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-auto px-2 py-1.5 group-data-[collapsible=icon]:px-3.5"
    />
  );
}

function SidebarGroup(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-group"
      data-sidebar="group"
      className="relative flex w-full min-w-0 flex-col"
    />
  );
}

/**
 * The name of a group. With `render={<button type="button" />}` it opens and closes the group, and a
 * caret inside can turn with `group-aria-expanded/group-label:rotate-180`.
 */
function SidebarGroupLabel({
  render,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & { render?: RenderProp }) {
  return renderElement(
    "div",
    {
      ...withoutLayoutOverrides(props),
      "data-slot": "sidebar-group-label",
      "data-sidebar": "group-label",
      className: cn(
        "group/group-label flex h-7 w-full shrink-0 items-center gap-2 rounded-md px-3 text-start text-xs font-medium tracking-wider text-subtle-foreground uppercase ring-sidebar-ring outline-hidden transition-colors group-data-[collapsible=icon]:hidden focus-visible:ring-2 [&>svg]:shrink-0",
        render && "hover:text-sidebar-foreground focus-visible:text-sidebar-foreground",
      ),
    },
    render,
  );
}

function SidebarGroupAction({
  render,
  ...props
}: WithoutStyling<React.ComponentProps<"button">> & { render?: RenderProp }) {
  return renderElement(
    "button",
    {
      type: render ? undefined : "button",
      ...withoutLayoutOverrides(props),
      "data-slot": "sidebar-group-action",
      "data-sidebar": "group-action",
      className:
        "absolute top-1 end-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0",
    },
    render,
  );
}

function SidebarGroupContent(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-group-content"
      data-sidebar="group-content"
      className="w-full text-sm"
    />
  );
}

function SidebarMenu(props: WithoutStyling<React.ComponentProps<"ul">>) {
  return (
    <ul
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-menu"
      data-sidebar="menu"
      className="flex w-full min-w-0 flex-col gap-1"
    />
  );
}

function SidebarMenuItem(props: WithoutStyling<React.ComponentProps<"li">>) {
  return (
    <li
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-menu-item"
      data-sidebar="menu-item"
      className="group/menu-item relative"
    />
  );
}

/** An item in the sidebar. In the narrow sidebar it is a square with its icon, named by a tooltip. */
function SidebarMenuButton({
  render,
  isActive = false,
  tooltip,
  preview,
  ...props
}: WithoutStyling<React.ComponentProps<"button">> & { render?: RenderProp } & {
  /** The page that is open. Give its icon `weight="fill"`. */
  isActive?: boolean;
  tooltip?: string | React.ComponentProps<typeof TooltipContent>;
  /** Opens a shared `HoverCard` in place of the tooltip: the card's controller, and what to show. */
  preview?: Pick<React.ComponentProps<typeof HoverCardTrigger>, "controller" | "payload">;
}) {
  const { isMobile, state } = useSidebar();
  const button = renderElement(
    "button",
    {
      type: render ? undefined : "button",
      ...withoutLayoutOverrides(props),
      "data-slot": "sidebar-menu-button",
      "data-sidebar": "menu-button",
      "data-active": isActive ? "" : undefined,
      "aria-current": isActive ? "page" : undefined,
      className: cn(
        "peer/menu-button group/menu-button flex h-8 w-full items-center gap-2 overflow-hidden rounded-md px-2.5 py-2 text-start text-sm font-medium text-sidebar-muted-foreground ring-sidebar-ring outline-hidden transition-[width,height,padding] motion-reduce:transition-none focus-visible:ring-2 [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate",
        "hover:bg-sidebar-accent hover:text-sidebar-foreground active:bg-sidebar-accent active:text-sidebar-accent-foreground data-open:hover:bg-sidebar-accent data-open:hover:text-sidebar-accent-foreground",
        "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
        "data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground data-active:[&>svg]:text-primary",
        // Room for an action or a count at the end.
        "group-has-data-[sidebar=menu-action]/menu-item:pe-8 group-has-data-[sidebar=menu-badge]/menu-item:pe-7",
        // The narrow sidebar draws each item as a 36px square with a 20px icon.
        "group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:rounded-lg group-data-[collapsible=icon]:p-2! group-data-[collapsible=icon]:text-subtle-foreground group-data-[collapsible=icon]:data-active:bg-primary-muted group-data-[collapsible=icon]:data-active:text-foreground group-data-[collapsible=icon]:[&_svg]:size-5",
      ),
    },
    render,
  );

  if (preview) {
    return <HoverCardTrigger {...preview} render={button} />;
  }

  if (!tooltip) {
    return button;
  }

  if (typeof tooltip === "string") {
    tooltip = {
      children: tooltip,
    };
  }

  return (
    <Tooltip disabled={state !== "collapsed" || isMobile}>
      {/* Around the finished button: the trigger drops any className it is given. */}
      <TooltipTrigger render={button} />
      <TooltipContent side="end" align="center" {...tooltip} />
    </Tooltip>
  );
}

function SidebarMenuAction({
  render,
  showOnHover = false,
  ...props
}: WithoutStyling<React.ComponentProps<"button">> & { render?: RenderProp } & {
  showOnHover?: boolean;
}) {
  return renderElement(
    "button",
    {
      type: render ? undefined : "button",
      ...withoutLayoutOverrides(props),
      "data-slot": "sidebar-menu-action",
      "data-sidebar": "menu-action",
      className: cn(
        "absolute top-1.5 end-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden peer-hover/menu-button:text-sidebar-accent-foreground after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0",
        showOnHover &&
          "group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 peer-data-active/menu-button:text-sidebar-accent-foreground aria-expanded:opacity-100 md:opacity-0",
      ),
    },
    render,
  );
}

const MENU_BADGE_APPEARANCE = {
  errors:
    "end-1 top-1.5 h-5 min-w-5 border border-destructive-border bg-destructive-muted px-1 text-2xs leading-none font-semibold text-destructive tabular-nums group-data-[collapsible=icon]:-end-1 group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:px-0.5",
  dot: "end-2.5 top-3 size-2 bg-primary-solid group-data-[collapsible=icon]:end-1 group-data-[collapsible=icon]:top-1 group-data-[collapsible=icon]:ring-2 group-data-[collapsible=icon]:ring-sidebar",
};

/**
 * How many errors a page has, beside its menu item. In the narrow sidebar it sits on the icon. The `dot` says only that something is new: pass what it means as visually hidden text.
 */
function SidebarMenuBadge({
  appearance = "errors",
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & { appearance?: "errors" | "dot" }) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-menu-badge"
      data-sidebar="menu-badge"
      className={cn(
        "pointer-events-none absolute flex items-center justify-center rounded-full select-none",
        MENU_BADGE_APPEARANCE[appearance],
      )}
    />
  );
}

function SidebarMenuSkeleton({
  showIcon = false,
  ...props
}: WithoutStyling<Omit<React.ComponentProps<"div">, "children">> & {
  showIcon?: boolean;
}) {
  // Random width between 50 to 90%.
  const [width] = React.useState<SkeletonLength>(() => {
    return `${Math.floor(Math.random() * 40) + 50}%`;
  });

  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-menu-skeleton"
      data-sidebar="menu-skeleton"
      className="flex h-8 items-center gap-2 rounded-md px-2.5"
    >
      {showIcon && <Skeleton shape="tile" size={4} data-sidebar="menu-skeleton-icon" />}
      <Skeleton height={4} maxWidth={width} grow data-sidebar="menu-skeleton-text" />
    </div>
  );
}

function SidebarMenuSub(props: WithoutStyling<React.ComponentProps<"ul">>) {
  return (
    <ul
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-menu-sub"
      data-sidebar="menu-sub"
      className="mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-s border-sidebar-border px-2.5 py-0.5 rtl:-translate-x-px group-data-[collapsible=icon]:hidden"
    />
  );
}

function SidebarMenuSubItem(props: WithoutStyling<React.ComponentProps<"li">>) {
  return (
    <li
      {...withoutLayoutOverrides(props)}
      data-slot="sidebar-menu-sub-item"
      data-sidebar="menu-sub-item"
      className="group/menu-sub-item relative"
    />
  );
}

function SidebarMenuSubButton({
  render,
  size = "md",
  isActive = false,
  ...props
}: WithoutStyling<React.ComponentProps<"a">> & { render?: RenderProp } & {
  size?: "sm" | "md";
  isActive?: boolean;
}) {
  return renderElement(
    "a",
    {
      ...withoutLayoutOverrides(props),
      "data-slot": "sidebar-menu-sub-button",
      "data-sidebar": "menu-sub-button",
      "data-size": size,
      "data-active": isActive ? "" : undefined,
      "aria-current": isActive ? "page" : undefined,
      className:
        "flex h-7 min-w-0 -translate-x-px rtl:translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground ring-sidebar-ring outline-hidden group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[size=md]:text-sm data-[size=sm]:text-xs data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground",
    },
    render,
  );
}

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
};
