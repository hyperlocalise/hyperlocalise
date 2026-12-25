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
import { expect, fn, userEvent } from "storybook/test";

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
import { SignInWindowBlocked } from "@/packages/integrations/browsing-integrations/sign-in-window-blocked";

import { MailchimpConnectionPanel } from "./mailchimp-connection-panel";

const meta = {
  title: "Packages/Integrations/Connecting marketing tools/Mailchimp",
  component: MailchimpConnectionPanel,
  args: {
    ...connectionActionsFixture,
    service: serviceFixture("Mailchimp", "Emails and campaigns"),
    connection: notConnectedFixture,
    onConnect: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>
      {(state) => <MailchimpConnectionPanel {...args} {...state} />}
    </ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof MailchimpConnectionPanel>;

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
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect" }));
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
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Allow pop-ups to connect Mailchimp",
    );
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
