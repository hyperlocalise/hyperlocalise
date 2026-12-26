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
// @vitest-environment happy-dom

import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createIntl, IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";
import { TooltipProvider } from "@/components/ui/tooltip";

import { AppShellShortcuts } from "./app-shell-shortcuts";
import { buildGlobalNavigationGroups } from "./navigation-config";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/lib/navigation/use-org-router", () => ({ useOrgRouter: () => ({ push }) }));

const navigationGroups = buildGlobalNavigationGroups("acme", createIntl({ locale: "en" }));

function renderShortcuts(isContentEditor: boolean) {
  render(
    <IntlProvider locale="en" messages={{}}>
      <TooltipProvider>
        <AppShellShortcuts
          navigationGroups={navigationGroups}
          commandMenuShortcut={isContentEditor ? null : "mod+k"}
          isContentEditor={isContentEditor}
        />
      </TooltipProvider>
    </IntlProvider>,
  );
}

beforeEach(() => push.mockClear());

describe("AppShellShortcuts", () => {
  it("opens pages from the keyboard", async () => {
    const user = userEvent.setup();
    renderShortcuts(false);

    await user.keyboard("gp");
    expect(push).toHaveBeenLastCalledWith("/org/acme/projects");
    // C alone starts a request, and after G it opens QA.
    await user.keyboard("c");
    expect(push).toHaveBeenLastCalledWith("/org/acme/inbox/new");
    await user.keyboard("gc");
    expect(push).toHaveBeenLastCalledWith("/org/acme/qa");
    expect(push).toHaveBeenCalledTimes(3);
  });

  it("gives every shortcut its own keys", () => {
    renderShortcuts(false);
    const keys = shortcutStore.groups.flatMap((group) =>
      group.shortcuts.flatMap((shortcut) => shortcut.keys.split(" ")),
    );
    expect(keys).toHaveLength(new Set(keys).size);
  });

  it("keeps the editor's keys for translating", async () => {
    const user = userEvent.setup();
    renderShortcuts(true);

    await user.keyboard("gpc");
    expect(push).not.toHaveBeenCalled();
    expect(shortcutStore.groups.flatMap((group) => group.shortcuts.map(({ id }) => id))).toEqual([
      "shortcut-list",
    ]);
  });
});
