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
import { expect, fn, screen, userEvent } from "storybook/test";

import { ConnectionDisconnectDialog } from "./disconnect-dialog";

const meta = {
  title: "Packages/Integrations/Browsing integrations/Disconnect dialog",
  component: ConnectionDisconnectDialog,
  args: {
    name: "Marketing site",
    service: "Webflow",
    description: "Content stops syncing. Your translations stay here.",
    warning: "To connect again, you need a new token.",
    pending: false,
    error: null,
    onClose: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof ConnectionDisconnectDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Webflow" }));
    await expect(args.onConfirm).toHaveBeenCalled();
  },
};

export const Disconnecting: Story = { args: { pending: true } };

export const Failed: Story = {
  args: { error: new Error("Webflow didn't answer.") },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent("Webflow didn't answer.");
  },
};
