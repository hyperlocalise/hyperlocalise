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
import { expect, waitFor } from "storybook/test";

import { DoneMark } from "@/components/ui/done-mark";

import { ProjectFilesHeader } from "./project-files-header";

const meta = {
  title: "Packages/Files/Browsing files/Files Header",
  component: ProjectFilesHeader,
  parameters: { layout: "padded" },
  args: {
    count: 128,
    work: { total: 211, left: 130, toReview: 19, approved: 62 },
  },
} satisfies Meta<typeof ProjectFilesHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "128 files" })).toBeVisible();
    // On a phone, a number is above what it counts.
    await expect(canvasElement).toHaveTextContent(/130\s*strings left/);
    await expect(canvasElement).toHaveTextContent(/19\s*to review/);
    await expect(canvasElement).toHaveTextContent(/62\s*approved/);
  },
};

export const FilesUploaded: Story = {
  args: { mark: <DoneMark>8 files uploaded</DoneMark> },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("8 files uploaded")).toBeVisible());
  },
};

export const MoreThanLoaded: Story = {
  args: { count: 500, hasMore: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("500+ files")).toBeVisible();
  },
};

export const Loading: Story = { args: { isLoading: true, count: 0, work: "loading" } };

/** The files are here, and how much of them is done is on its way. */
export const ProgressLoading: Story = { args: { work: "loading" } };

/** Images and other files without strings. */
export const NothingToCount: Story = { args: { count: 3, work: null } };
