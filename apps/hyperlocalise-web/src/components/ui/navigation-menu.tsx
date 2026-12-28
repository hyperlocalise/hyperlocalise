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
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import * as SDK from "@ui-sdk/react/navigation-menu";
import { cva } from "class-variance-authority";

import { ForwardIcon } from "@/components/ui/app-icons";
import {
  hideBelowClassNames,
  type LayoutBreakpoint,
  type WithoutStyling,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { usePopoutPortalContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  WithoutStyling<React.ComponentProps<T>>,
  "children"
> & {
  children?: React.ReactNode;
};

/** Where a link sits: in the bar, in a bar over a dark picture, or in an open panel. */
const NavigationMenuPlaceContext = React.createContext<"bar" | "darkBar" | "panel">("bar");

type NavigationMenuProps = SlotProps<typeof SDK.NavigationMenu> &
  Pick<React.ComponentProps<typeof SDK.NavigationMenuViewport>, "align"> & {
    /** `dark` turns the bar white, for a bar over a dark picture. Panels keep their own look. */
    surface?: "default" | "dark";
    /** Below this width the bar is gone, so give small screens another menu. */
    hideBelow?: LayoutBreakpoint;
  };

/**
 * The links at the top of a website, for the marketing pages. In the app, use `Sidebar`. For
 * actions, use `DropdownMenu`.
 */
function NavigationMenu({
  align = "start",
  surface = "default",
  hideBelow,
  children,
  ...props
}: NavigationMenuProps) {
  return (
    <NavigationMenuPlaceContext value={surface === "dark" ? "darkBar" : "bar"}>
      <SDK.NavigationMenu
        {...withoutLayoutOverrides(props)}
        className={cn(
          "relative flex flex-1 items-center justify-center",
          hideBelow && hideBelowClassNames[hideBelow],
        )}
      >
        {children}
        <NavigationMenuViewport align={align} />
      </SDK.NavigationMenu>
    </NavigationMenuPlaceContext>
  );
}

function NavigationMenuList(props: SlotProps<typeof SDK.NavigationMenuList>) {
  return (
    <SDK.NavigationMenuList
      {...withoutLayoutOverrides(props)}
      className="flex flex-1 list-none items-center justify-center gap-1"
    />
  );
}

function NavigationMenuItem(props: SlotProps<typeof SDK.NavigationMenuItem>) {
  return <SDK.NavigationMenuItem {...withoutLayoutOverrides(props)} className="relative" />;
}

const FOCUS_RING =
  "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1";

const placeVariants = cva(["text-sm font-medium transition-colors", FOCUS_RING], {
  variants: {
    place: {
      bar: "h-9 w-max justify-center rounded-2xl px-3 py-2 text-muted-foreground hover:bg-accent hover:text-foreground focus:bg-accent aria-[current=page]:bg-muted/50 aria-[current=page]:text-foreground aria-[current=page]:hover:bg-muted aria-[current=page]:focus:bg-muted data-open:bg-muted/50 data-open:text-foreground data-open:hover:bg-muted data-open:focus:bg-muted",
      darkBar:
        "h-9 w-max justify-center rounded-2xl px-3 py-2 text-white hover:bg-white/10 focus:bg-white/10 aria-[current=page]:bg-white/10 data-open:bg-white/10",
      panel:
        "w-full justify-between rounded-xl px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground aria-[current=page]:bg-muted/50 aria-[current=page]:text-foreground aria-[current=page]:hover:bg-muted aria-[current=page]:focus:bg-muted",
    },
  },
});

function NavigationMenuTrigger({
  children,
  ...props
}: SlotProps<typeof SDK.NavigationMenuTrigger>) {
  const place = React.use(NavigationMenuPlaceContext);
  return (
    <SDK.NavigationMenuTrigger
      {...withoutLayoutOverrides(props)}
      className={cn(
        "group/navigation-menu-trigger inline-flex items-center disabled:pointer-events-none disabled:opacity-50",
        placeVariants({ place }),
      )}
    >
      {children}
      <CaretDownIcon
        className="relative top-px ms-1 size-4 transition-transform duration-move ease-out-quint group-data-open/navigation-menu-trigger:rotate-180 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </SDK.NavigationMenuTrigger>
  );
}

/** Slides toward the item that takes over, so the panels read as sitting side by side. */
function NavigationMenuContent({
  children,
  ...props
}: SlotProps<typeof SDK.NavigationMenuContent>) {
  return (
    <SDK.NavigationMenuContent
      {...withoutLayoutOverrides(props)}
      className={cn(
        "absolute start-0 top-0 max-h-(--panel-height) w-max overflow-y-auto p-2.5 pe-3 transition-[opacity,translate] duration-move ease-out-quint data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-opacity",
        "motion-safe:data-[motion=from-end]:data-starting-style:translate-x-12 motion-safe:data-[motion=from-start]:data-starting-style:-translate-x-12 motion-safe:data-[motion=to-end]:data-ending-style:translate-x-12 motion-safe:data-[motion=to-start]:data-ending-style:-translate-x-12",
        "motion-safe:rtl:data-[motion=from-end]:data-starting-style:-translate-x-12 motion-safe:rtl:data-[motion=from-start]:data-starting-style:translate-x-12 motion-safe:rtl:data-[motion=to-end]:data-ending-style:-translate-x-12 motion-safe:rtl:data-[motion=to-start]:data-ending-style:translate-x-12",
      )}
    >
      <NavigationMenuPlaceContext value="panel">{children}</NavigationMenuPlaceContext>
    </SDK.NavigationMenuContent>
  );
}

/** The one popup every panel opens in. It moves and resizes to fit the open one. */
function NavigationMenuViewport({
  side = "bottom",
  sideOffset = 8,
  ...props
}: SlotProps<typeof SDK.NavigationMenuViewport>) {
  const popoutContainer = usePopoutPortalContainer();
  return (
    <SDK.NavigationMenuViewport
      {...withoutLayoutOverrides(props)}
      container={popoutContainer}
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "z-popover h-(--viewport-height) w-(--viewport-width) max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-floating ring-1 ring-border outline-none [--panel-height:var(--available-height)]",
        "transition-[opacity,scale,width,height,left,top] duration-move ease-out-quint data-ending-style:opacity-0 data-ending-style:duration-exit data-starting-style:opacity-0 motion-safe:data-ending-style:scale-96 motion-safe:data-starting-style:scale-96 motion-reduce:transition-opacity",
      )}
    />
  );
}

/** Beside the triggers or in a panel, and it looks the part. Pass `current` for the page someone is on. */
function NavigationMenuLink(props: SlotProps<typeof SDK.NavigationMenuLink>) {
  const place = React.use(NavigationMenuPlaceContext);
  return (
    <SDK.NavigationMenuLink
      {...withoutLayoutOverrides(props)}
      className={cn(
        "flex items-center gap-1.5 [&_svg:not([class*='size-'])]:size-4",
        placeVariants({ place }),
      )}
    />
  );
}

type NavigationMenuLabelProps = {
  /** Makes the label a link to the page about the whole group. */
  href?: string;
  children: React.ReactNode;
};

/** Names a group of links in a panel. */
function NavigationMenuLabel({ href, children }: NavigationMenuLabelProps) {
  return (
    <div
      data-slot="navigation-menu-label"
      className="flex px-3 pb-2 text-[11px] font-medium tracking-[0.16em] text-muted-foreground uppercase"
    >
      {href ? (
        <SDK.NavigationMenuLink
          href={href}
          className={cn("flex items-center gap-1.5 rounded-sm hover:underline", FOCUS_RING)}
        >
          {children}
          <ForwardIcon className="size-3.5" aria-hidden="true" />
        </SDK.NavigationMenuLink>
      ) : (
        children
      )}
    </div>
  );
}

export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLabel,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
};
