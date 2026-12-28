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

import { UndoResultNotice } from "@/packages/strings/undoing-changes/undo-result-notice";

import { buildJobActivity } from "./job-activity";
import {
  failedThenRetriedJobEvents,
  inProgressJobEvents,
  jobEventsFixture,
  JOB_ACTIVITY_FIXTURE_START,
  partialFailureJobEvents,
  waitingToRetryJobEvents,
} from "./job-activity.fixture";
import type { JobDetailChange, JobEventRecord } from "./job-event";
import { JobActivityView } from "./job-activity-view";
import { UndoJobButton } from "./undo-job-button";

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
    createdByUserId: "user-1",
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
    await waitFor(() => expect(canvas.getByText(/couldn't finish translating/)).toBeVisible());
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

const LINH = "user-2";
const at = (minutes: number) =>
  new Date(JOB_ACTIVITY_FIXTURE_START + minutes * 60 * 1000).toISOString();
const change = (id: string, minutes: number, payload: JobDetailChange): JobEventRecord => ({
  id,
  jobId: "job_1",
  workflowRunId: null,
  actorUserId: "user-1",
  type: "job_details_changed",
  locale: null,
  payload,
  createdAt: at(minutes),
});

/** Every change shows what it was, and rows from before that was saved say only what changed. */
export const FieldsChanged: Story = {
  args: {
    createdAt: at(-3 * 24 * 60),
    now: JOB_ACTIVITY_FIXTURE_START + 9 * 60 * 1000,
    names: { users: { [LINH]: "Linh Tran" }, teams: { "team-1": "German reviewers" } },
    items: buildJobActivity(
      [
        change("old", -2 * 24 * 60, { field: "due_date" }),
        change("team", -26 * 60, {
          field: "assignee",
          from: null,
          to: { kind: "audience", teamIds: ["team-1", "gone"] },
        }),
        change("due", -25 * 60, {
          field: "due_date",
          from: "2026-07-20T10:00:00Z",
          to: "2026-07-24T10:00:00Z",
        }),
        ...partialFailureJobEvents,
        change("description", 5, { field: "description" }),
        change("title", 6, {
          field: "title",
          from: "Website launch",
          to: "Website launch, second round",
        }),
        change("owner", 7, {
          field: "assignee",
          from: { kind: "audience", teamIds: ["team-1", "gone"] },
          to: { kind: "user", userId: LINH },
        }),
        change("nobody", 8, {
          field: "assignee",
          from: { kind: "user", userId: LINH },
          to: null,
        }),
      ],
      { jobStatus: "succeeded" },
    ),
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getAllByText("Linh Tran")).toHaveLength(2));
    await waitFor(() =>
      expect(canvas.getAllByText("German reviewers or Deleted team")).toHaveLength(2),
    );
    const rows = canvas.getAllByRole("listitem").map((row) => row.textContent ?? "");
    await expect(rows[0]).toContain("Minh Cung changed the assignee");
    await expect(rows.at(-1)).toContain("Minh Cung created the job");
  },
};

/** Someone edits the job while the agent works: the run stays on top. */
export const ChangedDuringARun: Story = {
  args: {
    items: buildJobActivity(
      [
        ...inProgressJobEvents,
        change("due", 4, { field: "due_date", from: null, to: "2026-07-24T10:00:00Z" }),
      ],
      { jobStatus: "running" },
    ),
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText(/is translating/)).toBeVisible());
    const [first] = canvas.getAllByRole("listitem");
    await expect(first).toHaveTextContent("is translating");
  },
};

/** From the job's menu, one language can be undone. The rest of the job stays. */
export const OneLanguageUndone: Story = {
  args: {
    now: JOB_ACTIVITY_FIXTURE_START + 9 * 60 * 1000,
    items: buildJobActivity(
      [
        ...partialFailureJobEvents,
        {
          id: "undone",
          jobId: "job_fixture",
          workflowRunId: null,
          actorUserId: "user-1",
          type: "job_undone",
          locale: "fr-FR",
          payload: { restoredCount: 338, skippedCount: 2 },
          createdAt: at(8),
        },
      ],
      { jobStatus: "succeeded" },
    ),
    undo: {
      action: (
        <UndoJobButton
          job={{ translationCount: 1000, undoableCount: 1000, tooLarge: true }}
          onUndo={() => {}}
          onUndoLarge={() => {}}
        />
      ),
      notice: null,
    },
  },
};

/** The last run has the Undo. Undoing is a row of its own, and the run says what was left alone. */
export const Undone: Story = {
  args: {
    now: JOB_ACTIVITY_FIXTURE_START + 9 * 60 * 1000,
    items: buildJobActivity(
      [
        ...partialFailureJobEvents,
        {
          id: "undone",
          jobId: "job_fixture",
          workflowRunId: null,
          actorUserId: "user-1",
          type: "job_undone",
          locale: null,
          payload: { restoredCount: 337, skippedCount: 3 },
          createdAt: at(8),
        },
      ],
      { jobStatus: "succeeded" },
    ),
    undo: {
      action: null,
      notice: (
        <UndoResultNotice
          result={{
            title: "337 translations went back",
            reasons: ["3 translations were left as they are"],
          }}
          skippedCount={3}
          skippedStrings={[
            {
              externalStringId: "s1",
              key: "checkout.title",
              sourceText: "Checkout",
              targetLocale: "fr-FR",
              reason: "changed",
            },
            {
              externalStringId: "s2",
              key: "cart.total",
              sourceText: "Total: {amount}",
              targetLocale: "fr-FR",
              reason: "locked",
            },
            {
              externalStringId: "s3",
              key: "checkout.pay",
              sourceText: "Pay now",
              targetLocale: "de-DE",
              reason: "changed",
            },
          ]}
          onDismiss={() => {}}
        />
      ),
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("337 went back")).toBeVisible());
    const [first] = canvas.getAllByRole("listitem");
    await expect(first).toHaveTextContent("Minh Cung undid the job's translations");
  },
};

/** Before: the button is on the last run. */
export const CanBeUndone: Story = {
  args: {
    items: buildJobActivity(partialFailureJobEvents, { jobStatus: "succeeded" }),
    undo: {
      action: (
        <UndoJobButton
          job={{ translationCount: 340, undoableCount: 337, tooLarge: false }}
          onUndo={() => {}}
        />
      ),
      notice: null,
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Undo 337 translations" })).toBeVisible(),
    );
  },
};

export const LoadFailed: Story = {
  args: { items: null, loadFailed: true },
};
