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
import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { Input } from "./input";
import { PasswordInput } from "./password-input";

describe("Input", () => {
  it("preserves native numeric sizes, refs and style overrides", () => {
    const ref = createRef<HTMLInputElement>();
    render(<Input ref={ref} size={25} className="h-12 bg-transparent" />);
    expect(ref.current).toBe(screen.getByRole("textbox"));
    expect(ref.current).toHaveAttribute("size", "25");
    expect(ref.current).toHaveClass("h-12", "bg-transparent");
    expect(ref.current).not.toHaveClass("bg-muted");
  });

  it("keeps inline inputs compact unless a size is given", () => {
    const { rerender } = render(<Input variant="inline" />);
    expect(screen.getByRole("textbox")).toHaveClass("h-8", "bg-transparent", "px-1.5");
    rerender(<Input variant="inline" size="lg" />);
    expect(screen.getByRole("textbox")).toHaveClass("h-10", "px-1.5");
  });

  it("reveals and masks a password without submitting or replacing the input", () => {
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <PasswordInput
          aria-label="Secret"
          showLabel="Show key"
          hideLabel="Hide key"
          defaultValue="example"
        />
      </form>,
    );
    const input = screen.getByLabelText("Secret");
    expect(input).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show key" }));
    expect(input).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide key" }));
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveValue("example");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("disables the visibility action with its field", () => {
    render(<PasswordInput disabled showLabel="Show key" hideLabel="Hide key" />);
    expect(screen.getByRole("button", { name: "Show key" })).toBeDisabled();
  });
});
