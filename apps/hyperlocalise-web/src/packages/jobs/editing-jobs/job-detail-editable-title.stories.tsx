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

import { JobDetailEditableTitle } from "./job-detail-editable-title";

const meta = {
  title: "Packages/Jobs/Editing jobs/Job Detail Editable Title",
  component: JobDetailEditableTitle,
  tags: ["autodocs"],
  args: { title: "Translate the checkout", editable: true, onSave: fn(async () => {}) },
} satisfies Meta<typeof JobDetailEditableTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

/** People type straight into the title. Enter saves it. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole("textbox");
    await userEvent.clear(field);
    await userEvent.type(field, "Checkout{Enter}");
    await expect(args.onSave).toHaveBeenCalledWith("Checkout");
  },
};

/** For someone who may not change it. */
export const ReadOnly: Story = { args: { editable: false } };
