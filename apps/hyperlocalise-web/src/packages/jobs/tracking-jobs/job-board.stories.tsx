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

import { JobBoard } from "./job-board";
import { renderStoryJobLink, storyNow, trackedJobs } from "./tracked-jobs.fixture";

const meta = {
  title: "Packages/Jobs/Tracking jobs/Job Board",
  component: JobBoard,
  tags: ["autodocs"],
  args: {
    emptyLabel: "No jobs match your search or filters.",
    isLoading: false,
    jobs: trackedJobs,
    now: storyNow,
    renderJobLink: renderStoryJobLink,
    showProject: true,
  },
} satisfies Meta<typeof JobBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One column for each status. Urgent work comes first, then the work that is due soonest. */
export const Default: Story = {};

/** A click on a column's button folds it, and another opens it again. */
export const FoldAColumn: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Collapse Queued column" }));
    const folded = canvas.getByRole("button", { name: /Queued/ });
    await expect(folded).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(folded);
    await expect(canvas.getByText("Legal terms")).toBeVisible();
  },
};

export const Loading: Story = { args: { isLoading: true, jobs: [] } };

export const Empty: Story = { args: { jobs: [] } };
