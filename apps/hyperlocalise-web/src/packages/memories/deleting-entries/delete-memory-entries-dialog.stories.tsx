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

import { memoryEntriesFixture } from "@/packages/memories/describing-entries/memory-entry.fixture";

import { DeleteMemoryEntriesDialog } from "./delete-memory-entries-dialog";

const meta = {
  title: "Packages/Memories/Deleting entries/Many entries",
  component: DeleteMemoryEntriesDialog,
  args: {
    open: true,
    reason: "selected",
    count: 4,
    total: 128,
    entries: memoryEntriesFixture,
    pending: false,
    progress: null,
    failure: null,
    onExport: fn(),
    onDelete: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof DeleteMemoryEntriesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Lists the first entries, says how many more go, and offers an export first. */
export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.getByText(/en-US → fr-FR/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /Delete/ }));
    await expect(args.onDelete).toHaveBeenCalled();
  },
};

/** Everything that matches the filters, which go in batches. */
export const Deleting: Story = {
  args: {
    reason: "matching",
    count: 12_400,
    total: 12_400,
    filters: { targetLocale: "fr-FR" },
    pending: true,
    progress: { completed: 4000, isStopping: false, onStop: fn() },
  },
};

/** A clean up is for the whole memory. */
export const CleanUp: Story = {
  args: { reason: "rejected", count: 87, total: 4200, filters: {} },
};
