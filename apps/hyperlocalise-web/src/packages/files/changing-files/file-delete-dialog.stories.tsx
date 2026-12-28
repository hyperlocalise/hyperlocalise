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

import { FailureNotice } from "@/components/ui/failure-notice";

import { FileDeleteDialog } from "./file-delete-dialog";

const meta = {
  title: "Packages/Files/Changing files/Delete File",
  component: FileDeleteDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    filename: "checkout.json",
    branchName: null,
    onConfirm: fn(),
  },
} satisfies Meta<typeof FileDeleteDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Delete file" }));
    await expect(args.onConfirm).toHaveBeenCalled();
  },
};
/** Other branches keep the file. */
export const OnABranch: Story = { args: { branchName: "release/2026-summer-campaign" } };
export const NotDeleted: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't delete checkout.json"
        reason="Only managers can delete files."
      />
    ),
  },
};
export const LongName: Story = {
  args: {
    filename:
      "applications-customer-portal-regulatory-medical-devices-instructions-for-use-internal.json",
  },
};
