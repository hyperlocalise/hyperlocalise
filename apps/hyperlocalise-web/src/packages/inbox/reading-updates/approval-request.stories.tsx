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
import { expect, fn } from "storybook/test";

import { approvalNotificationFixture } from "@/packages/inbox/browsing-inbox/inbox-notifications.fixture";

import { ApprovalPanel } from "./approval-panel";
import { ApprovalRequest } from "./approval-request";
import { approvalRequestFixture } from "./approval-request.fixture";

const meta = {
  title: "Packages/Inbox/Reading updates/Approval request",
  component: ApprovalRequest,
  parameters: { layout: "padded" },
  args: { approval: approvalRequestFixture, isLoading: false, onDecide: fn(async () => {}) },
} satisfies Meta<typeof ApprovalRequest>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Approve" }));
    await expect(args.onDecide).toHaveBeenCalledWith("approved");
  },
};

export const DecisionFailed: Story = {
  args: { onDecide: fn(() => Promise.reject(new Error("approval_decision_failed"))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Reject" }));
    await expect(await canvas.findByRole("alert")).toBeInTheDocument();
  },
};

export const Decided: Story = {
  args: { approval: { ...approvalRequestFixture, status: "approved" } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

export const Loading: Story = { args: { approval: null, isLoading: true } };

export const LoadFailed: Story = { args: { approval: null } };

/** Under the workflow that asks. */
export const InItsPanel: Story = {
  render: (args) => (
    <ApprovalPanel notification={approvalNotificationFixture}>
      <ApprovalRequest {...args} />
    </ApprovalPanel>
  ),
};
