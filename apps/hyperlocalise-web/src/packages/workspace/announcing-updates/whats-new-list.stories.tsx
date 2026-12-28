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

import { shownUpdatesFixture } from "./announcing-updates.fixture";
import { WhatsNewList } from "./whats-new-list";

const meta = {
  title: "Packages/Workspace/Announcing updates/What's new list",
  component: WhatsNewList,
  parameters: { layout: "padded" },
  args: {
    updates: shownUpdatesFixture,
    renderLink: ({ children, ...link }) => <a {...link}>{children}</a>,
    onOpenUpdate: fn(),
  },
} satisfies Meta<typeof WhatsNewList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const headings = canvas.getAllByRole("heading").map((heading) => heading.textContent);
    await expect(headings).toEqual(["December 2026", "November 2026"]);
  },
};
