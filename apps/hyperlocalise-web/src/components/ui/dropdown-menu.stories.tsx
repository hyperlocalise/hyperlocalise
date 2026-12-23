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
import { ArchiveIcon, CheckCircleIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { ComponentProps } from "react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Button } from "./button";
import { Dialog, DialogContent, DialogTitle } from "./dialog";
import {
  ComingSoonBadge,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuContextTrigger,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPanel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Input } from "./input";
import { Box } from "./layout/box";
import { Text } from "./typography";

const onSync = fn();

type DropdownMenuArgs = ComponentProps<typeof DropdownMenu> &
  Pick<ComponentProps<typeof DropdownMenuContent>, "width" | "minWidth" | "maxHeight" | "align">;

const contentProp = { table: { category: "DropdownMenuContent" } };

const meta = {
  title: "UI/Dropdown Menu",
  component: DropdownMenu,
  subcomponents: {
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuCheckboxItem,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
  },
  tags: ["autodocs"],
  args: { presentation: "popover", width: "auto", maxHeight: "none", align: "start" },
  argTypes: {
    presentation: { control: "inline-radio", options: ["popover", "sheet", "auto"] },
    width: { ...contentProp, control: "inline-radio", options: ["auto", "xs", "sm", "md", "lg"] },
    minWidth: { ...contentProp, control: "inline-radio", options: ["2xs", "xs", "sm", "md"] },
    maxHeight: { ...contentProp, control: "inline-radio", options: ["none", "medium", "large"] },
    align: { ...contentProp, control: "inline-radio", options: ["start", "center", "end"] },
    open: { control: false },
    defaultOpen: { control: false },
    modal: { control: false },
    container: { control: false },
    children: { control: false },
  },
} satisfies Meta<DropdownMenuArgs>;

export default meta;
type Story = StoryObj<DropdownMenuArgs>;

async function open(name: string) {
  await userEvent.click(screen.getByRole("button", { name }));
  const menu = await screen.findByRole("menu");
  await waitFor(() => expect(menu).toBeVisible());
}

/** Actions on one thing. Put the one that deletes last, after a separator. */
export const Default: Story = {
  render: ({ width, minWidth, maxHeight, align, ...menu }) => (
    <DropdownMenu {...menu}>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        Project actions
      </DropdownMenuTrigger>
      <DropdownMenuContent width={width} minWidth={minWidth} maxHeight={maxHeight} align={align}>
        <DropdownMenuItem onSelect={onSync}>
          Sync provider
          <DropdownMenuShortcut>⌘S</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem>Open review queue</DropdownMenuItem>
        <DropdownMenuItem disabled>Merge into another project</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">Delete project</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async () => {
    onSync.mockClear();
    await open("Project actions");
    await userEvent.click(screen.getByRole("menuitem", { name: /Sync provider/ }));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await expect(onSync).toHaveBeenCalledOnce();
    await open("Project actions");
  },
};

/** Checkboxes turn things on and off. Radio items choose one. Give each group a label. */
export const Choices: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>View</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Show</DropdownMenuLabel>
          <DropdownMenuCheckboxItem defaultChecked>Screenshots</DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem>Comments</DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup defaultValue="fr">
          <DropdownMenuLabel>Language</DropdownMenuLabel>
          <DropdownMenuRadioItem value="fr">French</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="de">German</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async () => {
    await open("View");
    await expect(screen.getByRole("menuitemcheckbox", { name: "Screenshots" })).toBeChecked();
    await expect(screen.getByRole("menuitemradio", { name: "French" })).toBeChecked();
  },
};

/** For a few variations of one action. Keep it to one level. */
export const Submenu: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>File</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Rename</DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Export</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem>CSV</DropdownMenuItem>
            <DropdownMenuItem>JSON</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem disabled>
          Share
          <ComingSoonBadge />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async () => {
    await open("File");
    await userEvent.click(screen.getByRole("menuitem", { name: "Export" }));
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "CSV" })).toBeVisible());
  },
};

/** `DropdownMenuContextTrigger` opens the menu at the pointer, on a right-click or long press. */
export const OnRightClick: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuContextTrigger>
        <Box padding="3u" border="standard" borderRadius="large">
          Right-click this file
        </Box>
      </DropdownMenuContextTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Open</DropdownMenuItem>
        <DropdownMenuItem>Copy link</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvas }) => {
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByText("Right-click this file"),
    });
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Copy link" })).toBeVisible());
  },
};

/** Escape closes the menu first, and the dialog only after that. */
export const InDialog: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Edit project</DialogTitle>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>More</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Archive</DropdownMenuItem>
            <DropdownMenuPanel>
              <Input aria-label="Branch" />
            </DropdownMenuPanel>
          </DropdownMenuContent>
        </DropdownMenu>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "More" }));
    const field = await within(dialog).findByRole("textbox", { name: "Branch" });
    await userEvent.type(field, "main a");
    await expect(field).toHaveValue("main a");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(dialog).toBeVisible());
  },
};

/** What `presentation="auto"` shows on small touch screens. */
export const Sheet: Story = {
  render: () => (
    <DropdownMenu presentation="sheet">
      <DropdownMenuTrigger render={<Button variant="outline" />}>Filter</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup defaultValue="all">
          <DropdownMenuLabel>Language status</DropdownMenuLabel>
          <DropdownMenuRadioItem value="all" indicator="start">
            All languages
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="review" indicator="start">
            Needs review
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async () => {
    await open("Filter");
  },
};

/** A set width lets descriptions wrap. `align="start"` keeps the icon beside the first line. */
export const WithDescriptions: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Status</DropdownMenuTrigger>
      <DropdownMenuContent width="lg">
        <DropdownMenuItem align="start">
          <CheckCircleIcon aria-hidden />
          <Box tagName="span" display="flex" flexDirection="column" minWidth="0" spacing="0.25u">
            <span>Active</span>
            <Text tagName="span" size="xsmall" tone="subtle">
              Agents and editors use these entries when they translate and review strings.
            </Text>
          </Box>
        </DropdownMenuItem>
        <DropdownMenuItem align="start">
          <ArchiveIcon aria-hidden />
          <Box tagName="span" display="flex" flexDirection="column" minWidth="0" spacing="0.25u">
            <span>Archived</span>
            <Text tagName="span" size="xsmall" tone="subtle">
              Kept for reference. Nothing uses these entries until you turn them on again.
            </Text>
          </Box>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async () => {
    await open("Status");
  },
};

/** A few short choices side by side, such as the color theme in the account menu. */
export const SegmentedChoice: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Account</DropdownMenuTrigger>
      <DropdownMenuContent minWidth="sm">
        <DropdownMenuRadioGroup layout="segmented" aria-label="Color theme" defaultValue="light">
          <DropdownMenuRadioItem value="light" aria-label="Light">
            <SunIcon aria-hidden />
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark" aria-label="Dark">
            <MoonIcon aria-hidden />
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuItem>Language</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await open("Account");
    const dark = await page.findByRole("menuitemradio", { name: "Dark" });
    await userEvent.click(dark);
    await waitFor(() => expect(dark).toHaveAttribute("aria-checked", "true"));
  },
};

/** A menu taller than the screen scrolls, and the highlighted item stays clear of the blur. */
export const LongList: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Languages</DropdownMenuTrigger>
      <DropdownMenuContent maxHeight="medium">
        {Array.from({ length: 40 }, (_, index) => (
          <DropdownMenuItem key={index}>Language {index + 1}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "Languages" }));
    const menu = await page.findByRole("menu");
    await waitFor(() => expect(menu).toHaveFocus());
    await userEvent.keyboard("{ArrowDown>12/}");
    const highlighted = menu.querySelector("[data-highlighted]");
    await expect(highlighted).not.toBeNull();
    await waitFor(() =>
      expect(highlighted!.getBoundingClientRect().bottom).toBeLessThan(
        menu.getBoundingClientRect().bottom - 30,
      ),
    );
  },
};
