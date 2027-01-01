"use client";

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

import { StatusPanel } from "@/components/ui/status-panel";

import { JobNextSteps, type NextJob } from "./job-next-steps";

const next: NextJob = {
  id: "job_proofread",
  title: "Proofread the checkout",
  taskStep: "proofread",
  status: "queued",
  assigneeType: "user",
  ownerUserId: "user_mia",
  ownerName: "Mia Chen",
};

const meta = {
  title: "Packages/Jobs/Following jobs/Next step",
  component: JobNextSteps,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="max-w-xs">
        <StatusPanel aria-label="Job">
          <Story />
        </StatusPanel>
      </div>
    ),
  ],
  args: {
    count: 1,
    jobs: [next],
    renderLink: ({ jobId, children }) => (
      <a href={`#${jobId}`} className="hover:underline">
        {children}
      </a>
    ),
  },
} satisfies Meta<typeof JobNextSteps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnePerson: Story = {};

/** A job with no title is named after its step. */
export const Several: Story = {
  args: {
    count: 3,
    jobs: [
      { ...next, isMine: true },
      {
        ...next,
        id: "job_edit",
        title: null,
        taskStep: "edit",
        ownerUserId: null,
        ownerName: null,
      },
      { ...next, id: "job_agent", title: "Translate the emails", assigneeType: "agent" },
    ],
  },
};

/** An older server only counts them. */
export const CountOnly: Story = { args: { count: 2, jobs: [] } };
