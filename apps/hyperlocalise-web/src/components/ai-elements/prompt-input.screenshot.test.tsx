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
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PromptInput, PromptInputActionAddScreenshot } from "./prompt-input";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

async function takeScreenshotRejectingWith(error: Error) {
  const getDisplayMedia = vi.fn().mockRejectedValue(error);
  vi.stubGlobal("navigator", Object.assign(navigator, { mediaDevices: { getDisplayMedia } }));
  const user = userEvent.setup();
  render(
    <IntlProvider locale="en" messages={{}} onError={() => {}}>
      <PromptInput onSubmit={() => {}}>
        <DropdownMenu>
          <DropdownMenuTrigger>Add</DropdownMenuTrigger>
          <DropdownMenuContent>
            <PromptInputActionAddScreenshot />
          </DropdownMenuContent>
        </DropdownMenu>
      </PromptInput>
    </IntlProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Add" }));
  await user.click(await screen.findByRole("menuitem", { name: "Take screenshot" }));
  await waitFor(() => expect(getDisplayMedia).toHaveBeenCalledOnce());
}

describe("PromptInputActionAddScreenshot", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    toastError.mockClear();
  });

  it("tells the user when the capture fails", async () => {
    await takeScreenshotRejectingWith(new Error("Failed to load screen stream"));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Couldn't take a screenshot. Try again."),
    );
  });

  it("stays quiet when the user cancels the capture", async () => {
    await takeScreenshotRejectingWith(new DOMException("Denied", "NotAllowedError"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(toastError).not.toHaveBeenCalled();
  });
});
