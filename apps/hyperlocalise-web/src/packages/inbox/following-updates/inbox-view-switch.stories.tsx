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

import { InboxViewSwitch } from "./inbox-view-switch";

const meta = {
  title: "Packages/Inbox/Following updates/Inbox view switch",
  component: InboxViewSwitch,
  parameters: { layout: "padded" },
  args: { view: "needsYou", needsYouCount: 3, otherUnread: true, onViewChange: fn() },
} satisfies Meta<typeof InboxViewSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: /^Other/ }));
    await expect(args.onViewChange).toHaveBeenCalledWith("other");
  },
};

export const NothingWaits: Story = {
  args: { view: "other", needsYouCount: 0, otherUnread: false },
};
