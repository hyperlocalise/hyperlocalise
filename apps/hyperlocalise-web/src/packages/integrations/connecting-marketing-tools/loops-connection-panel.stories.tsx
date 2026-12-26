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
import { expect, fn, userEvent, waitFor, screen } from "storybook/test";

import {
  connectedFixture,
  connectionActionsFixture,
  ExpandableStory,
  loadFailedFixture,
  loadingFixture,
  needsReconnectFixture,
  notConnectedFixture,
  serviceFixture,
} from "@/packages/integrations/browsing-integrations/connections.fixture";

import { LoopsConnectionPanel } from "./loops-connection-panel";

const meta = {
  title: "Packages/Integrations/Connecting marketing tools/Loops",
  component: LoopsConnectionPanel,
  args: {
    ...connectionActionsFixture,
    service: serviceFixture("Loops", "Emails and campaigns"),
    connection: notConnectedFixture,
    isReady: true,
    onSave: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>{(state) => <LoopsConnectionPanel {...args} {...state} />}</ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof LoopsConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(
        screen.getByText("Paste a Loops API key from Settings → API to connect."),
      ).toBeVisible(),
    );
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("API key"), " new-key ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({ apiKey: "new-key" });
    await expect(screen.getByLabelText("API key")).toHaveValue("");
  },
};

export const Connected: Story = {
  args: { connection: connectedFixture },
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(screen.getByText("Token ending in wxyz")).toBeVisible());
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
  },
};

export const KeyRejected: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("Loops rejected this API key.");
    }),
  },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await userEvent.type(await screen.findByLabelText("API key"), "bad-key");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Loops rejected this API key.",
    );
    await expect(screen.getByLabelText("API key")).toHaveValue("bad-key");
  },
};

export const ReadOnly: Story = {
  args: { connection: connectedFixture, canManage: false },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "View only" }));
    await expect(await screen.findByText("View only.")).toBeInTheDocument();
    await expect(screen.queryByLabelText("API key")).toBeNull();
  },
};

export const ReadOnlyNotConnected: Story = {
  args: { canManage: false },
  play: async () => {
    await expect(screen.getByText("Admins can connect")).toBeVisible();
  },
};

export const NeedsReconnect: Story = {
  args: { connection: needsReconnectFixture },
};

export const Loading: Story = { args: { connection: loadingFixture } };

export const LoadFailed: Story = { args: { connection: loadFailedFixture } };
