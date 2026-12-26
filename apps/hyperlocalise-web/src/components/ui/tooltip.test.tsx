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
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { PopoutDocumentContext } from "./popout-document";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

/** Longer than ui-sdk's 400ms group window, so one test's tooltip can't open the next at once. */
const GROUP_COOLDOWN_MS = 450;
const DELAY_MS = 60;

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

function Example({ name }: { name: string }) {
  return (
    <Tooltip>
      <TooltipTrigger>{name}</TooltipTrigger>
      <TooltipContent>{`About ${name}`}</TooltipContent>
    </Tooltip>
  );
}

function hover(name: string) {
  fireEvent.pointerEnter(screen.getByRole("button", { name }), { pointerType: "mouse" });
}

describe("Tooltip", () => {
  afterEach(async () => {
    cleanup();
    await wait(GROUP_COOLDOWN_MS);
  });

  it("waits for the provider's delay, then opens the next tooltip at once", async () => {
    render(
      <TooltipProvider delay={DELAY_MS}>
        <Example name="Bold" />
        <Example name="Italic" />
      </TooltipProvider>,
    );

    hover("Bold");
    expect(screen.queryByText("About Bold")).toBeNull();
    expect((await screen.findByText("About Bold")).hasAttribute("data-instant")).toBe(false);

    hover("Italic");
    expect(screen.getByText("About Italic").hasAttribute("data-instant")).toBe(true);
    await waitFor(() => expect(screen.queryByText("About Bold")).toBeNull());
  });

  it("keeps closed content out of the page", () => {
    render(<Example name="Bold" />);
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
  });

  it("shows no bubble when it has nothing to say", () => {
    render(
      <Tooltip open>
        <TooltipTrigger>Bold</TooltipTrigger>
        <TooltipContent>{undefined}</TooltipContent>
      </Tooltip>,
    );
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
  });

  it("opens in the popped-out window its trigger is in", async () => {
    const popout = document.implementation.createHTMLDocument();
    render(
      <PopoutDocumentContext value={popout}>
        <Tooltip open>
          <TooltipTrigger>Bold</TooltipTrigger>
          <TooltipContent>About Bold</TooltipContent>
        </Tooltip>
      </PopoutDocumentContext>,
    );
    await waitFor(() => expect(popout.body.textContent).toContain("About Bold"));
    expect(document.body.textContent).not.toContain("About Bold");
  });
});
