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

import { JobFigures } from "./job-figures";

const NOW = Date.parse("2026-11-28T10:00:00.000Z");
const inDays = (days: number) => new Date(NOW + days * 86_400_000).toISOString();

const meta = {
  title: "Packages/Jobs/Tracking jobs/Figures",
  component: JobFigures,
  args: {
    now: NOW,
    state: "ready",
    jobs: [
      { status: "running", dueDate: inDays(3) },
      { status: "waiting_for_review", dueDate: inDays(-1) },
      { status: "queued", dueDate: null },
      { status: "succeeded", dueDate: inDays(-9) },
    ],
  },
} satisfies Meta<typeof JobFigures>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NothingOpen: Story = { args: { jobs: [] } };

/** The service hands out so many jobs at once, so each figure is the least there can be. */
export const Capped: Story = { args: { isCapped: true } };

export const Loading: Story = { args: { state: "loading" } };

export const Failed: Story = {
  args: { state: "failed", onRetry: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button")[0]!);
    await expect(args.onRetry).toHaveBeenCalled();
  },
};
