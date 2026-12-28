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
import { useState } from "react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "./command";
import { Button } from "./button";
import { Box } from "./layout/box";
import { Dialog, DialogContent, DialogTitle } from "./dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

const meta = {
  title: "UI/Command",
  component: Command,
  subcomponents: { CommandInput, CommandItems, CommandItem, CommandGroup },
  tags: ["autodocs"],
  argTypes: { filter: { control: false }, children: { control: false } },
} satisfies Meta<typeof Command>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Rows in groups. Typing hides the rows that don't match, and arrow keys move between the rest. */
export const Default: Story = {
  render: (args) => (
    <Box maxWidth="step" border="standard" borderRadius="medium" shadow="resting">
      <Command {...args}>
        <CommandInput placeholder="Search commands..." />
        <CommandList>
          <CommandGroup heading="Project">
            <CommandItem value="sync">Sync provider</CommandItem>
            <CommandItem value="review">
              Open review queue
              <CommandShortcut>R</CommandShortcut>
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Automation">
            <CommandItem value="pull-request">Create pull request</CommandItem>
          </CommandGroup>
        </CommandList>
        <CommandEmpty>No commands found.</CommandEmpty>
      </Command>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("option", { name: "Sync provider" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.type(canvas.getByRole("combobox"), "pull");
    await expect(canvas.getAllByRole("option")).toHaveLength(1);
    await waitFor(() => expect(canvas.getByRole("group", { name: "Automation" })).toBeVisible());
  },
};

const LANGUAGES = [
  { code: "hy", name: "Armenian" },
  { code: "bn", name: "Bengali" },
  { code: "en", name: "English" },
  { code: "fr", name: "French" },
  { code: "de", name: "German", disabled: true },
  { code: "ja", name: "Japanese" },
];

function LanguagePicker() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("fr");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" />}>
        {LANGUAGES.find(({ code }) => code === selected)?.name}
      </PopoverTrigger>
      <PopoverContent align="start" padding="0">
        <Command>
          <CommandInput placeholder="Search languages" />
          <CommandList>
            <CommandGroup>
              <CommandItems
                items={LANGUAGES}
                search={({ code, name }) => ({ label: name, keywords: [code] })}
              >
                {({ code, name, disabled }) => (
                  <CommandItem
                    key={code}
                    value={code}
                    checked={code === selected}
                    disabled={disabled}
                    onSelect={() => {
                      setSelected(code);
                      setOpen(false);
                    }}
                  >
                    {name}
                  </CommandItem>
                )}
              </CommandItems>
            </CommandGroup>
          </CommandList>
          <CommandEmpty>No languages found.</CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** The best matches come first while someone types, and Enter chooses the top one. */
export const PickerInPopover: Story = {
  render: () => <LanguagePicker />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "French" }));
    const field = await screen.findByRole("combobox", { name: "Search languages" });
    await waitFor(() => expect(field).toHaveFocus());
    await expect(screen.getByRole("option", { name: "French" })).toBeChecked();

    await userEvent.keyboard("en");
    await expect(screen.getAllByRole("option")[0]).toHaveAccessibleName("English");
    await expect(screen.getByRole("option", { name: "English" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{Enter}");
    const trigger = await canvas.findByRole("button", { name: "English" });
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());

    await userEvent.click(trigger);
    await expect(await screen.findByRole("option", { name: "English" })).toBeChecked();
  },
};

/** Rows that people tick one after the other. The list stays open. */
export const TickSeveral: Story = {
  render: function TickSeveralStory() {
    const [ticked, setTicked] = useState<readonly string[]>(["Japanese"]);
    return (
      <Command>
        <CommandInput placeholder="Search languages" />
        <CommandList>
          <CommandGroup heading="Suggested">
            {["French", "Japanese"].map((name) => (
              <CommandItem
                key={name}
                value={name}
                checked={ticked.includes(name)}
                checkPosition="start"
                onSelect={() =>
                  setTicked((now) =>
                    now.includes(name) ? now.filter((item) => item !== name) : [...now, name],
                  )
                }
              >
                {name}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("option", { name: "Japanese" })).toBeChecked();
    await userEvent.click(canvas.getByRole("option", { name: "French" }));
    await expect(canvas.getByRole("option", { name: "French" })).toBeChecked();
  },
};

/** Escape clears the search, then closes the picker, then the dialog around it. */
export const PickerInDialog: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Translate file</DialogTitle>
        <LanguagePicker />
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog", { name: "Translate file" });
    const trigger = within(dialog).getByRole("button", { name: "French" });
    await userEvent.click(trigger);
    const field = await screen.findByRole("combobox", { name: "Search languages" });
    await waitFor(() => expect(field).toHaveFocus());

    await userEvent.keyboard("en");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(field).toHaveValue(""));
    await waitFor(() => expect(screen.getByRole("listbox")).toBeVisible());

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    await waitFor(() => expect(dialog).toBeVisible());

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  },
};

/** `CommandEmpty` says that nothing matches, and screen readers read it out. */
export const NoMatches: Story = {
  render: () => (
    <Box maxWidth="step" border="standard" borderRadius="medium" shadow="resting">
      <Command defaultQuery="zzz">
        <CommandInput placeholder="Search languages" />
        <CommandList>
          <CommandItem value="en">English</CommandItem>
        </CommandList>
        <CommandEmpty>No languages found.</CommandEmpty>
      </Command>
    </Box>
  ),
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(within(canvas.getByRole("status")).getByText("No languages found.")).toBeVisible(),
    );
    await expect(canvas.queryByRole("option")).not.toBeInTheDocument();
  },
};
