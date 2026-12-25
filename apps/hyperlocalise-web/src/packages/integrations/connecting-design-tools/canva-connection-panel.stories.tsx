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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { serviceFixture } from "@/packages/integrations/browsing-integrations/connections.fixture";

import { CanvaConnectionPanel } from "./canva-connection-panel";

const { logo } = serviceFixture("Canva", "");

const meta = {
  title: "Packages/Integrations/Connecting design tools/Canva",
  component: CanvaConnectionPanel,
  args: {
    logo,
    connections: [
      {
        id: "1",
        displayName: "Design team",
        enabled: true,
        connectionTokenPrefix: "hlp_ab",
        canvaBrandId: "brand_acme",
      },
    ],
    isLoading: false,
    isError: false,
    canManage: true,
    apiKeys: [{ id: "key_1", name: "Design plugin" }],
    showsTokens: false,
    onAdd: fn(async () => ({ connectionId: "2", token: "hlp_secret" })),
    onRegenerateToken: fn(async () => "hlp_new"),
    onDisconnect: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof CanvaConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  args: { connections: [] },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Design plugin" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(args.onAdd).toHaveBeenCalledWith({ displayName: "Canva", apiKeyId: "key_1" });
  },
};

export const NoApiKeys: Story = {
  args: { connections: [], apiKeys: [] },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(canvas.getByRole("combobox")).toBeDisabled());
  },
};

/** Developers of the plugin see its token. */
export const NewToken: Story = {
  args: { showsTokens: true },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: /token/i }));
    await expect(args.onRegenerateToken).toHaveBeenCalledWith("1");
    await expect(await screen.findByRole("dialog")).toBeInTheDocument();
  },
};

/** The Canva app of a brand waits for a connection. */
export const Authorize: Story = {
  args: { onAuthorize: fn(async () => {}) },
  play: async ({ args, canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /authorize/i }));
    await expect(args.onAuthorize).toHaveBeenCalledWith("1");
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Design team" }));
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Design team?" });
    await userEvent.click(within(question).getByRole("button", { name: "Disconnect Canva" }));
    await waitFor(() => expect(args.onDisconnect).toHaveBeenCalledWith("1"));
  },
};

export const DisconnectFailed: Story = {
  args: {
    onDisconnect: fn(async () => {
      throw new Error("An automation still uses it.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Design team" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Canva" }));
    await expect(await screen.findByText(/An automation still uses it/)).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { isLoading: true } };

export const LoadFailed: Story = { args: { isError: true } };
