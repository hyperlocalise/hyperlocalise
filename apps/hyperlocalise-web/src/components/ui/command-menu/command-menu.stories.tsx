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
import {
  FileTextIcon,
  FolderSimpleIcon,
  GearIcon,
  MoonIcon,
  PaletteIcon,
  PlusIcon,
  SunIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { GlossariesIcon, InboxIcon } from "@/components/ui/app-icons";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useMemo, useRef, useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Row } from "@/components/ui/layout/row";

import { CommandMenu, CommandMenuTrigger } from "./command-menu";
import { CommandMenuProvider, useCommandMenuSection } from "./command-menu-context";
import { COMMAND_MENU_PRIORITY, type CommandMenuSection } from "./command-menu-store";

const onNavigate = fn();
const onUpload = fn();

const FILES = ["checkout.json", "home.json", "emails/welcome.html", "legal/terms.md"];

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function StoryCommands() {
  const [theme, setTheme] = useState("light");
  const [renaming, setRenaming] = useState(false);

  const failedOnce = useRef(false);
  useCommandMenuSection(
    useMemo<CommandMenuSection>(
      () => ({
        id: "project",
        label: "This project",
        priority: COMMAND_MENU_PRIORITY.page,
        commands: [
          {
            id: "upload",
            label: "Upload files",
            icon: UploadSimpleIcon,
            shortcut: "mod+u",
            run: onUpload,
          },
          { id: "rename", label: "Rename project…", icon: PlusIcon, run: () => setRenaming(true) },
          {
            id: "sync",
            label: "Sync now",
            icon: FileTextIcon,
            keepOpen: true,
            run: async () => {
              await wait(400);
              throw new Error("offline");
            },
          },
          { id: "delete", label: "Delete project", icon: TrashIcon, disabled: true, run: () => {} },
        ],
      }),
      [],
    ),
  );
  useCommandMenuSection(
    useMemo<CommandMenuSection>(
      () => ({
        id: "go-to",
        label: "Go to",
        commands: [
          { id: "inbox", label: "Inbox", icon: InboxIcon, href: "/inbox" },
          {
            id: "glossaries",
            label: "Glossaries",
            icon: GlossariesIcon,
            keywords: ["terms"],
            href: "/glossaries",
          },
          { id: "settings", label: "Settings", icon: GearIcon, href: "/settings" },
          {
            id: "website",
            label: "Marketing website",
            detail: "12 languages",
            icon: FolderSimpleIcon,
            searchOnly: true,
            href: "/projects/website",
          },
        ],
      }),
      [],
    ),
  );
  useCommandMenuSection(
    useMemo<CommandMenuSection>(
      () => ({
        id: "files",
        label: "Files",
        search: async (query) => {
          await wait(300);
          if (query === "offline" && !failedOnce.current) {
            failedOnce.current = true;
            throw new Error("offline");
          }
          return FILES.filter((file) => file.includes(query.toLowerCase())).map((file) => ({
            id: `file:${file}`,
            label: file,
            icon: FileTextIcon,
            href: `/files/${file}`,
          }));
        },
      }),
      [],
    ),
  );
  useCommandMenuSection(
    useMemo<CommandMenuSection>(
      () => ({
        id: "preferences",
        label: "Preferences",
        priority: COMMAND_MENU_PRIORITY.low,
        commands: [
          {
            id: "theme",
            label: "Change theme…",
            icon: PaletteIcon,
            opens: { id: "theme", title: "Theme", placeholder: "Choose a theme…" },
          },
        ],
      }),
      [],
    ),
  );
  useCommandMenuSection(
    useMemo<CommandMenuSection>(
      () => ({
        id: "themes",
        label: "Theme",
        page: "theme",
        commands: [
          {
            id: "theme.light",
            label: "Light",
            icon: SunIcon,
            checked: theme === "light",
            run: () => setTheme("light"),
          },
          {
            id: "theme.dark",
            label: "Dark",
            icon: MoonIcon,
            checked: theme === "dark",
            run: () => setTheme("dark"),
          },
        ],
      }),
      [theme],
    ),
  );

  return (
    <Dialog open={renaming} onOpenChange={setRenaming}>
      <DialogContent>
        <DialogTitle>Rename project</DialogTitle>
        <Button onClick={() => setRenaming(false)}>Save</Button>
      </DialogContent>
    </Dialog>
  );
}

const meta = {
  title: "UI/Command Menu",
  component: CommandMenu,
  subcomponents: { CommandMenuTrigger },
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: { onNavigate },
  argTypes: { shortcut: { control: "text" } },
  beforeEach: () => {
    localStorage.clear();
    onNavigate.mockClear();
    onUpload.mockClear();
  },
  render: (args) => (
    <CommandMenuProvider storageKey="story">
      <Row spacing="1u" alignX="end">
        <CommandMenuTrigger shortcut={args.shortcut} />
      </Row>
      <StoryCommands />
      <CommandMenu {...args} />
    </CommandMenuProvider>
  ),
} satisfies Meta<typeof CommandMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

const openWithKeyboard = async () => {
  await userEvent.keyboard("{Control>}k{/Control}");
  return screen.findByRole("combobox");
};

const highlighted = () => screen.getByRole("option", { selected: true });

/** Press the button, or the shortcut. Nothing is typed yet, so the commands of this page come first. */
export const Default: Story = {
  play: async () => {
    const input = await openWithKeyboard();
    await expect(input).toHaveFocus();
    await expect(highlighted()).toHaveTextContent("Upload files");
    await waitFor(() => expect(screen.getByText("Run")).toBeVisible());
    await expect(screen.queryByText("Marketing website")).not.toBeInTheDocument();
  },
};

export const RunsAndRemembers: Story = {
  tags: ["!autodocs"],
  play: async () => {
    await openWithKeyboard();
    await userEvent.keyboard("terms");
    await waitFor(() => expect(highlighted()).toHaveTextContent("Glossaries"));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith("/glossaries"));
    await expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    await openWithKeyboard();
    await expect(screen.getByRole("group", { name: "Recent" })).toHaveTextContent("Glossaries");
    await expect(screen.getAllByText("Glossaries")).toHaveLength(1);
  },
};

export const NestedPage: Story = {
  tags: ["!autodocs"],
  play: async () => {
    const input = await openWithKeyboard();
    await userEvent.keyboard("change th{Enter}");
    await waitFor(() => expect(input).toHaveAccessibleName("Choose a theme…"));
    await expect(input).toHaveValue("");
    await expect(screen.getAllByRole("option")).toHaveLength(2);

    await userEvent.keyboard("{Backspace}");
    await expect(input).toHaveValue("change th");
    await userEvent.keyboard("{Escape}");
    await expect(input).toHaveValue("");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("combobox")).not.toBeInTheDocument());

    await openWithKeyboard();
    await userEvent.keyboard("dark theme{Enter}");
    await waitFor(() => expect(screen.queryByRole("combobox")).not.toBeInTheDocument());
    await openWithKeyboard();
    await userEvent.keyboard("change th{Enter}");
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Dark/ })).toHaveTextContent("Current"),
    );
  },
};

export const ServerSearch: Story = {
  tags: ["!autodocs"],
  play: async () => {
    await openWithKeyboard();
    await userEvent.keyboard("welcome");
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "emails/welcome.html" })).toBeVisible(),
    );
  },
};

export const NoResults: Story = {
  tags: ["!autodocs"],
  play: async () => {
    await openWithKeyboard();
    await userEvent.keyboard("zzzz");
    await waitFor(() => expect(screen.getByText("No results for “zzzz”")).toBeVisible());
  },
};

export const FailedSearch: Story = {
  tags: ["!autodocs"],
  play: async () => {
    const input = await openWithKeyboard();
    await userEvent.keyboard("offline");
    const retry = await screen.findByRole("button", { name: "Try again" });
    await waitFor(() => expect(screen.getByText("Couldn't load some results.")).toBeVisible());
    await userEvent.click(retry);
    await waitFor(() => expect(retry).not.toBeInTheDocument());
    await expect(input).toHaveFocus();
  },
};

export const FailedCommand: Story = {
  tags: ["!autodocs"],
  play: async () => {
    await openWithKeyboard();
    await userEvent.keyboard("sync{Enter}");
    await waitFor(() => expect(screen.getByText("Didn’t work. Try again.")).toBeVisible());
  },
};

/** The command's dialog takes focus, and the shortcut leaves the menu closed behind it. */
export const OpensADialog: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await openWithKeyboard();
    await userEvent.keyboard("rename{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Rename project" });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    // The page behind the dialog is covered a moment after focus moves.
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "Search", hidden: true }).closest("[inert]"),
      ).not.toBeNull(),
    );
    await userEvent.keyboard("{Control>}k{/Control}");
    await expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  },
};

export const OpensFromButton: Story = {
  tags: ["!autodocs"],
  args: { shortcut: null },
  play: async ({ canvas }) => {
    await userEvent.keyboard("{Control>}k{/Control}");
    await expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    const trigger = canvas.getByRole("button", { name: "Search" });
    await userEvent.click(trigger);
    await expect(await screen.findByRole("combobox")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
