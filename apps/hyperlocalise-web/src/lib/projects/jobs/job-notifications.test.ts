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
  decideUnclaimedTaskReminder,
  isJobChangeEventSilent,
  isTaskNewlyAvailable,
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

  it("tells nobody when the owner is taken off, even if the task already went to someone else", () => {
    // An `auto` task given back by "giver" and handed to "owner": the release event must not
    // tell the new owner that the giver assigned it to them.
    expect(
      decideJobChangeNotification(
        { ...event, type: "job.assignee_changed", actorUserId: "giver", assigneeType: null },
        job,
      ),
    ).toBeNull();
    expect(
      decideJobChangeNotification(
        { ...event, id: "event_2", type: "job.assignee_changed", assigneeType: "user" },
        job,
      ),
    ).toMatchObject({ type: "job_assigned", recipientUserId: "owner", actorUserId: null });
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
    // A task that waited for an earlier one opens from queued: its owner can start.
    expect(
      decideJobChangeNotification(
        {
          id: "event_3",
          type: "job.status_changed",
          fromStatus: "queued",
          toStatus: "waiting_for_review",
        },
        { ...reviewing, afterJobId: "job_0" },
      ),
    ).toEqual({
      type: "job_opened",
      recipientUserId: "owner",
      actorUserId: null,
      dedupeKey: "job_opened:job_1:event_3",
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

  it("tells nobody when a send back opens a done task again", () => {
    // The owner already has the `sent_back` notification about the string.
    expect(
      decideJobChangeNotification(
        {
          id: "event_4",
          type: "job.status_changed",
          fromStatus: "succeeded",
          toStatus: "waiting_for_review",
          actorUserId: "reviewer",
        },
        { ...job, status: "waiting_for_review", afterJobId: "job_0" },
      ),
    ).toBeNull();
  });

  describe("when a task for people ends", () => {
    const ended = (toStatus: "succeeded" | "cancelled", actorUserId: string | null) => ({
      id: "event_9",
      type: "job.status_changed" as const,
      fromStatus: "waiting_for_review" as const,
      toStatus,
      actorUserId,
    });
    const proofread = { ...job, inputPayload: { metadata: { workflowTaskStep: "proofread" } } };

    it("tells the maker a task was marked done, but not the owner who did it", () => {
      expect(
        decideJobChangeNotification(ended("succeeded", "owner"), {
          ...proofread,
          status: "succeeded",
        }),
      ).toEqual({
        type: "job_completed",
        recipientUserIds: ["manager"],
        tellLocalizationManagers: false,
        actorUserId: "owner",
        dedupeKey: "job_completed:job_1:event_9",
      });
    });

    it("tells the maker and the owner a task was cancelled, but not the person who cancelled it", () => {
      expect(
        decideJobChangeNotification(ended("cancelled", "admin"), {
          ...proofread,
          status: "cancelled",
        }),
      ).toEqual({
        type: "job_cancelled",
        recipientUserIds: ["manager", "owner"],
        tellLocalizationManagers: false,
        actorUserId: "admin",
        dedupeKey: "job_cancelled:job_1:event_9",
      });
      expect(
        decideJobChangeNotification(ended("cancelled", "manager"), {
          ...proofread,
          status: "cancelled",
        }),
      ).toMatchObject({ type: "job_cancelled", recipientUserIds: ["owner"] });
    });

    it("prefers the workflow author read as maker, and falls back to localization managers", () => {
      expect(
        decideJobChangeNotification(ended("succeeded", "owner"), {
          ...proofread,
          status: "succeeded",
          createdByUserId: null,
          makerUserId: "author",
        }),
      ).toMatchObject({ recipientUserIds: ["author"], tellLocalizationManagers: false });
      expect(
        decideJobChangeNotification(ended("succeeded", "owner"), {
          ...proofread,
          status: "succeeded",
          createdByUserId: null,
          makerUserId: null,
        }),
      ).toMatchObject({ recipientUserIds: [], tellLocalizationManagers: true });
    });

    it("tells nobody when the maker ended their own task and nobody else is waiting", () => {
      expect(
        decideJobChangeNotification(ended("succeeded", "manager"), {
          ...proofread,
          status: "succeeded",
        }),
      ).toBeNull();
      expect(
        decideJobChangeNotification(ended("cancelled", "manager"), {
          ...proofread,
          status: "cancelled",
          ownerUserId: "manager",
        }),
      ).toBeNull();
    });

    it("stays quiet for AI jobs, agent tasks, workspace jobs and overtaken changes", () => {
      expect(
        decideJobChangeNotification(ended("succeeded", null), {
          ...job,
          kind: "translation",
          status: "succeeded",
          inputPayload: {},
        }),
      ).toBeNull();
      expect(
        decideJobChangeNotification(ended("cancelled", "admin"), {
          ...proofread,
          status: "cancelled",
          assigneeType: "agent",
        }),
      ).toBeNull();
      expect(
        decideJobChangeNotification(ended("cancelled", "admin"), {
          ...proofread,
          status: "cancelled",
          projectId: null,
        }),
      ).toBeNull();
      expect(
        decideJobChangeNotification(ended("cancelled", "admin"), {
          ...proofread,
          status: "succeeded",
        }),
      ).toBeNull();
      // A translate task for people is a translation job with its step stored.
      expect(
        decideJobChangeNotification(ended("succeeded", "owner"), {
          ...job,
          kind: "translation",
          status: "succeeded",
          inputPayload: { metadata: { workflowTaskStep: "translate" } },
        }),
      ).toMatchObject({ type: "job_completed" });
    });
  });
});

describe("a quality check of a finished task", () => {
  const check = { ...job, kind: "review", assigneeType: "user" as const };
  const moved = (fromStatus: "succeeded" | "waiting_for_review") => ({
    ...event,
    type: "job.status_changed" as const,
    fromStatus,
    toStatus: fromStatus === "succeeded" ? ("waiting_for_review" as const) : ("succeeded" as const),
    actorUserId: fromStatus === "succeeded" ? "manager" : "owner",
  });

  it("tells whoever started it that the reviewer finished", () => {
    expect(
      decideJobChangeNotification(moved("waiting_for_review"), { ...check, status: "succeeded" }),
    ).toMatchObject({ type: "job_completed", recipientUserIds: ["manager"] });
  });

  it("tells the reviewer when strings were added to a finished check", () => {
    expect(
      decideJobChangeNotification(moved("succeeded"), { ...check, status: "waiting_for_review" }),
    ).toMatchObject({ type: "job_ready_for_review", recipientUserId: "owner" });
  });

  it("gives the task back to its translator when the check sent it back", () => {
    const reopened = { ...job, status: "waiting_for_review" };
    expect(
      decideJobChangeNotification(moved("succeeded"), { ...reopened, sentBackByCheck: true }),
    ).toMatchObject({
      type: "job_assigned",
      recipientUserId: "owner",
      actorUserId: "manager",
    });
    expect(decideJobChangeNotification(moved("succeeded"), reopened)).toBeNull();
  });
});

describe("a mark as urgent", () => {
  const changed = { ...event, type: "job.urgency_changed" as const, actorUserId: "manager" };
  const urgent = { ...job, isUrgent: true };

  it("tells the owner of an open task that it, or a file in it, is urgent", () => {
    for (const marked of [urgent, { ...job, urgentSourceFileIds: ["file-1"] }]) {
      expect(decideJobChangeNotification(changed, marked)).toEqual({
        type: "job_marked_urgent",
        recipientUserId: "owner",
        actorUserId: "manager",
        dedupeKey: "job_marked_urgent:job_1:event_1",
      });
    }
  });

  it("stays quiet when nothing is urgent any more, and for the owner's own mark", () => {
    expect(decideJobChangeNotification(changed, job)).toBeNull();
    expect(decideJobChangeNotification({ ...changed, actorUserId: "owner" }, urgent)).toBeNull();
    expect(decideJobChangeNotification(changed, { ...urgent, status: "succeeded" })).toBeNull();
    expect(decideJobChangeNotification(changed, { ...urgent, ownerUserId: null })).toBeNull();
  });
});

describe("a new due date", () => {
  const changed = { ...event, type: "job.due_date_changed" as const };

  it("tells the owner of an open task, unless they changed it themselves", () => {
    expect(decideJobChangeNotification({ ...changed, actorUserId: "manager" }, job)).toEqual({
      type: "job_due_changed",
      recipientUserId: "owner",
      actorUserId: "manager",
      dedupeKey: "job_due_changed:job_1:event_1",
    });
    expect(decideJobChangeNotification({ ...changed, actorUserId: "owner" }, job)).toBeNull();
  });

  it("stays quiet for finished tasks, tasks without an owner and AI jobs", () => {
    for (const quiet of [
      { ...job, status: "succeeded" },
      { ...job, ownerUserId: null },
      { ...job, kind: "translation" },
    ]) {
      expect(decideJobChangeNotification({ ...changed, actorUserId: null }, quiet)).toBeNull();
    }
  });
});

describe("a failed job", () => {
  const failed = {
    ...event,
    type: "job.status_changed" as const,
    fromStatus: "running" as const,
    toStatus: "failed" as const,
    actorUserId: null,
  };
  const aiJob = { ...job, kind: "translation", status: "failed", ownerUserId: null };

  it("tells whoever started it, or the author of the workflow that did", () => {
    expect(decideJobChangeNotification(failed, aiJob)).toMatchObject({
      type: "job_failed",
      recipientUserIds: ["manager"],
      dedupeKey: "job_failed:job_1:event_1",
    });
    expect(decideJobChangeNotification(failed, { ...aiJob, makerUserId: "author" })).toMatchObject({
      recipientUserIds: ["author"],
    });
  });

  it("tells nobody when it runs again already, or nobody is known to have started it", () => {
    expect(decideJobChangeNotification(failed, { ...aiJob, status: "running" })).toBeNull();
    expect(decideJobChangeNotification(failed, { ...aiJob, makerUserId: null })).toBeNull();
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
    ).toBe(false);
    expect(
      isJobChangeEventSilent({
        type: "job.details_changed",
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
    for (const toStatus of ["succeeded", "cancelled"] as const) {
      expect(
        isJobChangeEventSilent({ type: "job.status_changed", toStatus, assigneeType: "user" }),
      ).toBe(false);
    }
    expect(
      isJobChangeEventSilent({
        type: "job.status_changed",
        toStatus: "failed",
        assigneeType: null,
      }),
    ).toBe(false);
  });
});

describe("isTaskNewlyAvailable", () => {
  const unclaimed = {
    projectId: "project_1",
    ownerUserId: null,
    status: "waiting_for_review",
    assignmentMode: "claim" as const,
  };

  it("announces an unclaimed task when it is made open, opens, or is given back", () => {
    expect(
      isTaskNewlyAvailable(
        { type: "job.created", fromStatus: null, toStatus: "waiting_for_review" },
        unclaimed,
      ),
    ).toBe(true);
    expect(
      isTaskNewlyAvailable(
        { type: "job.status_changed", fromStatus: "queued", toStatus: "waiting_for_review" },
        unclaimed,
      ),
    ).toBe(true);
    expect(
      isTaskNewlyAvailable(
        {
          type: "job.assignee_changed",
          fromStatus: "waiting_for_review",
          toStatus: "waiting_for_review",
        },
        unclaimed,
      ),
    ).toBe(true);
  });

  it("stays quiet for a waiting, claimed or ordinary task", () => {
    const created = { type: "job.created" as const, fromStatus: null, toStatus: "queued" as const };
    expect(isTaskNewlyAvailable(created, { ...unclaimed, status: "queued" })).toBe(false);
    expect(isTaskNewlyAvailable(created, { ...unclaimed, ownerUserId: "ana" })).toBe(false);
    expect(isTaskNewlyAvailable(created, { ...unclaimed, assignmentMode: "direct" })).toBe(false);
    expect(isTaskNewlyAvailable(created, { ...unclaimed, projectId: null })).toBe(false);
  });
});

describe("decideUnclaimedTaskReminder", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  const hours = (count: number) => count * 60 * 60 * 1000;

  it("tells once the claim window passes, and once per due date when it is due soon", () => {
    expect(
      decideUnclaimedTaskReminder(
        {
          id: "job_1",
          dueAt: null,
          claimWithinHours: 4,
          openedAt: new Date(now.getTime() - hours(5)),
        },
        now,
      ),
    ).toEqual({ reason: "claim_window", dedupeKey: "job_unclaimed:window:job_1" });
    const dueAt = new Date(now.getTime() + hours(6));
    expect(
      decideUnclaimedTaskReminder(
        { id: "job_1", dueAt, claimWithinHours: null, openedAt: now },
        now,
      ),
    ).toEqual({ reason: "due_soon", dedupeKey: `job_unclaimed:due:job_1:${dueAt.getTime()}` });
  });

  it("skips a reason already reminded and moves on to the other", () => {
    const dueAt = new Date(now.getTime() + hours(6));
    const openedAt = new Date(now.getTime() - hours(5));
    expect(
      decideUnclaimedTaskReminder(
        { id: "job_1", dueAt, claimWithinHours: 4, openedAt, dueReminderSent: true },
        now,
      ),
    ).toEqual({ reason: "claim_window", dedupeKey: "job_unclaimed:window:job_1" });
    expect(
      decideUnclaimedTaskReminder(
        {
          id: "job_1",
          dueAt,
          claimWithinHours: 4,
          openedAt,
          dueReminderSent: true,
          claimWindowReminderSent: true,
        },
        now,
      ),
    ).toBeNull();
  });

  it("waits while the window is open and the due date is far", () => {
    expect(
      decideUnclaimedTaskReminder(
        {
          id: "job_1",
          dueAt: new Date(now.getTime() + JOB_DUE_SOON_WINDOW_MS + hours(1)),
          claimWithinHours: 4,
          openedAt: new Date(now.getTime() - hours(1)),
        },
        now,
      ),
    ).toBeNull();
  });
});
