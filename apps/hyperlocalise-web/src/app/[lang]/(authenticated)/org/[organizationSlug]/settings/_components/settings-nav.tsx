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
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormattedMessage, useIntl } from "react-intl";

import type { OrganizationCapability } from "@/api/auth/policy";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";

import {
  buildSettingsItemHref,
  filterVisibleSettingsNavGroups,
  resolveActiveSettingsNavItem,
  settingsNavGroups,
} from "./settings-nav-config";
import {
  settingsGroupMessages,
  settingsItemIcons,
  settingsItemMessages,
} from "./settings-nav-items";
import { settingsNavMessages as messages } from "./settings-nav.messages";

export function SettingsNav({
  organizationSlug,
  capabilities,
}: {
  organizationSlug: string;
  capabilities: readonly OrganizationCapability[];
}) {
  const intl = useIntl();
  const pathname = usePathname();
  const activeItem = resolveActiveSettingsNavItem(pathname, organizationSlug);
  const visibleGroups = filterVisibleSettingsNavGroups(settingsNavGroups, capabilities);

  return (
    <nav
      aria-label={intl.formatMessage(messages.navAriaLabel)}
      className="w-full border-b border-border bg-sidebar md:h-full md:w-[14.5rem] md:shrink-0 md:overflow-y-auto md:border-e md:border-b-0"
    >
      <Box
        display="flex"
        flexDirection="column"
        spacing="2.5u"
        paddingX="1u"
        paddingTop="2u"
        paddingBottom="3u"
      >
        {visibleGroups.map((group) => (
          <Rows key={group.id} spacing="0.25u">
            <span className="px-2.5 pb-1 text-sm font-medium text-sidebar-muted-foreground">
              <FormattedMessage {...settingsGroupMessages[group.id]} />
            </span>
            {group.items.map((item) => {
              const href = buildSettingsItemHref(organizationSlug, item.href);
              const isActive = item.id === activeItem;
              const Icon = settingsItemIcons[item.id];

              return (
                <Link
                  key={item.id}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-9 items-center gap-3 rounded-lg px-2.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isActive
                      ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent",
                  )}
                >
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  <FormattedMessage {...settingsItemMessages[item.id]} />
                </Link>
              );
            })}
          </Rows>
        ))}
      </Box>
    </nav>
  );
}
