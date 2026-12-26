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
import { ChatCircleIcon } from "@phosphor-icons/react";
import { expect } from "storybook/test";

import { SlackInviteCard, SlackInviteCardSkeleton } from "./slack-invite-card";

const meta = {
  title: "Packages/Workspace/Connecting Slack/SlackInviteCard",
  component: SlackInviteCard,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    logo: <ChatCircleIcon className="size-4" />,
    invited: false,
    onDismiss: () => undefined,
    onRequest: () => undefined,
  },
} satisfies Meta<typeof SlackInviteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Request: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Request Slack channel")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Request invite" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  },
};

export const Invited: Story = {
  args: { invited: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("We've invited your team to a shared Slack channel"),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Request invite" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  },
};

/** Someone who cannot manage the invite only reads that it was sent. */
export const InvitedReadOnly: Story = {
  args: { invited: true, canManage: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Request invite" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
  },
};

export const Requesting: Story = { args: { isRequesting: true } };

export const Loading: Story = { render: () => <SlackInviteCardSkeleton /> };
