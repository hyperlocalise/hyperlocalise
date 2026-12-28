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
import { expect, fn, screen, userEvent } from "storybook/test";

import { WorkflowRealTestDialog } from "./real-test-dialog";

const meta = {
  title: "Packages/Workflows/Checking workflows/Real test dialog",
  component: WorkflowRealTestDialog,
  args: {
    steps: [
      { nodeId: "translate", title: "Translate", fedBy: [] },
      { nodeId: "notify", title: "Send a Slack message", fedBy: ["Translate", "Wait for review"] },
    ],
    onOpenChange: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof WorkflowRealTestDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    await screen.findByRole("alertdialog");
    await userEvent.click(screen.getAllByRole("button").at(-1)!);
    await expect(args.onConfirm).toHaveBeenCalled();
  },
};
