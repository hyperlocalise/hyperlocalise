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
import { usePathname } from "next/navigation";

import { parseContentEditorRoute } from "./navigation-config";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { AppShellNavigation, useHasScopedNavigation } from "./app-shell-navigation";
import { appShellNavigationMessages } from "./app-shell-navigation.messages";

/**
 * The project, domain or Hyperlab menu, drawn inside the raised content panel beside the page.
 * Pages without one draw nothing. On small screens the menu lives in the navigation sheet instead.
 */
export const AppShellScopedPanel = observer(function AppShellScopedPanel({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const pathname = usePathname();
  const hasScopedNavigation = useHasScopedNavigation(organizationSlug);

  if (!hasScopedNavigation || parseContentEditorRoute(pathname)) {
    return null;
  }

  return (
    <nav
      aria-label={intl.formatMessage(appShellNavigationMessages.scopedNavigationAriaLabel)}
      data-slot="app-shell-scoped-panel"
      className="hidden w-55 shrink-0 flex-col overflow-y-auto border-e border-border pt-4 pe-3 pb-6 ps-4 md:flex"
    >
      <AppShellNavigation organizationSlug={organizationSlug} scope="scoped" />
    </nav>
  );
});
