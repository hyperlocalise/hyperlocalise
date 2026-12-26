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

import { MyJobs, type MyJob } from "./my-jobs";
import { renderStoryJobLink, storyNow, trackedJobs } from "./tracked-jobs.fixture";

const myJobs: MyJob[] = trackedJobs.map((job) => ({
  ...job,
  createdAt: job.updatedAt,
  isWaiting: false,
  requestKey: null,
  subtitle: [job.kind, job.projectName].join(" · "),
  needsAnswer: job.id === "job-101",
  isFromTms: false,
}));

/** One request in two languages, which share a row. */
const relatedJobs: MyJob[] = ["fr-FR", "es-ES"].map((locale) => ({
  ...myJobs[1]!,
  id: `job-106-${locale}`,
  name: "Checkout strings",
  locales: [locale],
  requestKey: "checkout",
}));

const meta = {
  title: "Packages/Jobs/Tracking jobs/My Jobs",
  component: MyJobs,
  tags: ["autodocs"],
  args: {
    assignedJobs: [...myJobs, ...relatedJobs],
    availableJobs: [],
    createdJobs: [],
    hasFilters: false,
    isAssignedLoading: false,
    isCreatedLoading: false,
    now: storyNow,
    renderError: () => "Couldn't load your jobs",
    renderJobLink: renderStoryJobLink,
    showCreatedTab: true,
  },
} satisfies Meta<typeof MyJobs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The reader's jobs by what they ask for. Jobs of one request share a row that opens. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Checkout strings/ }));
    await expect(canvas.getByRole("link", { name: /French/ })).toBeVisible();
  },
};

/** Tasks nobody has yet that the reader may claim come first. */
export const WithAvailableJobs: Story = { args: { availableJobs: [myJobs[4]!] } };

/** Only the Assigned list, for a vendor. */
export const AssignedOnly: Story = { args: { showCreatedTab: false } };

export const Loading: Story = {
  args: { assignedJobs: [], isAssignedLoading: true, isCreatedLoading: true },
};

export const Empty: Story = { args: { assignedJobs: [] } };
