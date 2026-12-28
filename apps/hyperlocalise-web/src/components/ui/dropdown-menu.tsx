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

import { NextIcon } from "@/components/ui/app-icons";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";
import { CheckIcon } from "@phosphor-icons/react";

import { dropdownMenuMessages } from "./dropdown-menu.messages";

type SlotProps<T extends React.ElementType> = WithoutStyling<React.ComponentProps<T>>;

/** `sm`, `md` and `lg` are the widths of `PopoverContent`. */
const WIDTH_CLASS_NAMES = {
  /** As wide as the longest item, between `minWidth` and 20rem. */
  auto: "",
  "2xs": "w-48",
  xs: "w-56",
  sm: "w-64",
  md: "w-72",
  lg: "w-80",
} as const;

const MIN_WIDTH_CLASS_NAMES = {
  "3xs": "min-w-36",
  "2xs": "min-w-48",
  xs: "min-w-56",
  sm: "min-w-64",
  md: "min-w-72",
} as const;

/** The heights of `ScrollArea`, or the room on screen where that is less. */
const MAX_HEIGHT_CLASS_NAMES = {
  none: "",
  medium: "max-h-[min(16rem,var(--available-height))]",
  large: "max-h-[min(24rem,var(--available-height))]",
} as const;

type MenuSizeProps = {
  /** Set a width when items hold wrapping text. Other menus fit their longest item. */
  width?: keyof typeof WIDTH_CLASS_NAMES;
  /** The least width of a menu that fits its items. */
  minWidth?: keyof typeof MIN_WIDTH_CLASS_NAMES;
  /** The items scroll past this height. For long lists. */
  maxHeight?: keyof typeof MAX_HEIGHT_CLASS_NAMES;
};

function menuSizeClassName({ width = "auto", minWidth, maxHeight = "none" }: MenuSizeProps) {
  return cn(
    "max-w-[min(20rem,var(--available-width))]",
    minWidth && MIN_WIDTH_CLASS_NAMES[minWidth],
    WIDTH_CLASS_NAMES[width],
    MAX_HEIGHT_CLASS_NAMES[maxHeight],
  );
}

const SURFACE_CLASS_NAME = cn(
  "group/dropdown-menu flex max-h-(--available-height) flex-col overflow-hidden rounded-2xl bg-popover/95 text-popover-foreground shadow-floating ring-1 ring-border outline-none backdrop-blur-xl",
  "transition-opacity duration-100 ease-out-quint data-starting-style:opacity-0 data-ending-style:opacity-0 data-[modality=keyboard]:transition-none",
  // A sheet on small touch screens, with `presentation="auto"`. ui-sdk slides it, so it doesn't fade.
  "data-[presentation=sheet]:opacity-100 data-[presentation=sheet]:transition-none",
  "data-[presentation=sheet]:max-h-[85dvh] data-[presentation=sheet]:w-auto data-[presentation=sheet]:max-w-none data-[presentation=sheet]:rounded-b-none",
);

const ITEM_CLASS_NAME =
  "group/dropdown-menu-item relative flex cursor-default gap-2.5 rounded-xl px-3 py-2 text-sm outline-hidden select-none group-data-[presentation=sheet]/dropdown-menu:py-3 data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-pending:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

const ITEM_ALIGN_CLASS_NAMES = { center: "items-center", start: "items-start" } as const;

/**
 * A list of actions, or of a few settings, that opens from a button. To choose a value in a form, use
 * `Select`. To search a long list, use `Command` in a `Popover`. `presentation="auto"` shows a sheet
 * on small touch screens.
 */
function DropdownMenu(props: SDK.MenuProps) {
  return <SDK.Menu {...props} />;
}

/** Pass the control to `render`, usually a `Button`. */
function DropdownMenuTrigger(props: SlotProps<typeof SDK.MenuTrigger>) {
  return <SDK.MenuTrigger {...withoutLayoutOverrides(props)} />;
}

/**
 * An area that opens the menu at the pointer on a right-click or long press. An outline marks the
 * area the open menu acts on. It takes no space, so nothing moves. For a row or a card in a list,
 * use `RowMenu`.
 */
function DropdownMenuContextTrigger({
  outline = true,
  ...props
}: SlotProps<typeof SDK.MenuContextTrigger> & {
  /** Off when what it renders marks itself while it has `data-open`. */
  outline?: boolean;
}) {
  return (
    <SDK.MenuContextTrigger
      {...withoutLayoutOverrides(props)}
      className={
        outline
          ? "data-open:outline-2 data-open:-outline-offset-2 data-open:outline-primary/50"
          : undefined
      }
    />
  );
}

/** It still fades out, so the eye can follow it back to where it came from. */
const NO_FADE_IN_CLASS_NAME =
  "data-[presentation=popover]:data-open:transition-none data-[presentation=popover]:data-open:data-starting-style:opacity-100";

/** Whether a menu fades in. Its submenus open the same way. */
const FadeInContext = React.createContext(true);

type DropdownMenuContentProps<Payload = unknown> = WithoutStyling<
  React.ComponentProps<typeof SDK.MenuContent<Payload>>
> &
  MenuSizeProps;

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
  width,
  minWidth = "2xs",
  maxHeight,
  fadeIn = true,
  children,
  ...props
}: DropdownMenuContentProps<Payload> & {
  /** Off for a menu that opens at the pointer, which shows at once as the computer's own menus do. */
  fadeIn?: boolean;
}) {
  const defaultContainer = useTopLayerContainer();
  return (
    <FadeInContext value={fadeIn}>
      <SDK.MenuContent<Payload>
        {...withoutLayoutOverrides(props)}
        align={align}
        sideOffset={sideOffset}
        container={container ?? defaultContainer}
        className={cn(
          SURFACE_CLASS_NAME,
          !fadeIn && NO_FADE_IN_CLASS_NAME,
          menuSizeClassName({ width, minWidth, maxHeight }),
        )}
      >
        {scrolling(children)}
      </SDK.MenuContent>
    </FadeInContext>
  );
}

function DropdownMenuGroup(props: SlotProps<typeof SDK.MenuGroup>) {
  return <SDK.MenuGroup {...withoutLayoutOverrides(props)} />;
}

function DropdownMenuLabel(props: SlotProps<typeof SDK.MenuGroupLabel>) {
  return (
    <SDK.MenuGroupLabel
      {...withoutLayoutOverrides(props)}
      className="px-3 py-2.5 text-xs text-muted-foreground"
    />
  );
}

/** What a field is set to now, at the end of the item that changes it. */
function MenuItemValue({ children }: { children?: React.ReactNode }) {
  if (children === undefined) return null;
  return (
    <span
      data-slot="dropdown-menu-value"
      className="ms-auto flex max-w-44 min-w-0 items-center gap-1.5 ps-4 text-muted-foreground group-data-open/dropdown-menu-item:text-accent-foreground group-data-highlighted/dropdown-menu-item:text-accent-foreground"
    >
      {children}
    </span>
  );
}

function DropdownMenuItem({
  align = "center",
  variant = "default",
  disabled,
  current,
  onClick,
  children,
  ...props
}: Omit<SlotProps<typeof SDK.MenuItem>, "destructive" | "children"> & {
  children?: React.ReactNode;
  variant?: "default" | "destructive";
  /** What the field is set to now, for an item that changes it at once. */
  current?: React.ReactNode;
  /** `start` keeps the icon beside the first line when the item has a description. */
  align?: keyof typeof ITEM_ALIGN_CLASS_NAMES;
}) {
  return (
    <SDK.MenuItem
      {...withoutLayoutOverrides(props)}
      destructive={variant === "destructive"}
      disabled={disabled}
      // A disabled item keeps focus, so Enter would still reach a plain click handler.
      onClick={disabled ? undefined : onClick}
      className={cn(
        ITEM_CLASS_NAME,
        ITEM_ALIGN_CLASS_NAMES[align],
        "data-destructive:text-destructive data-destructive:data-highlighted:bg-destructive-muted data-destructive:data-highlighted:text-destructive",
      )}
    >
      {children}
      <MenuItemValue>{current}</MenuItemValue>
    </SDK.MenuItem>
  );
}

function DropdownMenuSub(props: SDK.MenuSubProps) {
  return <SDK.MenuSub {...props} />;
}

function DropdownMenuSubTrigger({
  children,
  value,
  ...props
}: Omit<SlotProps<typeof SDK.MenuSubTrigger>, "children"> & {
  children?: React.ReactNode;
  /** What the field is set to now, with its icon or picture, for a submenu that changes a field. */
  value?: React.ReactNode;
}) {
  return (
    <SDK.MenuSubTrigger
      {...withoutLayoutOverrides(props)}
      className={cn(
        ITEM_CLASS_NAME,
        "items-center data-open:bg-accent data-open:text-accent-foreground",
      )}
    >
      {children}
      <MenuItemValue>{value}</MenuItemValue>
      <SDK.MenuItemIcon mirror className={value === undefined ? "ms-auto" : undefined}>
        <NextIcon />
      </SDK.MenuItemIcon>
    </SDK.MenuSubTrigger>
  );
}

function DropdownMenuSubContent({
  align = "start",
  alignOffset = -4,
  width,
  minWidth = "3xs",
  maxHeight,
  children,
  ...props
}: DropdownMenuContentProps) {
  const fadeIn = React.useContext(FadeInContext);
  return (
    <SDK.MenuSubContent
      {...withoutLayoutOverrides(props)}
      align={align}
      alignOffset={alignOffset}
      className={cn(
        SURFACE_CLASS_NAME,
        !fadeIn && NO_FADE_IN_CLASS_NAME,
        menuSizeClassName({ width, minWidth, maxHeight }),
      )}
    >
      {scrolling(children)}
    </SDK.MenuSubContent>
  );
}

type ChoiceItemProps = {
  children?: React.ReactNode;
  /** Where the check goes. */
  indicator?: "start" | "end";
};

const CHOICE_CLASS_NAMES = {
  start: cn(ITEM_CLASS_NAME, "items-center"),
  end: cn(ITEM_CLASS_NAME, "items-center pe-9"),
};

function ChoiceIndicator({ position }: { position: "start" | "end" }) {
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
  children,
  indicator = "end",
  value,
  ...props
}: Omit<SlotProps<typeof SDK.MenuCheckboxItem>, "children" | "value"> &
  ChoiceItemProps & { value?: string }) {
  const id = React.useId();
  return (
    <SDK.MenuCheckboxItem
      {...withoutLayoutOverrides(props)}
      value={value ?? id}
      className={CHOICE_CLASS_NAMES[indicator]}
    >
      <ChoiceIndicator position={indicator} />
      {children}
    </SDK.MenuCheckboxItem>
  );
}

type RadioLayout = "list" | "segmented";

const RadioLayoutContext = React.createContext<RadioLayout>("list");

function DropdownMenuRadioGroup<T extends string = string>({
  layout = "list",
  ...props
}: WithoutStyling<React.ComponentProps<typeof SDK.MenuRadioGroup<T>>> & {
  /** `segmented` puts a few short choices, such as icons, side by side in one row. */
  layout?: RadioLayout;
}) {
  return (
    <RadioLayoutContext value={layout}>
      <SDK.MenuRadioGroup<T>
        {...withoutLayoutOverrides(props)}
        className={
          layout === "segmented"
            ? "m-1 grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1"
            : undefined
        }
      />
    </RadioLayoutContext>
  );
}

/** In a segmented group the raised background shows the choice, so there is no check. */
const SEGMENT_CLASS_NAME = cn(
  ITEM_CLASS_NAME,
  "h-8 items-center justify-center rounded-lg p-0 text-muted-foreground data-checked:bg-background data-checked:text-foreground data-checked:shadow-resting data-highlighted:bg-transparent data-highlighted:text-foreground data-highlighted:ring-2 data-highlighted:ring-ring/40 data-highlighted:data-checked:bg-background data-checked:dark:bg-accent",
);

function DropdownMenuRadioItem({
  children,
  indicator = "end",
  ...props
}: Omit<SlotProps<typeof SDK.MenuRadioItem>, "children"> & ChoiceItemProps) {
  const segmented = React.useContext(RadioLayoutContext) === "segmented";
  return (
    <SDK.MenuRadioItem
      {...withoutLayoutOverrides(props)}
      className={segmented ? SEGMENT_CLASS_NAME : CHOICE_CLASS_NAMES[indicator]}
    >
      {segmented ? null : <ChoiceIndicator position={indicator} />}
      {children}
    </SDK.MenuRadioItem>
  );
}

function DropdownMenuSeparator(props: SlotProps<typeof SDK.MenuSeparator>) {
  return (
    <SDK.MenuSeparator
      {...withoutLayoutOverrides(props)}
      className="-mx-1 my-1 h-px bg-border-faint"
    />
  );
}

function ComingSoonBadge() {
  return (
    <span className="ms-auto inline-flex shrink-0 items-center rounded-full border border-border bg-muted px-1.5 py-0.5 text-2xs leading-none font-medium text-muted-foreground">
      <FormattedMessage {...dropdownMenuMessages.comingSoon} />
    </span>
  );
}

function DropdownMenuShortcut(props: WithoutStyling<React.ComponentProps<"span">>) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      // Key order doesn't follow the reading direction: ⌘S would show as S⌘.
      dir="ltr"
      {...withoutLayoutOverrides(props)}
      className="ms-auto text-xs tracking-widest text-muted-foreground group-data-highlighted/dropdown-menu-item:text-accent-foreground"
    />
  );
}

function DropdownMenuHint(props: WithoutStyling<React.ComponentProps<"span">>) {
  return (
    <span
      data-slot="dropdown-menu-hint"
      {...withoutLayoutOverrides(props)}
      className="ms-auto text-xs text-muted-foreground group-data-highlighted/dropdown-menu-item:text-accent-foreground"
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
