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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { shownUpdatesFixture } from "./announcing-updates.fixture";
import { WhatsNewPopover } from "./whats-new-popover";

const meta = {
  title: "Packages/Workspace/Announcing updates/What's new popover",
  component: WhatsNewPopover,
  parameters: { layout: "centered" },
  args: {
    audience: "manager",
    updates: shownUpdatesFixture,
    hasUnread: true,
    releaseNotesLink: <a href="#release-notes" />,
    renderLink: ({ children, ...link }) => <a {...link}>{children}</a>,
    onOpen: fn(),
  },
} satisfies Meta<typeof WhatsNewPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The dot says that something in the list is new to this person. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /What's new/ }));
    const list = await screen.findByRole("dialog", { name: "What's new" });
    await expect(args.onOpen).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(within(list).getByRole("heading", { name: "December 2026" })).toBeVisible(),
    );
    await expect(within(list).getAllByText("You have not seen this yet")).toHaveLength(2);
    await expect(
      within(list).getByRole("link", { name: "Deliver only after reviews" }),
    ).toHaveAccessibleDescription("Open project settings");
  },
};

/** Everything has been seen, so nothing asks for attention. */
export const AllSeen: Story = {
  args: {
    hasUnread: false,
    updates: shownUpdatesFixture.map((update) => ({ ...update, unread: false })),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "What's new" })).toBeVisible();
  },
};
