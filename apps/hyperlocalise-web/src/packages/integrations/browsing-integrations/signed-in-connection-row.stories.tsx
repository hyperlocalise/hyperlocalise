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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { Text } from "@/components/ui/typography";

import {
  connectedFixture,
  connectionActionsFixture,
  ExpandableStory,
  loadFailedFixture,
  loadingFixture,
  needsReconnectFixture,
  notConnectedFixture,
  serviceFixture,
} from "./connections.fixture";
import { SignInWindowBlocked } from "./sign-in-window-blocked";
import { SignedInConnectionRow } from "./signed-in-connection-row";

const meta = {
  title: "Packages/Integrations/Browsing integrations/Signed in connection row",
  component: SignedInConnectionRow,
  args: {
    ...connectionActionsFixture,
    service: serviceFixture("Drive", "Files and folders"),
    connection: notConnectedFixture,
    messages: {
      loadErrorDescription: { id: "story.load", defaultMessage: "Couldn't load Drive" },
      authorizeUrlFailedToast: { id: "story.start", defaultMessage: "Couldn't open the sign-in" },
      popupBlockedToast: { id: "story.blocked", defaultMessage: "Allow pop-ups to connect Drive" },
      disconnect: { id: "story.disconnect", defaultMessage: "Disconnect" },
      disconnectFailed: { id: "story.failed", defaultMessage: "Couldn't disconnect Drive" },
    },
    onConnect: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>{(state) => <SignedInConnectionRow {...args} {...state} />}</ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof SignedInConnectionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

export const Connected: Story = {
  args: { connection: connectedFixture, children: <Text>3 folders</Text> },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("3 folders")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
  },
};

export const DisconnectFailed: Story = {
  args: {
    connection: connectedFixture,
    onDisconnect: fn(async () => {
      throw new Error("The server did not answer.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The server did not answer.");
  },
};

export const WindowBlocked: Story = {
  args: {
    onConnect: fn(async () => {
      throw new SignInWindowBlocked();
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Allow pop-ups");
  },
};

export const NeedsReconnect: Story = { args: { connection: needsReconnectFixture } };

export const ReadOnly: Story = { args: { connection: connectedFixture, canManage: false } };

export const Loading: Story = { args: { connection: loadingFixture } };

export const LoadFailed: Story = { args: { connection: loadFailedFixture } };
