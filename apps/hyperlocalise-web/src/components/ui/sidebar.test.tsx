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
import { describe, expect, it } from "vite-plus/test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { SidebarMenuButton, SidebarTrigger, SidebarProvider } from "./sidebar";
import { TooltipProvider } from "./tooltip";

describe("SidebarTrigger Accessibility", () => {
  it("SidebarTrigger renders with icons inside the button", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        IntlProvider,
        { locale: "en", messages: {} },
        React.createElement(
          SidebarProvider,
          {},
          React.createElement(TooltipProvider, {}, React.createElement(SidebarTrigger, {})),
        ),
      ),
    );

    // Check that the button is present
    expect(markup).toContain("<button");
    // Check that the icon and sr-only text are present
    expect(markup).toMatch(/Collapse Sidebar|Expand Sidebar/);

    // The key part: verify no nested buttons and that the content is inside the button
    const buttonCount = (markup.match(/<button/g) || []).length;
    expect(buttonCount).toBe(1);

    // Verify the icon is inside the button
    // A simple way is to check that the button tag is NOT self-closing before the icon
    const buttonOpenIndex = markup.indexOf("<button");
    const iconIndex = markup.indexOf("<svg");
    const buttonCloseIndex = markup.indexOf("</button>");

    expect(buttonOpenIndex).toBeLessThan(iconIndex);
    expect(iconIndex).toBeLessThan(buttonCloseIndex);
  });
});

describe("SidebarMenuButton", () => {
  it("keeps its own look when it has a tooltip", () => {
    const classesOf = (tooltip?: string) => {
      const markup = renderToStaticMarkup(
        <SidebarProvider>
          <TooltipProvider>
            <SidebarMenuButton
              render={<a href="/projects" />}
              tooltip={tooltip}
              className="rounded-md"
            >
              Projects
            </SidebarMenuButton>
          </TooltipProvider>
        </SidebarProvider>,
      );
      return /<a [^>]*class="([^"]*)"/.exec(markup)?.[1];
    };

    expect(classesOf("Projects")).toContain("items-center");
    expect(classesOf("Projects")).toContain("rounded-md");
    expect(classesOf("Projects")).toBe(classesOf());
  });
});
