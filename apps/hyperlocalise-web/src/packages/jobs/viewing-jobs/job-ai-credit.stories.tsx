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
import { expect } from "storybook/test";

import { JobAiCredit } from "./job-ai-credit";

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job AI Credit",
  component: JobAiCredit,
  tags: ["autodocs"],
  args: { usedUsd: 1.79, estimatedUsd: 1.86, finished: true },
} satisfies Meta<typeof JobAiCredit>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UsedAndEstimated: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/\$1\.79 used, estimated/)).toBeVisible();
    await expect(canvas.getByRole("img", { name: "about $1.86" })).toBeVisible();
  },
};

/** Made without an estimate, or together with other jobs. */
export const WithoutEstimate: Story = { args: { estimatedUsd: null } };

/** More charges are coming, so it isn't compared yet. */
export const Running: Story = { args: { usedUsd: 0.42, finished: false } };

export const UnderACent: Story = { args: { usedUsd: 0.004, estimatedUsd: 0.006 } };
