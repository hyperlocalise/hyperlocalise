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

import { Checkbox } from "./checkbox";

describe("Checkbox", () => {
  it("keeps its own state when it only has a default", async () => {
    const user = userEvent.setup();
    render(<Checkbox aria-label="Include drafts" defaultChecked />);
    const checkbox = screen.getByRole("checkbox", { name: "Include drafts" });
    expect(checkbox).toBeChecked();

    await user.click(checkbox);
    expect(checkbox).not.toBeChecked();
  });

  it("checks a mixed checkbox and leaves the state to its owner", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <Checkbox
        aria-label="All languages"
        checked="indeterminate"
        onCheckedChange={onCheckedChange}
      />,
    );
    const checkbox = screen.getByRole("checkbox", { name: "All languages" });
    expect(checkbox).toBePartiallyChecked();

    checkbox.focus();
    await user.keyboard(" ");
    expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(true, { shiftKey: false });
    expect(checkbox).toBePartiallyChecked();
  });

  it("toggles once from the label around it", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <label>
        <Checkbox checked={false} onCheckedChange={onCheckedChange} />
        Send for review
      </label>,
    );

    await user.click(screen.getByText("Send for review"));
    expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(true, { shiftKey: false });
  });

  it("leaves the press and the state to the row when decorative", () => {
    render(<Checkbox decorative checked data-testid="tick" />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByTestId("tick")).toHaveProperty("parentElement.inert", true);
  });
});
