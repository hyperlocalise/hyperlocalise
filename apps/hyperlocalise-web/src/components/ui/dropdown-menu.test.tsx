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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { Dialog, DialogContent, DialogTitle } from "./dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPanel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Actions" }));
  return screen.findByRole("menu");
};

describe("DropdownMenu", () => {
  it("runs onClick from the pointer and from Enter, then closes", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={onClick}>Rename</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    screen.getByRole("button", { name: "Actions" }).focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("does not run a disabled item from the keyboard", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem disabled onClick={onClick}>
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    await openMenu(user);
    screen.getByRole("menuitem", { name: "Delete" }).focus();
    await user.keyboard("{Enter}");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("does not follow a disabled link item", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn((event: Event) => event.defaultPrevented);
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem disabled render={<a href="#settings" />}>
            Settings
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    window.addEventListener("click", onNavigate);

    await openMenu(user);
    onNavigate.mockClear();
    screen.getByRole("menuitem", { name: "Settings" }).focus();
    await user.keyboard("{Enter}");
    window.removeEventListener("click", onNavigate);
    expect(onNavigate).not.toHaveReturnedWith(false);
  });

  it("toggles checkbox items that have no value and keeps the menu open", async () => {
    const user = userEvent.setup();
    const onFirst = vi.fn();
    const onSecond = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuCheckboxItem checked onCheckedChange={(checked) => onFirst(checked)}>
            Status
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={false}
            onCheckedChange={(checked) => onSecond(checked)}
          >
            Labels
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    await openMenu(user);
    expect(screen.getByRole("menuitemcheckbox", { name: "Status" })).toBeChecked();
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Labels" }));
    expect(onSecond).toHaveBeenCalledWith(true);
    expect(onFirst).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("closes after a radio choice when closeOnSelect is set", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuRadioGroup value="fr" onValueChange={(value) => onValueChange(value)}>
            <DropdownMenuRadioItem value="fr">French</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="de" closeOnSelect>
              German
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    await openMenu(user);
    await user.click(screen.getByRole("menuitemradio", { name: "German" }));
    expect(onValueChange).toHaveBeenCalledWith("de");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("lets a field in a panel keep the keys that would move through the items", async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Zoom</DropdownMenuItem>
          <DropdownMenuPanel>
            <input aria-label="Branch" />
          </DropdownMenuPanel>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    await openMenu(user);
    const field = screen.getByRole("textbox", { name: "Branch" });
    await user.click(field);
    await user.keyboard("a zoo");
    expect(field).toHaveValue("a zoo");
    expect(field).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes only the menu on Escape inside a dialog", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}}>
        <Dialog defaultOpen onOpenChange={(open) => onOpenChange(open)}>
          <DialogContent>
            <DialogTitle>Edit</DialogTitle>
            <DropdownMenu>
              <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Rename</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </DialogContent>
        </Dialog>
      </IntlProvider>,
    );

    await openMenu(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes only the menu on Escape inside a popover", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Popover defaultOpen onOpenChange={(open) => onOpenChange(open)}>
        <PopoverTrigger>Details</PopoverTrigger>
        <PopoverContent>
          <DropdownMenu>
            <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>Rename</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </PopoverContent>
      </Popover>,
    );

    await openMenu(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("renders outside a parent that would hide it", async () => {
    const user = userEvent.setup();
    render(
      <div data-testid="toolbar" className="opacity-0">
        <DropdownMenu>
          <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Rename</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>,
    );

    const menu = await openMenu(user);
    expect(screen.getByTestId("toolbar")).not.toContainElement(menu);
  });
});
