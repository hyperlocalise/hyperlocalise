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
import { expect, fn, within } from "storybook/test";

import { JobsDownloadMenu } from "./jobs-download";

const meta = {
  title: "Packages/Jobs/Tracking jobs/Jobs Download",
  component: JobsDownloadMenu,
  tags: ["autodocs"],
  args: { download: { onDownload: fn(), readCount: null }, disabled: false },
} satisfies Meta<typeof JobsDownloadMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Download" }));
    const body = within(document.body);
    await userEvent.click(await body.findByRole("menuitem", { name: "Excel" }));
    await expect(args.download.onDownload).toHaveBeenCalledWith("xlsx");
  },
};

/** A long list takes a few seconds, so the count shows that it goes on. */
export const Reading: Story = { args: { download: { onDownload: fn(), readCount: 2300 } } };

/** There are no jobs to download. */
export const Disabled: Story = { args: { disabled: true } };
