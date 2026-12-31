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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

describe("Button", () => {
  it("keeps the link role when it renders a link", () => {
    render(<Button render={<a href="/projects" />}>Open projects</Button>);

    expect(screen.getByRole("link", { name: "Open projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("does not follow a disabled link", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick} render={<a href="#projects" />}>
        Open projects
      </Button>,
    );

    const link = screen.getByRole("link", { name: "Open projects" });
    await user.click(link);

    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("can be pressed again while its handler is still running", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn(() => new Promise<void>(() => {}));
    render(<Button onClick={onClick}>Star</Button>);

    const button = screen.getByRole("button", { name: "Star" });
    await user.click(button);
    await user.click(button);

    expect(onClick).toHaveBeenCalledTimes(2);
    expect(button).not.toHaveAttribute("aria-busy");
  });

  it("reports an error its handler throws", async () => {
    const user = userEvent.setup();
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    const error = new Error("Not saved");
    render(
      <Button
        onClick={() => {
          throw error;
        }}
      >
        Save
      </Button>,
    );

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(report).toHaveBeenCalledWith(error);
    vi.unstubAllGlobals();
  });

  it("does not open a menu while disabled", async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button disabled />}>More actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    await user.click(screen.getByRole("button", { name: "More actions" }));

    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("takes the slot name of the trigger that renders it", () => {
    render(<Button data-slot="sidebar-trigger">Toggle</Button>);

    expect(screen.getByRole("button", { name: "Toggle" })).toHaveAttribute(
      "data-slot",
      "sidebar-trigger",
    );
  });

  it("keeps its name and focus while pending, and ignores presses", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const form = (pending: boolean) => (
      <IntlProvider locale="en">
        <form onSubmit={onSubmit}>
          <input aria-label="Name" />
          <Button type="submit" onClick={onClick} disabled={pending} pending={pending}>
            Save
          </Button>
        </form>
      </IntlProvider>
    );
    const { rerender } = render(form(false));
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).not.toHaveAttribute("aria-busy");
    button.focus();

    rerender(form(true));
    expect(screen.getByRole("button", { name: "Save" })).toBe(button);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");

    await user.keyboard("{Enter}");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "a{Enter}");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("is named by its pending label while pending", () => {
    render(
      <IntlProvider locale="en">
        <Button pending pendingLabel="Importing">
          Import
        </Button>
      </IntlProvider>,
    );
    expect(screen.getByRole("button", { name: "Importing" })).toBeInTheDocument();
  });

  it("says what just worked without changing its name", () => {
    render(
      <Button disabled done="Saved">
        Save changes
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save changes" });
    expect(button).toHaveTextContent("Saved");
    expect(button).toHaveClass("disabled:opacity-100");
  });

  it("puts the spinner in the place of a leading icon and keeps the label in view", () => {
    render(
      <IntlProvider locale="en">
        <Button pending>
          <svg data-icon="inline-start" data-testid="icon" />
          Create project
        </Button>
      </IntlProvider>,
    );
    const button = screen.getByRole("button", { name: "Create project" });
    expect(screen.queryByTestId("icon")).not.toBeInTheDocument();
    expect(button.querySelectorAll("svg")).toHaveLength(1);
    expect(screen.getByText("Create project")).toBe(button);
  });

  it("draws the spinner at the size of the icon it replaces", () => {
    render(
      <IntlProvider locale="en">
        <Button pending size="xs">
          <svg data-icon="inline-start" />
          Small
        </Button>
        <Button pending>
          <svg data-icon="inline-start" className="size-3.5" />
          Own size
        </Button>
      </IntlProvider>,
    );
    expect(screen.getByRole("button", { name: "Small" }).querySelector("svg")).toHaveClass(
      "size-3.5",
    );
    const own = screen.getByRole("button", { name: "Own size" }).querySelector("svg");
    expect(own).toHaveClass("size-3.5");
    expect(own).not.toHaveClass("size-4");
  });

  describe("with a disabledReason", () => {
    const REASON = "Disconnect Crowdin first";
    const isOpen = () => screen.getByRole("tooltip", { hidden: true }).hasAttribute("data-open");

    it("is disabled, reachable and described, and ignores presses", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <Button type="submit" onClick={onClick} disabledReason={REASON}>
            Connect
          </Button>
        </form>,
      );

      const button = screen.getByRole("button", { name: "Connect" });
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).toHaveAttribute("type", "submit");
      expect(button).toHaveAccessibleDescription(REASON);
      expect(isOpen()).toBe(false);

      await user.tab();
      expect(button).toHaveFocus();
      await waitFor(() => expect(isOpen()).toBe(true));
      await user.keyboard("{Enter}");
      await user.click(button);
      expect(onClick).not.toHaveBeenCalled();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("keeps the button's own look", () => {
      render(<Button disabledReason={REASON}>Connect</Button>);
      expect(screen.getByRole("button", { name: "Connect" })).toHaveClass(
        "bg-primary-solid",
        "h-9",
      );
    });

    it("shows the reason on hover, without hover looks", async () => {
      render(<Button disabledReason={REASON}>Connect</Button>);
      const button = screen.getByRole("button", { name: "Connect" });
      expect(button.className).not.toMatch(/hover:|active:/);
      expect(button).not.toHaveClass("data-disabled:pointer-events-none");

      fireEvent.pointerEnter(button, { pointerType: "mouse" });
      await waitFor(() => expect(isOpen()).toBe(true));
    });

    it("shows the reason on a press, for touch screens", async () => {
      render(<Button disabledReason={REASON}>Connect</Button>);
      fireEvent.click(screen.getByRole("button", { name: "Connect" }));
      await waitFor(() => expect(isOpen()).toBe(true));
    });

    it("keeps focus and works once the reason is gone", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const { rerender } = render(
        <Button onClick={onClick} disabledReason={REASON}>
          Connect
        </Button>,
      );
      const button = screen.getByRole("button", { name: "Connect" });
      act(() => button.focus());

      rerender(
        <Button onClick={onClick} disabledReason={undefined}>
          Connect
        </Button>,
      );
      expect(screen.getByRole("button", { name: "Connect" })).toBe(button);
      expect(button).toHaveFocus();
      expect(button).not.toHaveAttribute("aria-disabled");
      expect(screen.queryByRole("tooltip", { hidden: true })).not.toBeInTheDocument();
      await user.click(button);
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("does not follow a disabled link", () => {
      render(
        <Button disabledReason={REASON} render={<a href="#projects" />}>
          Open projects
        </Button>,
      );
      const link = screen.getByRole("link", { name: "Open projects" });
      expect(fireEvent.click(link)).toBe(false);
    });
  });

  it("shows the tooltip around it while disabled, with focusableWhenDisabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Tooltip>
        <TooltipTrigger
          render={
            <Button disabled focusableWhenDisabled aria-label="Undo" onClick={onClick}>
              <svg />
            </Button>
          }
        />
        <TooltipContent>Nothing to undo</TooltipContent>
      </Tooltip>,
    );

    await user.tab();
    expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus();
    expect(await screen.findByText("Nothing to undo")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(onClick).not.toHaveBeenCalled();
  });
});
