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
import type { ComponentProps, ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsMenu } from "@/components/settings/settings-menu";

import { settingsNavMessages as messages } from "./settings-nav.messages";
import {
  settingsGroupMessages,
  settingsItemIcons,
  settingsItemMessages,
} from "./settings-nav-items";
import type { SettingsNavGroupId, SettingsNavItemId } from "./settings-sections";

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
  const hrefs = new Map(groups.flatMap(({ items }) => items.map(({ id, href }) => [id, href])));

  return (
    <SettingsMenu
      aria-label={intl.formatMessage(messages.navAriaLabel)}
      groups={groups.map((group) => ({
        id: group.id,
        label: <FormattedMessage {...settingsGroupMessages[group.id]} />,
        items: group.items.map(({ id }) => ({
          id,
          icon: settingsItemIcons[id],
          label: <FormattedMessage {...settingsItemMessages[id]} />,
        })),
      }))}
      activeItem={activeItem}
      renderItem={(id, props) => renderItemLink(hrefs.get(id) ?? "", props)}
    />
  );
}
