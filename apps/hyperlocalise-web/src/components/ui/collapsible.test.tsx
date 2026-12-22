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

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";

function Filters() {
  return (
    <Collapsible>
      <CollapsibleTrigger>Filters</CollapsibleTrigger>
      <CollapsibleContent className="pt-3">Origin</CollapsibleContent>
    </Collapsible>
  );
}

function panel() {
  return screen.getByText("Origin").closest("[data-slot=collapsible-panel]");
}

describe("CollapsibleContent", () => {
  it("animates when opened with a pointer, and not from the keyboard", async () => {
    const user = userEvent.setup();
    render(<Filters />);
    const trigger = screen.getByRole("button", { name: "Filters" });

    await user.click(trigger);
    expect(panel()).toHaveClass("collapsible-panel-motion");
    expect(panel()).not.toHaveClass("transition-none!");

    await user.click(trigger);
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(panel()).toHaveClass("transition-none!");
  });

  it("puts its class names inside the panel, so padding doesn't make it jump", async () => {
    const user = userEvent.setup();
    render(<Filters />);
    await user.click(screen.getByRole("button", { name: "Filters" }));

    expect(panel()).not.toHaveClass("pt-3");
    expect(screen.getByText("Origin")).toHaveClass("pt-3");
  });
});
