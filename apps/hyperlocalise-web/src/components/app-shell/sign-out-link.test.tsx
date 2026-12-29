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
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { SIGN_OUT_HREF } from "@/lib/navigation/sign-out";

import { SignOutLink } from "./sign-out-link";

describe("SignOutLink", () => {
  it("signs out in this tab, also with a click that would open a new one", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    render(
      <IntlProvider locale="en">
        <SignOutLink>Sign out</SignOutLink>
      </IntlProvider>,
    );
    const link = screen.getByRole("link", { name: "Sign out" });
    const clicks = [
      createEvent.click(link, { ctrlKey: true }),
      createEvent(
        "auxclick",
        link,
        { button: 1, bubbles: true, cancelable: true },
        { EventType: "MouseEvent" },
      ),
    ];
    for (const click of clicks) {
      assign.mockClear();
      fireEvent(link, click);
      expect(click.defaultPrevented).toBe(true);
      await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(SIGN_OUT_HREF));
    }
    assign.mockRestore();
  });
});
