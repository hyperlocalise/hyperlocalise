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
  connectionActionsFixture,
  ExpandableStory,
} from "@/packages/integrations/browsing-integrations/connections.fixture";
import { SignInWindowBlocked } from "@/packages/integrations/browsing-integrations/sign-in-window-blocked";

import { BitbucketConnectionPanel } from "./bitbucket-connection-panel";

const notConnected = {
  connected: false,
  needsReconnect: false,
  connectorLeft: false,
  accountName: null,
};
const connected = { ...notConnected, connected: true, accountName: "Acme" };

const meta = {
  title: "Packages/Integrations/Connecting repositories/Bitbucket",
  component: BitbucketConnectionPanel,
  args: {
    ...connectionActionsFixture,
    connection: notConnected,
    isLoading: false,
    isError: false,
    onConnect: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>
      {(state) => <BitbucketConnectionPanel {...args} {...state} />}
    </ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof BitbucketConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

export const Connected: Story = {
  args: { connection: connected },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText("Connected for the whole workspace as Acme.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Disconnect" })).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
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
    await expect(await canvas.findByRole("alert")).toBeVisible();
  },
};

export const NeedsReconnect: Story = {
  args: { connection: { ...notConnected, needsReconnect: true } },
};

export const ConnectorLeft: Story = {
  args: { connection: { ...notConnected, needsReconnect: true, connectorLeft: true } },
};

export const ReadOnly: Story = { args: { connection: connected, canManage: false } };

export const Loading: Story = { args: { connection: null, isLoading: true } };

export const LoadFailed: Story = { args: { connection: null, isError: true } };
