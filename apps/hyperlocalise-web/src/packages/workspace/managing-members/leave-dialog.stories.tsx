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
import { expect, fn, screen } from "storybook/test";

import { LeaveDialog } from "./leave-dialog";

const meta = {
  title: "Packages/Workspace/Managing members/Leave workspace",
  component: LeaveDialog,
  args: {
    open: true,
    workspaceName: "Acme localization",
    isOnlyWorkspace: false,
    impact: {
      apiKeys: [{ name: "CI sync", keyPrefix: "hl_live_4f2a" }],
      automations: [{ id: "auto_1", name: "Weekly QA report" }],
      apiKeyTotal: 1,
      automationTotal: 57,
    },
    isChecking: false,
    checkFailed: false,
    isCheckingAgain: false,
    isLastAdmin: false,
    isNoLongerMember: false,
    isLeaving: false,
    leaveFailed: false,
    onRetryCheck: fn(),
    onLeave: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof LeaveDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByText("Weekly QA report")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Leave/ }));
    await expect(args.onLeave).toHaveBeenCalled();
  },
};

/** Someone else has to become an admin first. */
export const LastAdmin: Story = { args: { isLastAdmin: true } };

export const CheckFailed: Story = { args: { impact: undefined, checkFailed: true } };
