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

/** The shown list as a file, above the columns. */
export const Download: Story = {
  args: { download: { onDownload: fn(), readCount: null } },
};

export const Downloading: Story = {
  args: { download: { onDownload: fn(), readCount: 2300 } },
};

export const DownloadFailed: Story = {
  args: {
    download: {
      onDownload: fn(),
      readCount: null,
      notice: (
        <FailureNotice
          title="Couldn't download the jobs"
          reason="The server took too long to answer."
        />
      ),
    },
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
