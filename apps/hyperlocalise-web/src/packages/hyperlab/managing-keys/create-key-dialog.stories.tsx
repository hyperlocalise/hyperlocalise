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
import { expect, fn, screen, within } from "storybook/test";

import { CreateHyperlabKeyDialog } from "./create-key-dialog";

const meta = {
  title: "Packages/Hyperlab/Managing keys/CreateHyperlabKeyDialog",
  component: CreateHyperlabKeyDialog,
  tags: ["autodocs"],
  args: {
    onCreate: fn(async (name: string) => ({
      name,
      keyPrefix: "hlk_shop",
      secret: "hlk_shop_sample",
    })),
    onReload: fn(async () => {}),
    onClose: fn(),
  },
} satisfies Meta<typeof CreateHyperlabKeyDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    await expect(await screen.findByRole("dialog")).toBeInTheDocument();
  },
};

/** The full key shows once, right after it was created. */
export const Created: Story = {
  play: async ({ userEvent, args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox"), "Shop");
    await userEvent.click(dialog.getByRole("button", { name: "Create key" }));
    await expect(await screen.findByText("Hyperlab key created")).toBeInTheDocument();
    await expect(args.onCreate).toHaveBeenCalledWith("Shop");
  },
};

export const CouldNotCreate: Story = {
  args: {
    onCreate: fn(async () => {
      throw new Error("offline");
    }),
  },
  play: async ({ userEvent }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox"), "Shop");
    await userEvent.click(dialog.getByRole("button", { name: "Create key" }));
    await expect(await screen.findByText("Couldn't create the key")).toBeInTheDocument();
  },
};
