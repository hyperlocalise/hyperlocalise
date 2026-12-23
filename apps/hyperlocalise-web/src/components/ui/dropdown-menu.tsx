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
import * as SDK from "@ui-sdk/react/menu";
import { FormattedMessage } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";
import { CaretRightIcon, CheckIcon } from "@phosphor-icons/react";

import { dropdownMenuMessages } from "./dropdown-menu.messages";

type SlotProps<T extends React.ElementType> = Omit<React.ComponentProps<T>, "className"> & {
  className?: string;
};

const SURFACE_CLASS_NAME = cn(
  "group/dropdown-menu flex max-h-(--available-height) flex-col overflow-hidden rounded-2xl bg-popover/95 text-popover-foreground shadow-floating ring-1 ring-border outline-none backdrop-blur-xl",
  "transition-opacity duration-100 ease-out-quint data-starting-style:opacity-0 data-ending-style:opacity-0 data-[modality=keyboard]:transition-none",
  // A sheet on small touch screens, with `presentation="auto"`.
  "data-[presentation=sheet]:max-h-[85dvh] data-[presentation=sheet]:w-auto data-[presentation=sheet]:max-w-none data-[presentation=sheet]:rounded-b-none",
);

const ITEM_CLASS_NAME =
  "group/dropdown-menu-item relative flex cursor-default items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-hidden select-none group-data-[presentation=sheet]/dropdown-menu:py-3 data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-pending:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

/** Opens from a trigger. `presentation="auto"` shows a sheet on small touch screens. */
function DropdownMenu(props: SDK.MenuProps) {
  return <SDK.Menu {...props} />;
}

function DropdownMenuTrigger(props: React.ComponentProps<typeof SDK.MenuTrigger>) {
  return <SDK.MenuTrigger {...props} />;
}

/** An area that opens the menu at the pointer on a right-click or long press. */
function DropdownMenuContextTrigger(props: React.ComponentProps<typeof SDK.MenuContextTrigger>) {
  return <SDK.MenuContextTrigger {...props} />;
}

type DropdownMenuContentProps<Payload = unknown> = Omit<
  React.ComponentProps<typeof SDK.MenuContent<Payload>>,
  "className"
> & { className?: string };

/** The items scroll, not the menu around them, so its edges can blur while there is more. */
function MenuScroller({ children }: { children?: React.ReactNode }) {
  return (
    <ScrollArea overscroll="contain" tabStop={false}>
      <div className="p-1 group-data-[presentation=sheet]/dropdown-menu:p-3">{children}</div>
    </ScrollArea>
  );
}

type MenuChildren<Payload> = React.ComponentProps<typeof SDK.MenuContent<Payload>>["children"];

/** Puts the items in the scroller. ui-sdk also takes a function that draws them from its state. */
function scrolling<Payload>(children: MenuChildren<Payload>): MenuChildren<Payload> {
  if (typeof children !== "function") return <MenuScroller>{children}</MenuScroller>;
  return (...args) => <MenuScroller>{children(...args)}</MenuScroller>;
}

function DropdownMenuContent<Payload = unknown>({
  align = "start",
  sideOffset = 4,
  container,
  className,
  children,
  ...props
}: DropdownMenuContentProps<Payload>) {
  const defaultContainer = useTopLayerContainer();
  return (
    <SDK.MenuContent<Payload>
      align={align}
      sideOffset={sideOffset}
      container={container ?? defaultContainer}
      className={cn(
        SURFACE_CLASS_NAME,
        "max-w-[min(20rem,var(--available-width))] min-w-48",
        className,
      )}
      {...props}
    >
      {scrolling(children)}
    </SDK.MenuContent>
  );
}

function DropdownMenuGroup(props: React.ComponentProps<typeof SDK.MenuGroup>) {
  return <SDK.MenuGroup {...props} />;
}

function DropdownMenuLabel({ className, ...props }: SlotProps<typeof SDK.MenuGroupLabel>) {
  return (
    <SDK.MenuGroupLabel
      className={cn("px-3 py-2.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

function DropdownMenuItem({
  className,
  variant = "default",
  disabled,
  onClick,
  ...props
}: Omit<SlotProps<typeof SDK.MenuItem>, "destructive"> & {
  variant?: "default" | "destructive";
}) {
  return (
    <SDK.MenuItem
      destructive={variant === "destructive"}
      disabled={disabled}
      // A disabled item keeps focus, so Enter would still reach a plain click handler.
      onClick={disabled ? undefined : onClick}
      className={cn(
        ITEM_CLASS_NAME,
        "data-destructive:text-destructive data-destructive:data-highlighted:bg-destructive-muted data-destructive:data-highlighted:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Room for something that isn't a menu item, such as a text field. It keeps its own keys, so
 * typing doesn't move through the items. Prefer a popover when a field is the main content.
 */
function DropdownMenuPanel({ className, onKeyDown, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dropdown-menu-panel"
      className={cn("p-2", className)}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        // Escape still closes the menu.
        if (event.key !== "Escape") event.stopPropagation();
      }}
      {...props}
    />
  );
}

function DropdownMenuSub(props: SDK.MenuSubProps) {
  return <SDK.MenuSub {...props} />;
}

function DropdownMenuSubTrigger({
  className,
  children,
  ...props
}: Omit<SlotProps<typeof SDK.MenuSubTrigger>, "children"> & { children?: React.ReactNode }) {
  return (
    <SDK.MenuSubTrigger
      className={cn(
        ITEM_CLASS_NAME,
        "data-open:bg-accent data-open:text-accent-foreground",
        className,
      )}
      {...props}
    >
      {children}
      <SDK.MenuItemIcon mirror className="ms-auto">
        <CaretRightIcon />
      </SDK.MenuItemIcon>
    </SDK.MenuSubTrigger>
  );
}

function DropdownMenuSubContent({
  align = "start",
  alignOffset = -4,
  className,
  children,
  ...props
}: DropdownMenuContentProps) {
  return (
    <SDK.MenuSubContent
      align={align}
      alignOffset={alignOffset}
      className={cn(
        SURFACE_CLASS_NAME,
        "max-w-[min(20rem,var(--available-width))] min-w-36",
        className,
      )}
      {...props}
    >
      {scrolling(children)}
    </SDK.MenuSubContent>
  );
}

type ChoiceItemProps = {
  children?: React.ReactNode;
  /** Where the check goes. `none` leaves the checked look to `className`. */
  indicator?: "start" | "end" | "none";
};

const CHOICE_PADDING_CLASS_NAME = { start: "", end: "pe-9", none: "" };

function ChoiceIndicator({ position }: { position: "start" | "end" | "none" }) {
  if (position === "none") return null;
  return (
    <SDK.MenuItemIndicator
      keepMounted
      className={cn(
        "flex items-center justify-center data-unchecked:invisible",
        position === "end" && "absolute inset-e-3",
      )}
    >
      <CheckIcon aria-hidden />
    </SDK.MenuItemIndicator>
  );
}

function DropdownMenuCheckboxItem({
  className,
  children,
  indicator = "end",
  value,
  ...props
}: Omit<SlotProps<typeof SDK.MenuCheckboxItem>, "children" | "value"> &
  ChoiceItemProps & { value?: string }) {
  const id = React.useId();
  return (
    <SDK.MenuCheckboxItem
      value={value ?? id}
      className={cn(ITEM_CLASS_NAME, CHOICE_PADDING_CLASS_NAME[indicator], className)}
      {...props}
    >
      <ChoiceIndicator position={indicator} />
      {children}
    </SDK.MenuCheckboxItem>
  );
}

function DropdownMenuRadioGroup<T extends string = string>(
  props: React.ComponentProps<typeof SDK.MenuRadioGroup<T>>,
) {
  return <SDK.MenuRadioGroup<T> {...props} />;
}

function DropdownMenuRadioItem({
  className,
  children,
  indicator = "end",
  ...props
}: Omit<SlotProps<typeof SDK.MenuRadioItem>, "children"> & ChoiceItemProps) {
  return (
    <SDK.MenuRadioItem
      className={cn(ITEM_CLASS_NAME, CHOICE_PADDING_CLASS_NAME[indicator], className)}
      {...props}
    >
      <ChoiceIndicator position={indicator} />
      {children}
    </SDK.MenuRadioItem>
  );
}

function DropdownMenuSeparator({ className, ...props }: SlotProps<typeof SDK.MenuSeparator>) {
  return (
    <SDK.MenuSeparator className={cn("-mx-1 my-1 h-px bg-border-faint", className)} {...props} />
  );
}

function ComingSoonBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "ms-auto inline-flex shrink-0 items-center rounded-full border border-border bg-muted px-1.5 py-0.5 text-2xs leading-none font-medium text-muted-foreground",
        className,
      )}
    >
      <FormattedMessage {...dropdownMenuMessages.comingSoon} />
    </span>
  );
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      // Key order doesn't follow the reading direction: ⌘S would show as S⌘.
      dir="ltr"
      className={cn(
        "ms-auto text-xs tracking-widest text-muted-foreground group-data-highlighted/dropdown-menu-item:text-accent-foreground",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuHint({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-hint"
      className={cn(
        "ms-auto text-xs text-muted-foreground group-data-highlighted/dropdown-menu-item:text-accent-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** Opens one menu from many triggers, such as the rows of a list. */
const createDropdownMenuController = SDK.createMenuController;
type DropdownMenuController<Payload = unknown> = SDK.MenuController<Payload>;

export {
  ComingSoonBadge,
  createDropdownMenuController,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContextTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuPanel,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuHint,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
export type { DropdownMenuController };
