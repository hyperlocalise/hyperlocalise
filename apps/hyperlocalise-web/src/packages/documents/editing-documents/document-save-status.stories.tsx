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
  title: "Packages/Documents/Editing documents/Document Save Status",
  component: DocumentSaveStatus,
  tags: ["autodocs"],
  argTypes: { status: { control: false } },
  args: { status: { kind: "idle" }, onRetry: fn() },
} satisfies Meta<typeof DocumentSaveStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing changed since the page opened. */
export const Default: Story = {};

/** With the time, after a change was saved. */
export const SavedAt: Story = {
  args: { status: { kind: "saved", at: new Date(2026, 11, 23, 9, 30).getTime() } },
};

/** There are changes, and saving starts soon. */
export const Unsaved: Story = { args: { status: { kind: "dirty" } } };

/** While it saves. */
export const Saving: Story = { args: { status: { kind: "saving" } } };

/** Saving failed, and people can try again. */
export const Failed: Story = {
  args: { status: { kind: "error" } },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};
