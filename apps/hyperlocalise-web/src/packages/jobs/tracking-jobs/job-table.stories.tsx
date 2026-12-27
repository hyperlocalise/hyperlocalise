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
import { fn } from "storybook/test";

import {
  customFieldValuesFixture,
  jobFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";
import { useFieldTableFixture } from "@/packages/custom-fields/listing-by-fields/field-table.fixture";
import { DEFAULT_FIELD_TABLE_VIEW } from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { JobTable } from "./job-table";
import { renderStoryJobLink, storyNow, trackedJobs } from "./tracked-jobs.fixture";

const jobs = trackedJobs.map((job, index) => ({
  ...job,
  canEditFields: true,
  fieldValues: index % 2 === 0 ? customFieldValuesFixture : {},
}));

const meta = {
  title: "Packages/Jobs/Tracking jobs/Job Table",
  component: JobTable,
  tags: ["autodocs"],
  args: {
    jobs,
    fields: {
      fields: jobFieldsFixture,
      view: DEFAULT_FIELD_TABLE_VIEW,
      onViewChange: fn(),
      onChange: fn(),
    },
    now: storyNow,
    isLoading: false,
    emptyLabel: "No jobs match your search or filters.",
    showProject: true,
    renderJobLink: renderStoryJobLink,
  },
  render: function JobTableStory({ jobs: startJobs, ...args }) {
    const table = useFieldTableFixture(
      startJobs.map((job) => ({
        id: job.id,
        name: job.name,
        values: job.fieldValues ?? {},
        editable: true,
        job,
      })),
    );
    return (
      <JobTable
        {...args}
        jobs={table.rows.map((row) => ({ ...row.job, fieldValues: row.values }))}
        fields={table.data}
      />
    );
  },
} satisfies Meta<typeof JobTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** In a project, every job is of that project. */
export const InAProject: Story = { args: { showProject: false } };

export const Loading: Story = { args: { jobs: [], isLoading: true } };
