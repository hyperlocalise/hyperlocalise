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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { ExportSelectedEntriesDialog } from "./export-selected-entries-dialog";

const meta = {
  title: "Packages/Memories/Exporting entries/Selected entries",
  component: ExportSelectedEntriesDialog,
  args: { count: 12, onePair: true, onExport: fn(async () => undefined), onClose: fn() },
} satisfies Meta<typeof ExportSelectedEntriesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Export 12 entries" }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
  },
};

/** Closing the dialog while the file is made stops the export. */
export const Preparing: Story = {
  args: { onExport: fn(() => new Promise(() => {})) },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Export 12 entries" }));
    await expect(await dialog.findByText("Preparing the file")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect(args.onExport).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ aborted: true }),
    );
  },
};
