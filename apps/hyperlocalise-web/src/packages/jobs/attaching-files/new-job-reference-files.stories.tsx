"use client";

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

import { NewJobReferenceFiles } from "./new-job-reference-files";

const brief = new File(["Keep product names in English."], "brief.txt", { type: "text/plain" });

const meta = {
  title: "Packages/Jobs/Attaching files/New Job Reference Files",
  component: NewJobReferenceFiles,
  tags: ["autodocs"],
  args: { files: [brief], onFilesChange: fn(), disabled: false },
} satisfies Meta<typeof NewJobReferenceFiles>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Remove brief\.txt/ }));
    await expect(args.onFilesChange).toHaveBeenCalledWith([]);
  },
};

export const Empty: Story = { args: { files: [] } };

const layout = new File(["x".repeat(400 * 1024)], "home-page.png");

/** They upload first, before the jobs are made. */
export const Uploading: Story = {
  args: {
    files: [layout, brief],
    sending: new Map([[layout, { state: "sending", sent: 0.25 }]]),
    disabled: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("100 KB of 400 KB \u00b7 25%")).toBeVisible();
    await expect(canvas.getByText(/Waiting$/)).toBeVisible();
  },
};

/** While the jobs are being made. */
export const Disabled: Story = { args: { disabled: true } };
