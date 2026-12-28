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

import { memoryEntryFixture } from "@/packages/memories/describing-entries/memory-entry.fixture";

import { DeleteMemoryEntryDialog } from "./delete-memory-entry-dialog";

const meta = {
  title: "Packages/Memories/Deleting entries/One entry",
  component: DeleteMemoryEntryDialog,
  args: {
    entry: memoryEntryFixture,
    onDelete: fn(async () => undefined),
    onDeleted: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof DeleteMemoryEntryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const confirm = async () =>
  within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Delete/ });

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.click(await confirm());
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
    await expect(args.onDeleted).toHaveBeenCalledWith(memoryEntryFixture);
  },
};

/** The dialog stays open and says why. */
export const Failed: Story = {
  args: { onDelete: fn(() => Promise.reject(new Error("The memory is read-only."))) },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await confirm());
    await expect(await screen.findByText("The memory is read-only.")).toBeInTheDocument();
    await expect(args.onClose).not.toHaveBeenCalled();
  },
};
