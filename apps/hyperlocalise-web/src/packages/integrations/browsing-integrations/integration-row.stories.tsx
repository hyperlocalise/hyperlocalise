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

import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { ExpandableStory, serviceFixture } from "./connections.fixture";
import {
  CollapsibleIntegrationRow,
  IntegrationCategoryCard,
  IntegrationCategoryLabel,
  IntegrationRow,
  IntegrationRowFrame,
} from "./integration-row";

const { name, detail: description, logo: icon } = serviceFixture("Loops", "Emails and campaigns");

const meta = {
  title: "Packages/Integrations/Browsing integrations/Integration row",
  component: IntegrationRow,
  args: { name, description, icon, action: "connect" },
} satisfies Meta<typeof IntegrationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connect: Story = {
  args: { onConnect: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

export const Connecting: Story = { args: { isConnecting: true } };

export const Manage: Story = {
  args: { action: "manage", children: <Text>Token ending in wxyz</Text> },
  render: (args) => (
    <ExpandableStory>{(state) => <IntegrationRow {...args} {...state} />}</ExpandableStory>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Token ending in wxyz")).toBeVisible());
  },
};

/** An account that stopped working never looks like a service that nobody connected. */
export const SignInExpired: Story = {
  args: { state: "sign-in-expired", onConnect: fn() },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText("Sign-in expired")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Reconnect" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

export const SignInExpiredViewOnly: Story = {
  args: { action: "view-only", state: "sign-in-expired" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Ask an admin to reconnect")).toBeVisible();
  },
};

export const ConnectedViewOnly: Story = { args: { action: "view-only", state: "connected" } };

export const Open: Story = {
  args: { action: "open", openLink: <a href="#hyperlab" /> },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open" })).toHaveAttribute("href", "#hyperlab");
  },
};

export const ComingSoon: Story = { args: { action: "coming-soon" } };

export const ViewOnly: Story = { args: { action: "view-only" } };

export const Loading: Story = { args: { isLoading: true } };

export const LoadFailed: Story = {
  args: { loadFailed: true, description: "Couldn't load the connection" },
};

export const Collapsible: Story = {
  render: () => (
    <ExpandableStory>
      {(state) => (
        <CollapsibleIntegrationRow
          name={name}
          description={description}
          icon={icon}
          isConnected={false}
          userIsAdmin
          {...state}
        >
          <Text>Paste a key</Text>
        </CollapsibleIntegrationRow>
      )}
    </ExpandableStory>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(canvas.getByText("Paste a key")).toBeVisible());
  },
};

export const Category: Story = {
  render: (args) => (
    <Rows spacing="1u">
      <IntegrationCategoryLabel>Email</IntegrationCategoryLabel>
      <IntegrationCategoryCard>
        <IntegrationRow {...args} />
      </IntegrationCategoryCard>
    </Rows>
  ),
};

export const Frame: Story = {
  render: () => (
    <IntegrationRowFrame
      open={false}
      highlighted={false}
      icon={icon}
      name={name}
      description={description}
      action={<Text tone="subtle">Your own action</Text>}
      showPanel={false}
    />
  ),
};
