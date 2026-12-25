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
} from "@/packages/integrations/browsing-integrations/connections.fixture";

import { GoogleDriveConnectionPanel } from "./google-drive-connection-panel";

const meta = {
  title: "Packages/Integrations/Connecting Google Drive/Google Drive",
  component: GoogleDriveConnectionPanel,
  args: {
    ...connectionActionsFixture,
    service: serviceFixture("Google Drive", "Documents and guidelines"),
    connection: notConnectedFixture,
    folders: <Text>2 folders connected</Text>,
    onConnect: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>
      {(state) => <GoogleDriveConnectionPanel {...args} {...state} />}
    </ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof GoogleDriveConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

export const Connected: Story = {
  args: { connection: connectedFixture },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("2 folders connected")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
  },
};

export const NeedsReconnect: Story = { args: { connection: needsReconnectFixture } };

export const ReadOnly: Story = { args: { connection: connectedFixture, canManage: false } };

export const Loading: Story = { args: { connection: loadingFixture } };

export const LoadFailed: Story = { args: { connection: loadFailedFixture } };
