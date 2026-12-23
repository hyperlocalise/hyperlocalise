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
import { useIntl } from "react-intl";

import { ShortcutHost } from "@/components/ui/shortcuts/shortcut-host";
import {
  SHORTCUT_PRIORITY,
  type ShortcutDefinition,
} from "@/components/ui/shortcuts/shortcut-store";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { SIDEBAR_KEYBOARD_SHORTCUT } from "@/components/ui/sidebar";
import { useOrgRouter } from "@/lib/navigation/use-org-router";

import { appShellShortcutsMessages as messages } from "./app-shell-shortcuts.messages";
import type { NavigationGroup, NavigationItem } from "./navigation-config";

/**
 * The shortcuts that work on every page, and the list of them. The content editor keeps its keys
 * for translating: there, only the shortcut list works, so a stray key can't leave a string.
 */
export function AppShellShortcuts({
  navigationGroups = [],
  commandMenuShortcut,
  isContentEditor = false,
}: {
  navigationGroups?: readonly NavigationGroup[];
  /** Null where the page has no command menu, or uses those keys itself. */
  commandMenuShortcut: string | null;
  isContentEditor?: boolean;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const pages = isContentEditor
    ? []
    : navigationGroups
        .flatMap((group) => group.items)
        .filter((item) => item.shortcut && !item.preview && !item.disabled);
  const openPage = (item: NavigationItem): ShortcutDefinition => ({
    id: item.href,
    label: item.label,
    keys: item.shortcut!,
    run: () => router.push(item.href),
  });
  const isGoTo = (item: NavigationItem) => item.shortcut!.startsWith("g>");

  useShortcutGroup({
    id: "go-to",
    label: intl.formatMessage(messages.goTo),
    priority: SHORTCUT_PRIORITY.goTo,
    shortcuts: pages.filter(isGoTo).map(openPage),
  });
  useShortcutGroup({
    id: "everywhere",
    label: intl.formatMessage(shortcutsMessages.everywhere),
    priority: SHORTCUT_PRIORITY.everywhere,
    shortcuts: [
      ...(commandMenuShortcut
        ? [
            {
              id: "command-menu",
              label: intl.formatMessage(messages.commandMenu),
              keys: commandMenuShortcut,
            },
          ]
        : []),
      ...pages.filter((item) => !isGoTo(item)).map(openPage),
      ...(isContentEditor
        ? []
        : [
            {
              id: "sidebar",
              label: intl.formatMessage(messages.sidebar),
              keys: SIDEBAR_KEYBOARD_SHORTCUT,
            },
          ]),
    ],
  });

  return <ShortcutHost />;
}
