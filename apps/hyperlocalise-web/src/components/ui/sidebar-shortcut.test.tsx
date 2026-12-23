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
import { createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { Sidebar, SidebarContent, SidebarProvider, SidebarTrigger } from "./sidebar";
import { TooltipProvider } from "./tooltip";

function renderSidebar() {
  const { container } = render(
    <IntlProvider locale="en" messages={{}}>
      <TooltipProvider>
        <SidebarProvider>
          <Sidebar collapsible="icon">
            <SidebarContent>Projects</SidebarContent>
          </Sidebar>
          <SidebarTrigger />
        </SidebarProvider>
      </TooltipProvider>
    </IntlProvider>,
  );
  const wrapper = container.querySelector("[data-slot=sidebar-wrapper]")!;
  const sidebar = container.querySelector("[data-slot=sidebar]")!;
  return { wrapper, sidebar };
}

describe("Sidebar toggle", () => {
  it("skips the animation for the keyboard shortcut, then turns it back on", async () => {
    const user = userEvent.setup();
    const { wrapper, sidebar } = renderSidebar();

    await user.keyboard("{Control>}b{/Control}");

    expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await waitFor(() => expect(wrapper).not.toHaveAttribute("data-instant"));
  });

  it("animates when the button is clicked", async () => {
    const user = userEvent.setup();
    const { wrapper, sidebar } = renderSidebar();

    const seen: boolean[] = [];
    const observer = new MutationObserver(() => seen.push(true));
    observer.observe(wrapper, { attributes: true, attributeFilter: ["data-instant"] });
    await user.click(screen.getByRole("button"));

    expect(sidebar).toHaveAttribute("data-state", "collapsed");
    expect(seen).toEqual([]);
  });

  it("marks the shortcut toggle as instant", async () => {
    const user = userEvent.setup();
    const { wrapper } = renderSidebar();

    const values: Array<string | null> = [];
    const observer = new MutationObserver(() => values.push(wrapper.getAttribute("data-instant")));
    observer.observe(wrapper, { attributes: true, attributeFilter: ["data-instant"] });
    await user.keyboard("{Control>}b{/Control}");

    await waitFor(() => expect(values).toEqual(["true", null]));
  });

  it("leaves the keys to a page that already used them", () => {
    const { sidebar } = renderSidebar();
    const press = createEvent.keyDown(document.body, { key: "b", ctrlKey: true });
    press.preventDefault();

    fireEvent(document.body, press);

    expect(sidebar).toHaveAttribute("data-state", "expanded");
  });
});
