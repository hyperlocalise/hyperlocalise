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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Input } from "./input";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "./popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

const meta = {
  title: "UI/Popover",
  component: Popover,
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger render={<Button variant="outline" />}>Show sync details</PopoverTrigger>
      <PopoverContent>
        <PopoverHeader>
          <PopoverTitle>Provider sync</PopoverTitle>
          <PopoverDescription>
            Last completed 2 minutes ago with 186 updated strings.
          </PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  ),
  play: async () => {
    const text = await screen.findByText("Provider sync");
    await waitFor(() => expect(text).toBeVisible());
  },
};

export const WidthAndSpacing: Story = {
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger render={<Button variant="outline" />}>Choose a branch</PopoverTrigger>
      <PopoverContent width="lg" padding="1u" spacing="0.5u" aria-label="Branches">
        <Button variant="ghost" align="start">
          main
        </Button>
        <Button variant="ghost" align="start">
          release/2026-12
        </Button>
      </PopoverContent>
    </Popover>
  ),
  play: async () => {
    const popup = await screen.findByRole("dialog", { name: "Branches" });
    await expect(popup).toHaveStyle({ width: "320px", padding: "8px", rowGap: "4px" });
  },
};

/** Content taller than the room on the screen scrolls inside the popover. */
export const LongContent: Story = {
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger render={<Button variant="outline" />}>Show variants</PopoverTrigger>
      <PopoverContent width="sm" overflow="auto">
        <PopoverTitle>Variants</PopoverTitle>
        {Array.from({ length: 60 }, (_, index) => (
          <p key={index}>Variant {index + 1}</p>
        ))}
      </PopoverContent>
    </Popover>
  ),
  play: async () => {
    const popup = await screen.findByRole("dialog", { name: "Variants" });
    await waitFor(() => expect(popup.scrollHeight).toBeGreaterThan(popup.clientHeight));
    await expect(popup.clientHeight).toBeLessThan(window.innerHeight);
  },
};

const submitDialogForm = fn();

function FilterFields() {
  return (
    <>
      <PopoverTitle>Filters</PopoverTitle>
      <Input aria-label="Search files" placeholder="Search files" />
      <Select defaultValue="any">
        <SelectTrigger aria-label="Status" width="full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Any status</SelectItem>
          <SelectItem value="open">Open</SelectItem>
        </SelectContent>
      </Select>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>More</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Save view</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Tooltip>
        <TooltipTrigger render={<Button variant="ghost" />}>Reset</TooltipTrigger>
        <TooltipContent>Clears every filter</TooltipContent>
      </Tooltip>
    </>
  );
}

/** What the person sees and can press at the middle of `element`. */
function isOnTop(element: Element) {
  const box = element.getBoundingClientRect();
  const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  return element.contains(top);
}

async function checkNestedPopups() {
  const trigger = await screen.findByRole("button", { name: "Filters" });
  await userEvent.click(trigger);
  const popover = await screen.findByRole("dialog", { name: "Filters" });
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Search files" })).toHaveFocus());
  await waitFor(() => expect(isOnTop(popover)).toBe(true));

  const status = screen.getByRole("combobox", { name: "Status" });
  await userEvent.click(status);
  const option = await screen.findByRole("option", { name: "Open" });
  await waitFor(() => expect(isOnTop(option)).toBe(true));
  await userEvent.click(option);
  await waitFor(() => expect(status).toHaveTextContent("Open"));

  await userEvent.click(screen.getByRole("button", { name: "More" }));
  const item = await screen.findByRole("menuitem", { name: "Save view" });
  await waitFor(() => expect(isOnTop(item)).toBe(true));
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menuitem")).not.toBeInTheDocument());
  await waitFor(() => expect(popover).toBeVisible());

  await userEvent.hover(screen.getByRole("button", { name: "Reset" }));
  const tooltip = await screen.findByText("Clears every filter");
  await waitFor(() => expect(tooltip).toBeVisible());
  await waitFor(() => expect(popover).toBeVisible());

  await userEvent.click(screen.getByRole("textbox", { name: "Search files" }));
  await userEvent.keyboard("{Enter}{Escape}");
  await waitFor(() => expect(popover).not.toBeInTheDocument());
  await waitFor(() => expect(trigger).toHaveFocus());
}

export const WithOtherPopupsInside: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>Filters</PopoverTrigger>
      <PopoverContent>
        <FilterFields />
      </PopoverContent>
    </Popover>
  ),
  play: checkNestedPopups,
};

/** Its fields stay out of the dialog's form, and Escape closes only the popover. */
export const InDialogForm: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>New report</DialogTrigger>
      <DialogContent>
        <DialogTitle>New report</DialogTitle>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitDialogForm();
          }}
        >
          <Popover>
            <PopoverTrigger render={<Button type="button" variant="outline" />}>
              Filters
            </PopoverTrigger>
            <PopoverContent>
              <FilterFields />
            </PopoverContent>
          </Popover>
        </form>
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    submitDialogForm.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "New report" }));
    await checkNestedPopups();
    await expect(submitDialogForm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("dialog", { name: "New report" })).toBeVisible());
  },
};

/** What `presentation="auto"` shows on small touch screens. */
export const AsSheet: Story = {
  render: () => (
    <Popover presentation="sheet">
      <PopoverTrigger render={<Button variant="outline" />}>Filters</PopoverTrigger>
      <PopoverContent>
        <FilterFields />
      </PopoverContent>
    </Popover>
  ),
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = await screen.findByRole("dialog", { name: "Filters" });
    await waitFor(() => expect(sheet.getBoundingClientRect().bottom).toBe(window.innerHeight));
    await expect(sheet.getBoundingClientRect().width).toBe(window.innerWidth);
  },
};
