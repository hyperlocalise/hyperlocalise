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

import { SemrushConnectionPanel } from "./semrush-connection-panel";

const { logo } = serviceFixture("Semrush", "");

const meta = {
  title: "Packages/Integrations/Connecting SEO and ads/Semrush",
  component: SemrushConnectionPanel,
  args: {
    logo,
    connections: [
      { id: "1", displayName: "Marketing team", enabled: true, maskedApiKeySuffix: "wxyz" },
    ],
    isLoading: false,
    isError: false,
    canManage: true,
    onAdd: fn(async () => "2"),
    onDisconnect: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof SemrushConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  args: { connections: [] },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Save" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Enter a Semrush API key.");
    await userEvent.type(canvas.getByLabelText("API key"), " new-key ");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(args.onAdd).toHaveBeenCalledWith({ displayName: "Semrush", apiKey: "new-key" });
  },
};

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("API key ending in wxyz")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Add connection" }));
    await expect(canvas.getByRole("button", { name: "Cancel" })).toBeEnabled();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Marketing team" }));
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Marketing team?" });
    await userEvent.click(within(question).getByRole("button", { name: "Disconnect Semrush" }));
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
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Marketing team" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Semrush" }));
    await expect(await screen.findByText(/An automation still uses it/)).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { isLoading: true } };

export const LoadFailed: Story = { args: { isError: true } };
