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
  serviceFixture,
} from "@/packages/integrations/browsing-integrations/connections.fixture";

import { SlackIntegrationRow } from "./slack-integration-row";

const meta = {
  title: "Packages/Integrations/Connecting conversations/Slack",
  component: SlackIntegrationRow,
  args: {
    ...connectionActionsFixture,
    logo: serviceFixture("Slack", "").logo,
    slackAgent: { enabled: true, teamId: "T01234567", teamName: "Acme" },
    isLoading: false,
    isError: false,
    justConnected: false,
    onConnect: fn(async () => {}),
    onEnabledChange: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>{(state) => <SlackIntegrationRow {...args} {...state} />}</ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof SlackIntegrationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("switch"));
    await expect(args.onEnabledChange).toHaveBeenCalledWith(false);
  },
};

export const ChangeFailed: Story = {
  args: {
    onEnabledChange: fn(async () => {
      throw new Error("Slack did not answer.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("switch"));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Slack did not answer.");
  },
};

export const JustConnected: Story = {
  args: { justConnected: true },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Connected")).toBeInTheDocument());
  },
};

export const NotConnected: Story = {
  args: { slackAgent: { enabled: false, teamId: null, teamName: null } },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { slackAgent: undefined, isLoading: true } };

export const LoadFailed: Story = { args: { slackAgent: undefined, isError: true } };
