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
import { expect, userEvent, waitFor } from "storybook/test";

import { buildJobActivity } from "./job-activity";
import {
  failedThenRetriedJobEvents,
  inProgressJobEvents,
  jobEventsFixture,
  JOB_ACTIVITY_FIXTURE_START,
  partialFailureJobEvents,
  waitingToRetryJobEvents,
} from "./job-activity.fixture";
import { JobActivityView } from "./job-activity-view";

const NOW = JOB_ACTIVITY_FIXTURE_START + 5 * 60 * 1000;
const CREATED_AT = new Date(JOB_ACTIVITY_FIXTURE_START - 60 * 1000).toISOString();

const meta = {
  title: "Packages/Jobs/Following jobs/Activity",
  component: JobActivityView,
  parameters: {
    layout: "padded",
  },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  args: {
    items: [],
    createdAt: CREATED_AT,
    createdByName: "Minh Cung",
    resolveActorName: (userId) => (userId === "user-1" ? "Minh Cung" : null),
    renderJobLink: ({ jobId, children }) => (
      <a
        href={`/org/acme/projects/project_website/jobs/${jobId}`}
        className="underline underline-offset-4"
      >
        {children}
      </a>
    ),
    loadFailed: false,
    now: NOW,
  },
} satisfies Meta<typeof JobActivityView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Queued: Story = {};

export const Loading: Story = {
  args: { items: null },
};

export const InProgress: Story = {
  args: {
    items: buildJobActivity(inProgressJobEvents, { jobStatus: "running" }),
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("220 / 340")).toBeVisible());
    await waitFor(() => expect(canvas.getByText("80 reused")).toBeVisible());
    await userEvent.click(await canvas.findByRole("button", { name: /Show timeline/ }));
    await waitFor(() => expect(canvas.getByText("Found 340 strings in the file")).toBeVisible());
  },
};

export const WaitingToRetry: Story = {
  args: {
    items: buildJobActivity(waitingToRetryJobEvents, { jobStatus: "running" }),
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.getByText("The AI provider is busy. Attempt 2 of 3 starts in 7 minutes."),
      ).toBeVisible(),
    );
  },
};

export const PartialFailure: Story = {
  args: {
    items: buildJobActivity(partialFailureJobEvents, { jobStatus: "succeeded" }),
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Translated 2 of 3 languages.")).toBeVisible());
    await waitFor(() =>
      expect(
        canvas.getByRole("link", { name: "Remaining languages continue in a follow-up job" }),
      ).toBeVisible(),
    );
  },
};

export const FailedThenRetried: Story = {
  args: {
    items: buildJobActivity(failedThenRetriedJobEvents, { jobStatus: "running" }),
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByText("retried the job", { exact: false })).toBeVisible(),
    );
    await waitFor(() => expect(canvas.getByText("Failed")).toBeVisible());
  },
};

export const AllLocalesFailed: Story = {
  args: {
    items: buildJobActivity(
      jobEventsFixture([
        { type: "job_started", payload: { targetLocales: ["ko-KR"] } },
        { type: "context_ready", payload: { glossaryTermCount: 0 } },
        { type: "strings_extracted", payload: { stringCount: 106, localeCount: 1 } },
        { type: "locale_retrying", locale: "ko-KR", payload: {} },
        { type: "locale_failed", locale: "ko-KR", payload: {} },
        {
          type: "job_failed",
          payload: {
            code: "sandbox_timeout",
            failedLocales: ["ko-KR"],
            followUpJobId: "job_retry",
          },
        },
      ]),
      { jobStatus: "failed" },
    ),
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.getByText("Translation took too long and timed out. Retrying usually works."),
      ).toBeVisible(),
    );
    await waitFor(() => expect(canvas.getByText("Not translated")).toBeVisible());
    await waitFor(() =>
      expect(canvas.getByRole("link", { name: "Retried in a new job" })).toBeVisible(),
    );
    await expect(
      canvas.queryByRole("link", { name: "Remaining languages continue in a follow-up job" }),
    ).not.toBeInTheDocument();
  },
};

export const LoadFailed: Story = {
  args: { items: null, loadFailed: true },
};
