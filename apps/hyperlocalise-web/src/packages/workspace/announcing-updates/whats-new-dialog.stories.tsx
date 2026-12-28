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
import { expect, fn, screen, within } from "storybook/test";

import { shownUpdatesFixture } from "./announcing-updates.fixture";
import { WhatsNewDialog } from "./whats-new-dialog";

const meta = {
  title: "Packages/Workspace/Announcing updates/What's new dialog",
  component: WhatsNewDialog,
  parameters: { layout: "centered" },
  args: {
    open: true,
    onOpenChange: fn(),
    audience: "vendor",
    updates: shownUpdatesFixture,
    releaseNotesLink: <a href="#release-notes" />,
    renderLink: ({ children, ...link }) => <a {...link}>{children}</a>,
  },
} satisfies Meta<typeof WhatsNewDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const dialog = await screen.findByRole("dialog", { name: "What's new" });
    // The story has no page to go to.
    dialog.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(within(dialog).getByRole("link", { name: "Vendor teams" }));
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
};
