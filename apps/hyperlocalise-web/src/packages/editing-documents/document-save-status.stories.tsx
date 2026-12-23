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
import { expect, fn, userEvent } from "storybook/test";

import { DocumentSaveStatus } from "./document-save-status";

const meta = {
  title: "Packages/Editing documents/Document Save Status",
  component: DocumentSaveStatus,
  args: { status: { kind: "idle" }, onRetry: fn() },
} satisfies Meta<typeof DocumentSaveStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Saved: Story = {};

export const SavedAt: Story = {
  args: { status: { kind: "saved", at: new Date(2026, 11, 23, 9, 30).getTime() } },
};

export const Unsaved: Story = { args: { status: { kind: "dirty" } } };

export const Saving: Story = { args: { status: { kind: "saving" } } };

export const Failed: Story = {
  args: { status: { kind: "error" } },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};
