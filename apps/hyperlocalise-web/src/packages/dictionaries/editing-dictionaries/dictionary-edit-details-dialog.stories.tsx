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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { DictionaryEditDetailsDialog } from "./dictionary-edit-details-dialog";

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Edit details dialog",
  component: DictionaryEditDetailsDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    name: "Product names",
    description: "Words that every app and help page uses.",
    pending: false,
    onSave: fn(),
  },
} satisfies Meta<typeof DictionaryEditDetailsDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    const name = dialog.getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    await expect(dialog.getByText("Enter a name.")).toBeInTheDocument();
    await userEvent.type(name, "Brand words");
    await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      name: "Brand words",
      description: "Words that every app and help page uses.",
    });
  },
};

export const NotSaved: Story = {
  args: { error: "Another dictionary already has this name" },
};
