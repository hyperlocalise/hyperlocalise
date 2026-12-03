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
import { describe, expect, it } from "vite-plus/test";

import {
  JOB_DUE_SOON_WINDOW_MS,
  decideJobChangeNotification,
  decideJobDueReminder,
  isJobChangeEventSilent,
  jobNotificationTitle,
  type JobNotificationSnapshot,
} from "./job-notifications";

const job: JobNotificationSnapshot = {
  id: "job_1",
  organizationId: "org_1",
  projectId: "project_1",
  kind: "proofread",
  status: "queued",
  ownerUserId: "owner",
  createdByUserId: "manager",
  assigneeType: "user",
  dueAt: null,
  inputPayload: { targetLocales: ["fr-FR", "de-DE"] },
};

const event = { id: "event_1", fromStatus: null, toStatus: "queued" as const };

describe("decideJobChangeNotification", () => {
  it("tells the new owner when someone else assigns them a task", () => {
    expect(decideJobChangeNotification({ ...event, type: "job.created" }, job)).toEqual({
      type: "job_assigned",
      recipientUserId: "owner",
      actorUserId: "manager",
      dedupeKey: "job_assigned:job_1:owner:event_1",
    });
    expect(
      decideJobChangeNotification({ ...event, type: "job.assignee_changed" }, job),
    ).toMatchObject({ type: "job_assigned", recipientUserId: "owner", actorUserId: null });
  });

  it("stays quiet for self-made, agent, finished and workspace-level jobs", () => {
    const created = { ...event, type: "job.created" as const };
    expect(decideJobChangeNotification(created, { ...job, createdByUserId: "owner" })).toBeNull();
    expect(decideJobChangeNotification(created, { ...job, assigneeType: "agent" })).toBeNull();
    expect(decideJobChangeNotification(created, { ...job, status: "succeeded" })).toBeNull();
    expect(decideJobChangeNotification(created, { ...job, projectId: null })).toBeNull();
    expect(decideJobChangeNotification(created, { ...job, ownerUserId: null })).toBeNull();
    expect(decideJobChangeNotification({ ...event, type: "job.details_changed" }, job)).toBeNull();
  });

  it("does not tell someone about a task they assigned to themselves", () => {
    expect(
      decideJobChangeNotification(
        { ...event, type: "job.assignee_changed", actorUserId: "owner" },
        job,
      ),
    ).toBeNull();
    expect(
      decideJobChangeNotification(
        { ...event, type: "job.assignee_changed", actorUserId: "manager" },
        job,
      ),
    ).toMatchObject({ type: "job_assigned", actorUserId: "manager" });
  });

  it("tells the owner when the task reaches review", () => {
    const reviewing = { ...job, status: "waiting_for_review" };
    expect(
      decideJobChangeNotification(
        {
          id: "event_2",
          type: "job.status_changed",
          fromStatus: "running",
          toStatus: "waiting_for_review",
        },
        reviewing,
      ),
    ).toEqual({
      type: "job_ready_for_review",
      recipientUserId: "owner",
      actorUserId: null,
      dedupeKey: "job_ready_for_review:job_1:event_2",
    });
    // A change already overtaken (the task moved on) tells nobody.
    expect(
      decideJobChangeNotification(
        {
          id: "event_2",
          type: "job.status_changed",
          fromStatus: "running",
          toStatus: "waiting_for_review",
        },
        { ...job, status: "succeeded" },
      ),
    ).toBeNull();
  });
});

describe("decideJobDueReminder", () => {
  const now = new Date("2026-12-04T10:00:00Z");

  it("reminds before the due date and again once it passes, once per due date", () => {
    const soon = new Date(now.getTime() + 60 * 60 * 1000);
    expect(decideJobDueReminder({ id: "job_1", dueAt: soon }, now)).toEqual({
      type: "job_due_soon",
      dedupeKey: `job_due_soon:job_1:${soon.getTime()}`,
    });
    const past = new Date(now.getTime() - 60 * 60 * 1000);
    expect(decideJobDueReminder({ id: "job_1", dueAt: past }, now)).toEqual({
      type: "job_overdue",
      dedupeKey: `job_overdue:job_1:${past.getTime()}`,
    });
  });

  it("ignores tasks due later, long overdue, or without a due date", () => {
    expect(decideJobDueReminder({ id: "job_1", dueAt: null }, now)).toBeNull();
    expect(
      decideJobDueReminder(
        { id: "job_1", dueAt: new Date(now.getTime() + JOB_DUE_SOON_WINDOW_MS + 1000) },
        now,
      ),
    ).toBeNull();
    expect(
      decideJobDueReminder(
        { id: "job_1", dueAt: new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000) },
        now,
      ),
    ).toBeNull();
  });
});

describe("jobNotificationTitle", () => {
  it("uses the job title, or its kind and languages", () => {
    expect(
      jobNotificationTitle({
        kind: "proofread",
        inputPayload: { metadata: { title: " Launch " } },
      }),
    ).toBe("Launch");
    expect(jobNotificationTitle(job)).toBe("Proofread task · fr-FR, de-DE");
    expect(jobNotificationTitle({ kind: "asset_management", inputPayload: null })).toBe(
      "Asset management task",
    );
  });
});

describe("isJobChangeEventSilent", () => {
  it("skips the job lookup for events that can never notify", () => {
    expect(
      isJobChangeEventSilent({ type: "job.created", toStatus: "queued", assigneeType: "agent" }),
    ).toBe(true);
    expect(
      isJobChangeEventSilent({
        type: "job.status_changed",
        toStatus: "running",
        assigneeType: null,
      }),
    ).toBe(true);
    expect(
      isJobChangeEventSilent({
        type: "job.due_date_changed",
        toStatus: "queued",
        assigneeType: "user",
      }),
    ).toBe(true);
    expect(
      isJobChangeEventSilent({
        type: "job.assignee_changed",
        toStatus: "queued",
        assigneeType: "user",
      }),
    ).toBe(false);
    expect(
      isJobChangeEventSilent({
        type: "job.status_changed",
        toStatus: "waiting_for_review",
        assigneeType: null,
      }),
    ).toBe(false);
  });
});
