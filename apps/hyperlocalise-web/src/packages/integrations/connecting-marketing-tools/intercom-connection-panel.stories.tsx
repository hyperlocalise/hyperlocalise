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

import { IntercomConnectionPanel } from "./intercom-connection-panel";

const meta = {
  title: "Packages/Integrations/Connecting marketing tools/Intercom",
  component: IntercomConnectionPanel,
  args: {
    ...connectionActionsFixture,
    service: serviceFixture("Intercom", "Emails and campaigns"),
    connection: notConnectedFixture,
    onConnect: fn(async () => {}),
    details: {
      isPending: false,
      error: null,
      data: { region: "US", helpCenters: [{ id: "1", displayName: "Customer Support" }] },
    },
    automationsLink: <a href="#automations" />,
  },
  render: (args) => (
    <ExpandableStory>{(state) => <IntercomConnectionPanel {...args} {...state} />}</ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof IntercomConnectionPanel>;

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
    await waitFor(() => expect(canvas.getByText("Customer Support")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
  },
};

export const NoHelpCenters: Story = {
  args: {
    connection: connectedFixture,
    details: { isPending: false, error: null, data: { region: "US", helpCenters: [] } },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() =>
      expect(canvas.getByText("No Help Centers were found on this workspace.")).toBeVisible(),
    );
  },
};

export const HelpCentersLoading: Story = {
  args: { connection: connectedFixture, details: { isPending: true, error: null } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
  },
};

export const HelpCentersFailed: Story = {
  args: {
    connection: connectedFixture,
    details: { isPending: false, error: new Error("Couldn't load Help Centers") },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Couldn't load Help Centers")).toBeVisible());
  },
};

export const ReadOnly: Story = {
  args: { connection: connectedFixture, canManage: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Admins can connect")).toBeVisible();
  },
};

export const NeedsReconnect: Story = {
  args: { connection: needsReconnectFixture },
};

export const Loading: Story = { args: { connection: loadingFixture } };

export const LoadFailed: Story = { args: { connection: loadFailedFixture } };
