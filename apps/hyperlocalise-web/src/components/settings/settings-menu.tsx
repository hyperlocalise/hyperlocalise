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
import type { Icon } from "@phosphor-icons/react";
import {
  createElement,
  Fragment,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
} from "react";

import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

/** What the link or button of an item gets. */
export type SettingsMenuItemProps = {
  "aria-current": "page" | undefined;
  className: string;
  children: ReactNode;
};

export type SettingsMenuGroup<Id extends string> = {
  id: string;
  label: ReactNode;
  items: readonly {
    id: Id;
    icon: Icon;
    label: ReactNode;
    /** A mark at the end of the line, such as for changes that are not saved. */
    mark?: ReactNode;
  }[];
};

/** The menu beside settings pages, for a workspace and for a project. */
export function SettingsMenu<Id extends string>({
  "aria-label": ariaLabel,
  groups,
  activeItem,
  phoneLayout = "list",
  renderItem,
}: {
  "aria-label": string;
  groups: readonly SettingsMenuGroup<Id>[];
  activeItem: Id;
  /** `strip` is one line that scrolls sideways on a phone, so the page starts right below it. */
  phoneLayout?: "list" | "strip";
  /** The link or button of an item. */
  renderItem: (id: Id, props: SettingsMenuItemProps) => ReactElement;
}) {
  const isStrip = phoneLayout === "strip";
  const listRef = useRef<HTMLDivElement>(null);

  // The strip can hold more than a phone shows, so the open page's item may be past its edge.
  useEffect(() => {
    const list = listRef.current;
    if (!isStrip || !list || list.scrollWidth <= list.clientWidth) return;
    list
      .querySelector("[aria-current=page]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [activeItem, isStrip]);

  return (
    <nav
      aria-label={ariaLabel}
      className="w-full border-b border-border bg-sidebar md:h-full md:w-[14.5rem] md:shrink-0 md:overflow-y-auto md:border-e md:border-b-0"
    >
      <div
        ref={listRef}
        className={cn(
          "flex px-2",
          isStrip
            ? "gap-1 overflow-x-auto py-2 md:flex-col md:gap-6 md:overflow-visible md:pt-4 md:pb-6"
            : "flex-col gap-6 pt-4 pb-6",
        )}
      >
        {groups.map((group) => (
          <div
            key={group.id}
            className={cn("flex", isStrip ? "gap-1 md:flex-col md:gap-0.5" : "flex-col gap-0.5")}
          >
            <span
              className={cn(
                "px-2.5 pb-1 text-sm font-medium text-sidebar-muted-foreground",
                isStrip && "hidden md:block",
              )}
            >
              {group.label}
            </span>
            {group.items.map((item) => {
              const isActive = item.id === activeItem;
              return (
                <Fragment key={item.id}>
                  {renderItem(item.id, {
                    "aria-current": isActive ? "page" : undefined,
                    className: cn(
                      "relative flex min-h-9 max-md:min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-start text-base outline-none touch-manipulation select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      isStrip && "shrink-0 whitespace-nowrap md:shrink md:whitespace-normal",
                      // In the corner on a phone, so that the items after it stay in place.
                      isStrip &&
                        "max-md:[&>[data-slot=status-dot]]:absolute max-md:[&>[data-slot=status-dot]]:end-1 max-md:[&>[data-slot=status-dot]]:top-1.5",
                      isActive
                        ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-accent active:bg-sidebar-accent",
                    ),
                    children: (
                      <>
                        {createElement(item.icon, {
                          className: "size-5 shrink-0",
                          "aria-hidden": true,
                        })}
                        {item.mark ? (
                          <Text tagName="span" size="inherit" minWidth="0" flexSize="grow">
                            {item.label}
                          </Text>
                        ) : (
                          item.label
                        )}
                        {item.mark}
                      </>
                    ),
                  })}
                </Fragment>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}
