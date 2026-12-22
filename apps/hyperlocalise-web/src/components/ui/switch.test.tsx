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
import { describe, expect, it, vi } from "vite-plus/test";

import { Label } from "./label";
import { Switch } from "./switch";

describe("Switch", () => {
  it("toggles from its label and with Space", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <>
        <Label htmlFor="lock">Lock layout</Label>
        <Switch id="lock" onCheckedChange={(checked) => onCheckedChange(checked)} />
      </>,
    );

    const control = screen.getByRole("switch", { name: "Lock layout" });
    await user.click(screen.getByText("Lock layout"));
    expect(control).toBeChecked();

    control.focus();
    await user.keyboard(" ");
    expect(control).not.toBeChecked();
    expect(onCheckedChange.mock.calls).toEqual([[true], [false]]);
  });

  it("does not change while disabled", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="Lock layout" disabled onCheckedChange={onCheckedChange} />);

    const control = screen.getByRole("switch", { name: "Lock layout" });
    await user.click(control);

    expect(control).toBeDisabled();
    expect(control).not.toBeChecked();
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("submits its value with a form while on", async () => {
    const user = userEvent.setup();
    render(
      <form aria-label="Settings">
        <Switch aria-label="Email me" name="email" />
      </form>,
    );

    const form = screen.getByRole<HTMLFormElement>("form", { name: "Settings" });
    expect(new FormData(form).get("email")).toBeNull();

    await user.click(screen.getByRole("switch", { name: "Email me" }));
    expect(new FormData(form).get("email")).toBe("on");
  });
});
