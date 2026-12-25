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
import { Fragment, type ComponentProps, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";

import {
  settingsGroupMessages,
  settingsItemIcons,
  settingsItemMessages,
} from "./settings-nav-items";
import type { SettingsNavGroupId, SettingsNavItemId } from "./settings-sections";
import { settingsNavMessages as messages } from "./settings-nav.messages";

/** The menu of the settings. The app says which pages someone can open. */
export function SettingsNav({
  groups,
  activeItem,
  renderItemLink,
}: {
  groups: readonly {
    id: SettingsNavGroupId;
    items: readonly { id: SettingsNavItemId; href: string }[];
  }[];
  activeItem: SettingsNavItemId;
  /** Gets the `href` of an item as the app gave it. */
  renderItemLink: (href: string, props: ComponentProps<"a">) => ReactElement;
}) {
  const intl = useIntl();

  return (
    <nav
      aria-label={intl.formatMessage(messages.navAriaLabel)}
      className="w-full border-b border-border bg-sidebar md:h-full md:w-[14.5rem] md:shrink-0 md:overflow-y-auto md:border-e md:border-b-0"
    >
      <Box
        display="flex"
        flexDirection="column"
        spacing="3u"
        paddingX="1u"
        paddingTop="2u"
        paddingBottom="3u"
      >
        {groups.map((group) => (
          <Rows key={group.id} spacing="0.25u">
            <span className="px-2.5 pb-1 text-sm font-medium text-sidebar-muted-foreground">
              <FormattedMessage {...settingsGroupMessages[group.id]} />
            </span>
            {group.items.map((item) => {
              const isActive = item.id === activeItem;
              const Icon = settingsItemIcons[item.id];

              return (
                <Fragment key={item.id}>
                  {renderItemLink(item.href, {
                    "aria-current": isActive ? "page" : undefined,
                    className: cn(
                      "flex min-h-9 items-center gap-3 rounded-lg px-2.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      isActive
                        ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-accent",
                    ),
                    children: (
                      <>
                        <Icon className="size-5 shrink-0" aria-hidden="true" />
                        <FormattedMessage {...settingsItemMessages[item.id]} />
                      </>
                    ),
                  })}
                </Fragment>
              );
            })}
          </Rows>
        ))}
      </Box>
    </nav>
  );
}
