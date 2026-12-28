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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { hyperlabProductionKey } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";

import { RevokeHyperlabKeyDialog } from "./revoke-key-dialog";

const meta = {
  title: "Packages/Hyperlab/Managing keys/RevokeHyperlabKeyDialog",
  component: RevokeHyperlabKeyDialog,
  tags: ["autodocs"],
  args: {
    apiKey: hyperlabProductionKey,
    onRevoke: fn(async () => {}),
    onReload: fn(async () => {}),
    onClose: fn(),
    onRevoked: fn(),
  },
} satisfies Meta<typeof RevokeHyperlabKeyDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ userEvent, args }) => {
    const dialog = within(
      await screen.findByRole("alertdialog", { name: "Revoke Production website?" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Revoke key" }));
    await waitFor(() => expect(args.onRevoked).toHaveBeenCalled());
  },
};

export const CouldNotRevoke: Story = {
  args: {
    onRevoke: fn(async () => {
      throw new Error("offline");
    }),
  },
  play: async ({ userEvent }) => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Revoke key" }));
    await expect(await dialog.findByText("Couldn't revoke the key")).toBeInTheDocument();
  },
};
