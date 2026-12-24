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
import type * as React from "react";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import * as SDK from "@ui-sdk/react/navigation-menu";
import { cva } from "class-variance-authority";

import { usePopoutPortalContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "children" | "className"
> & {
  children?: React.ReactNode;
  className?: string;
};

/**
 * The links at the top of a website, for the marketing pages. In the app, use `Sidebar`. For
 * actions, use `DropdownMenu`.
 */
function NavigationMenu({
  align = "start",
  className,
  children,
  ...props
}: SlotProps<typeof SDK.NavigationMenu> &
  Pick<React.ComponentProps<typeof SDK.NavigationMenuViewport>, "align">) {
  return (
    <SDK.NavigationMenu
      className={cn("relative flex max-w-max flex-1 items-center justify-center", className)}
      {...props}
    >
      {children}
      <NavigationMenuViewport align={align} />
    </SDK.NavigationMenu>
  );
}

function NavigationMenuList({ className, ...props }: SlotProps<typeof SDK.NavigationMenuList>) {
  return (
    <SDK.NavigationMenuList
      className={cn("flex flex-1 list-none items-center justify-center gap-0", className)}
      {...props}
    />
  );
}

function NavigationMenuItem({ className, ...props }: SlotProps<typeof SDK.NavigationMenuItem>) {
  return <SDK.NavigationMenuItem className={cn("relative", className)} {...props} />;
}

const navigationMenuTriggerStyle = cva(
  "group/navigation-menu-trigger inline-flex h-9 w-max items-center justify-center rounded-2xl px-4.5 py-2.5 text-sm font-medium transition-colors outline-none hover:bg-accent focus:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-open:bg-muted/50 data-open:hover:bg-muted data-open:focus:bg-muted",
);

function NavigationMenuTrigger({
  className,
  children,
  ...props
}: SlotProps<typeof SDK.NavigationMenuTrigger>) {
  return (
    <SDK.NavigationMenuTrigger className={cn(navigationMenuTriggerStyle(), className)} {...props}>
      {children}
      <CaretDownIcon
        className="relative top-px ms-1 size-3 transition-transform duration-move ease-out-quint group-data-open/navigation-menu-trigger:rotate-180 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </SDK.NavigationMenuTrigger>
  );
}

/** Slides toward the item that takes over, so the panels read as sitting side by side. */
function NavigationMenuContent({
  className,
  ...props
}: SlotProps<typeof SDK.NavigationMenuContent>) {
  return (
    <SDK.NavigationMenuContent
      className={cn(
        "absolute start-0 top-0 max-h-(--panel-height) w-max overflow-y-auto p-2.5 pe-3 transition-[opacity,translate] duration-move ease-out-quint data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-opacity",
        "motion-safe:data-[motion=from-end]:data-starting-style:translate-x-12 motion-safe:data-[motion=from-start]:data-starting-style:-translate-x-12 motion-safe:data-[motion=to-end]:data-ending-style:translate-x-12 motion-safe:data-[motion=to-start]:data-ending-style:-translate-x-12",
        "motion-safe:rtl:data-[motion=from-end]:data-starting-style:-translate-x-12 motion-safe:rtl:data-[motion=from-start]:data-starting-style:translate-x-12 motion-safe:rtl:data-[motion=to-end]:data-ending-style:-translate-x-12 motion-safe:rtl:data-[motion=to-start]:data-ending-style:translate-x-12",
        className,
      )}
      {...props}
    />
  );
}

/** The one popup every panel opens in. It moves and resizes to fit the open one. */
function NavigationMenuViewport({
  className,
  side = "bottom",
  sideOffset = 8,
  ...props
}: SlotProps<typeof SDK.NavigationMenuViewport>) {
  const popoutContainer = usePopoutPortalContainer();
  return (
    <SDK.NavigationMenuViewport
      container={popoutContainer}
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "z-popover h-(--viewport-height) w-(--viewport-width) max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-floating ring-1 ring-border outline-none [--panel-height:var(--available-height)]",
        "transition-[opacity,scale,width,height,left,top] duration-move ease-out-quint data-ending-style:opacity-0 data-ending-style:duration-exit data-starting-style:opacity-0 motion-safe:data-ending-style:scale-96 motion-safe:data-starting-style:scale-96 motion-reduce:transition-opacity",
        className,
      )}
      {...props}
    />
  );
}

/** Pass `current` for the page someone is on. */
function NavigationMenuLink({ className, ...props }: SlotProps<typeof SDK.NavigationMenuLink>) {
  return (
    <SDK.NavigationMenuLink
      className={cn(
        "flex items-center gap-1.5 rounded-2xl p-3 text-sm transition-colors outline-none hover:bg-accent focus:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 in-data-[slot=navigation-menu-content]:rounded-xl aria-[current=page]:bg-muted/50 aria-[current=page]:hover:bg-muted aria-[current=page]:focus:bg-muted [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
};
