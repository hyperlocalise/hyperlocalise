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

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { MemoryCleanupSubmenu } from "./memory-cleanup-submenu";

const meta = {
  title: "Packages/Memories/Deleting entries/Clean up menu",
  component: MemoryCleanupSubmenu,
  args: {
    counts: { pending: 12, rejected: 3, sameAsSource: 0 },
    canDelete: true,
    onReviewDrafts: fn(),
    differingTextsLink: <a href="#clean-up" />,
    onDelete: fn(),
  },
  render: (args) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <MemoryCleanupSubmenu {...args} />
      </DropdownMenuContent>
    </DropdownMenu>
  ),
} satisfies Meta<typeof MemoryCleanupSubmenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An action with nothing to do is off. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Clean up/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /rejected/i }));
    await expect(args.onDelete).toHaveBeenCalledWith("rejected", 3);
  },
};
