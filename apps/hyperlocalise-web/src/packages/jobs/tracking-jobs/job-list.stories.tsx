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

import { Rows } from "@/components/ui/layout/rows";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";

import { JobList } from "./job-list";
import {
  manyJobs,
  renderStoryJobLink,
  storyNow,
  trackedJobs,
  worstCaseJobs,
} from "./tracked-jobs.fixture";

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

const DATA = {
  demo: { label: "Demo data", jobs: trackedJobs },
  worst: { label: "Worst case", jobs: worstCaseJobs },
  empty: { label: "Empty", jobs: [] },
  one: { label: "One", jobs: trackedJobs.slice(0, 1) },
  many: { label: "1,000 rows", jobs: manyJobs },
};

/** Names, languages and counts at their worst. Pick other data, and make the window narrow. */
export const WorstCase: Story = {
  args: { jobs: worstCaseJobs },
  render: function JobListWithData(args) {
    const [data, setData] = useState<keyof typeof DATA>("worst");
    return (
      <Rows spacing="2u">
        <SegmentedControl aria-label="Data" value={data} onValueChange={setData}>
          {(Object.keys(DATA) as (keyof typeof DATA)[]).map((key) => (
            <SegmentedControlItem key={key} value={key}>
              {DATA[key].label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <JobList {...args} jobs={DATA[data].jobs} />
      </Rows>
    );
  },
};
