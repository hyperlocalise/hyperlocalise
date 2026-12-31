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

import { FailureNotice } from "@/components/ui/failure-notice";
import { NothingFound } from "@/components/ui/nothing-found";

import { JobsLoadError, JobsSection } from "./jobs-section";
import { renderStoryJobLink, storyNow, trackedJobs } from "./tracked-jobs.fixture";

const meta = {
  title: "Packages/Jobs/Tracking jobs/Jobs Section",
  component: JobsSection,
  tags: ["autodocs"],
  args: {
    title: "Hyperlocalise jobs",
    description: "Jobs created and tracked in this workspace.",
    view: "row",
    jobs: trackedJobs,
    now: storyNow,
    isLoading: false,
    showProject: true,
    renderJobLink: renderStoryJobLink,
  },
} satisfies Meta<typeof JobsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const List: Story = {};

export const Board: Story = { args: { view: "kanban" } };

export const DownloadFailed: Story = {
  args: {
    downloadNotice: (
      <FailureNotice
        title="Couldn't download the jobs"
        reason="The server took too long to answer."
      />
    ),
  },
};

const manyJobs = Array.from({ length: 128 }, (_, index) => ({
  ...trackedJobs[index % trackedJobs.length]!,
  id: `job-many-${index}`,
}));

/** Fifty jobs at a time. The ones that show stay where they are. */
export const ManyJobs: Story = {
  args: { jobs: manyJobs },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Showing 50 of 128 jobs");
    await userEvent.click(canvas.getByRole("button", { name: "Show 50 more" }));
    await userEvent.click(canvas.getByRole("button", { name: "Show 28 more" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("128 jobs");
  },
};

/** The service has more than it hands out at once. The rest is read when people ask for it. */
export const MoreOnTheServer: Story = {
  args: { jobs: manyJobs.slice(0, 50), more: { onLoad: fn(), isLoading: false } },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show more" }));
    await expect(args.more?.onLoad).toHaveBeenCalled();
  },
};

export const Loading: Story = { args: { jobs: [], isLoading: true } };

/** No jobs at all. */
export const Empty: Story = {
  args: { jobs: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No jobs yet")).toBeInTheDocument();
  },
};

export const EmptyTms: Story = { args: { jobs: [], fromTms: true } };

/** There are jobs, but none match. */
export const NoMatches: Story = {
  args: {
    jobs: [],
    nothingFound: <NothingFound things="jobs" size="compact" query="Spring" onClearSearch={fn()} />,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No jobs match “Spring”")).toBeInTheDocument();
  },
};

export const NotLoaded: Story = {
  args: {
    jobs: [],
    error: <JobsLoadError error={new Error("The server took too long to answer.")} />,
  },
};
