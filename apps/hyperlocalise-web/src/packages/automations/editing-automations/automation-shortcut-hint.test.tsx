// @vitest-environment happy-dom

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
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { ShortcutHost } from "@/components/ui/shortcuts/shortcut-host";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";
import { TooltipProvider } from "@/components/ui/tooltip";

import { AutomationShortcutAffordance, ShortcutHintAnchor } from "./automation-shortcut-hint";

describe("automation shortcut hints", () => {
  it("shows the keys while hints are revealed, and opens the list from the tip", async () => {
    const user = userEvent.setup();
    render(
      <IntlProvider locale="en" messages={{}}>
        <TooltipProvider>
          <ShortcutHost />
          <ShortcutHintAnchor shortcut="save">
            <button type="button">Save</button>
          </ShortcutHintAnchor>
          <AutomationShortcutAffordance />
        </TooltipProvider>
      </IntlProvider>,
    );

    expect(screen.queryByText("Ctrl+S")).not.toBeInTheDocument();
    act(() => shortcutStore.setRevealed(true));
    expect(screen.getByText("Ctrl+S")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hold Ctrl" }));
    expect(screen.queryByText("Ctrl+S")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
  });
});
