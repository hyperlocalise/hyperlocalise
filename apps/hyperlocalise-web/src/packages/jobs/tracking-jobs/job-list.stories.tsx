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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { JobList } from "./job-list";
import { renderStoryJobLink, storyNow, trackedJobs } from "./tracked-jobs.fixture";

const meta = {
  title: "Packages/Jobs/Tracking jobs/Job List",
  component: JobList,
  tags: ["autodocs"],
  args: {
    emptyLabel: "No jobs match your search or filters.",
    isLoading: false,
    jobs: trackedJobs,
    now: storyNow,
    renderJobLink: renderStoryJobLink,
    showProject: true,
  },
} satisfies Meta<typeof JobList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The jobs by the day they last changed. */
export const Default: Story = {};

/** With `selection`, people tick jobs to change them together. */
export const Selectable: Story = {
  render: function SelectableJobList(args) {
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
    return (
      <JobList
        {...args}
        selection={{
          count: selected.size,
          isSelected: (jobId) => selected.has(jobId),
          onSetMany: (jobIds, isSelected) =>
            setSelected((current) => {
              const next = new Set(current);
              for (const jobId of jobIds) {
                if (isSelected) next.add(jobId);
                else next.delete(jobId);
              }
              return next;
            }),
        }}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select all jobs, Today" }));
    await expect(canvas.getByRole("checkbox", { name: "Select Pricing page" })).toBeChecked();
  },
};

export const Loading: Story = { args: { isLoading: true, jobs: [] } };

export const Empty: Story = { args: { jobs: [] } };
