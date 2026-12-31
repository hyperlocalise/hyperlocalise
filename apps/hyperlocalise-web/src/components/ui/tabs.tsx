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
import * as SDK from "@ui-sdk/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";

import { isKeyboardPress } from "@/components/ui/keyboard-press";
import {
  gapClassNames,
  paddingClassNames,
  withoutLayoutOverrides,
  type LayoutSpace,
  type WithoutStyling,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = WithoutStyling<
  Omit<React.ComponentProps<T>, "children">
> & {
  children?: React.ReactNode;
};

type TabsProps = Omit<SlotProps<typeof SDK.Tabs>, "onValueChange"> & {
  onValueChange?: (value: string) => void;
  /** The space between the list and the open panel. */
  spacing?: LayoutSpace;
  /**
   * `fill` takes the height the parent has left, and lets a panel be shorter than its content. Give
   * the panel `overflow="auto"`, or a child that scrolls.
   */
  height?: "content" | "fill";
};

/**
 * Views of one thing, with one open at a time. To choose a value in a form, use `SegmentedControl`.
 * For links to other pages, use `Button` links or the `Sidebar`.
 *
 * Arrow keys move between tabs and Enter or Space opens one, since many panels load data. Pass
 * `activation="automatic"` to open a tab as soon as it has focus.
 */
function Tabs({
  activation = "manual",
  orientation = "horizontal",
  onValueChange,
  spacing = "1u",
  height = "content",
  ...props
}: TabsProps) {
  const [byKeyboard, setByKeyboard] = React.useState(false);

  return (
    <SDK.Tabs
      {...withoutLayoutOverrides(props)}
      data-height={height}
      activation={activation}
      data-modality={byKeyboard ? "keyboard" : undefined}
      // Null means no tab is open, which only a controller can ask for.
      onValueChange={(value, details) => {
        setByKeyboard(isKeyboardPress(details.event));
        if (value !== null) onValueChange?.(value);
      }}
      orientation={orientation}
      className={cn(
        "group/tabs flex min-w-0 data-horizontal:flex-col",
        gapClassNames[spacing],
        height === "fill" && "h-full min-h-0 flex-1",
      )}
    />
  );
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col group-data-vertical/tabs:rounded-2xl data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "bg-muted",
        // Without side padding the first tab lines up with what is below the list.
        line: [
          "justify-start gap-1 bg-transparent group-data-horizontal/tabs:px-0",
          // On a phone the tabs slide sideways. The space above and below keeps the line under the
          // open tab, which hangs out of the list, from being cut off.
          "max-sm:group-data-horizontal/tabs:-my-1.5 max-sm:group-data-horizontal/tabs:box-content max-sm:group-data-horizontal/tabs:max-w-full max-sm:group-data-horizontal/tabs:overflow-x-auto max-sm:group-data-horizontal/tabs:overflow-y-hidden max-sm:group-data-horizontal/tabs:py-1.5 max-sm:group-data-horizontal/tabs:no-scrollbar",
        ],
      },
      size: {
        default: "group-data-horizontal/tabs:h-9",
        small: "group-data-horizontal/tabs:h-8",
      },
      /** `fill` shares the width between the tabs, except in the `line` variant. */
      width: {
        fit: "w-fit",
        fill: "w-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      width: "fit",
    },
  },
);

/** On a phone the open tab can start outside the list, when a link leads to it. */
function showOpenTab(list: HTMLElement | null) {
  const tab = list?.querySelector<HTMLElement>("[aria-selected='true']");
  if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
  const [box, tabBox] = [list.getBoundingClientRect(), tab.getBoundingClientRect()];
  if (tabBox.right > box.right) list.scrollLeft += tabBox.right - box.right;
  else if (tabBox.left < box.left) list.scrollLeft -= box.left - tabBox.left;
}

function TabsList({
  variant = "default",
  size = "default",
  width = "fit",
  ...props
}: SlotProps<typeof SDK.TabsList> & VariantProps<typeof tabsListVariants>) {
  return (
    <SDK.TabsList
      ref={showOpenTab}
      {...withoutLayoutOverrides(props)}
      data-variant={variant}
      data-size={size}
      className={cn(tabsListVariants({ variant, size, width }))}
    />
  );
}

function TabsTrigger({
  truncate = false,
  children,
  ...props
}: SlotProps<typeof SDK.TabsTab> & {
  /** The tab is as wide as its name, and cuts the name short once the list runs out of room. */
  truncate?: boolean;
}) {
  return (
    <SDK.TabsTab
      {...withoutLayoutOverrides(props)}
      className={cn(
        "relative touch-area inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-xl border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-subtle-foreground transition-[color,background-color,border-color,box-shadow] group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start group-data-vertical/tabs:px-2.5 group-data-vertical/tabs:py-1.5 hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "group-data-[size=small]/tabs-list:px-2.5 group-data-[size=small]/tabs-list:text-xs",
        "group-data-[variant=line]/tabs-list:flex-none group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:aria-selected:bg-transparent dark:group-data-[variant=line]/tabs-list:aria-selected:border-transparent dark:group-data-[variant=line]/tabs-list:aria-selected:bg-transparent",
        "aria-selected:bg-background aria-selected:text-foreground dark:aria-selected:border-input dark:aria-selected:bg-input/30 dark:aria-selected:text-foreground",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-end-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:aria-selected:after:opacity-100",
        // Actions started from the keyboard don't animate.
        "group-data-[modality=keyboard]/tabs:transition-none group-data-[modality=keyboard]/tabs:after:transition-none",
        truncate && "min-w-0 flex-auto",
      )}
    >
      {truncate ? <span className="truncate">{children}</span> : children}
    </SDK.TabsTab>
  );
}

const PANEL_OVERFLOWS = {
  visible: "",
  auto: "overflow-y-auto",
  hidden: "overflow-hidden",
} as const;

function TabsContent({
  spacing,
  padding = "0",
  overflow = "visible",
  ...props
}: SlotProps<typeof SDK.TabsPanel> & {
  /** Stacks the children in a column with this much space between them. */
  spacing?: LayoutSpace;
  padding?: LayoutSpace;
  /** `auto` scrolls the panel. It needs `height="fill"` on `Tabs`. */
  overflow?: keyof typeof PANEL_OVERFLOWS;
}) {
  return (
    <SDK.TabsPanel
      {...withoutLayoutOverrides(props)}
      className={cn(
        "flex-1 text-sm outline-none group-data-[height=fill]/tabs:min-h-0",
        spacing && ["flex flex-col", gapClassNames[spacing]],
        paddingClassNames[padding],
        PANEL_OVERFLOWS[overflow],
      )}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
