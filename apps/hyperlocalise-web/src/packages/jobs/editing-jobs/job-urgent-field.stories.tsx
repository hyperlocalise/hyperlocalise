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

import { JobUrgentField } from "./job-urgent-field";

const meta = {
  title: "Packages/Jobs/Editing jobs/Job Urgent Field",
  component: JobUrgentField,
  tags: ["autodocs"],
  args: { urgent: false, onUrgentChange: fn() },
} satisfies Meta<typeof JobUrgentField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Not urgent. A press marks it. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Mark as urgent" }));
    await expect(args.onUrgentChange).toHaveBeenCalledWith(true);
  },
};

/** Urgent. A press takes the mark away. */
export const Urgent: Story = { args: { urgent: true } };

/** One file of a job, which its name for screen readers says. */
export const File: Story = { args: { urgent: true, filePath: "locales/checkout.json" } };
