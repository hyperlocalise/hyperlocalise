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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr, isOk } from "@/lib/primitives/result/results";

const activity = vi.hoisted(() => ({
  events: [] as Array<{ eventType: string; payload: Record<string, unknown> }>,
}));
vi.mock("@/lib/activity-log/activity-log-writer", () => ({
  enqueueActivityLogEvent: vi.fn(async (event: (typeof activity.events)[number]) => {
    activity.events.push(event);
    return { ok: true, value: {} };
  }),
  enqueueActivityLogEvents: vi.fn(async (events: typeof activity.events) => {
    activity.events.push(...events);
    return { ok: true, value: [] };
  }),
}));

import { dispatchJobChangeEvents } from "@/lib/job-change-events/job-change-event-pump";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";

import { autoAssignTask, releaseTaskAndReassign } from "./auto-assign-task";
import {
  notifyForJobChangeEvent,
  runJobDueReminderSweep,
  runUnclaimedTaskSweep,
} from "./job-notifications";
import { updateNativeJob } from "./update-native-job";
import { openWaitingTasks } from "./waiting-task";

import {
  availableTaskWhere,
  claimTask,
  findAvailableTask,
  listEligibleTaskOwnerIds,
  memberCoversTaskLocales,
  releaseTask,
  replaceTaskAudience,
  setTaskAudience,
  validateTaskAudience,
  type TaskAudienceEntryInput,
} from "./task-audience";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  activity.events.length = 0;
  await fixture.cleanup();
});

type Role = "admin" | "localization_manager" | "reviewer" | "translator" | "member";

async function setup() {
  const { identity, organization, project, user } = await fixture.createStoredProjectFixture();
  const workosIds = new Map<string, string>();
  async function member(role: Role) {
    const created = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(identity.organization, role),
    );
    workosIds.set(created.user.id, created.user.workosUserId);
    return created.user.id;
  }
  async function team(memberIds: string[]) {
    const [created] = await db
      .insert(schema.teams)
      .values({ organizationId: organization.id, slug: `team-${randomUUID()}`, name: "French" })
      .returning({ id: schema.teams.id });
    for (const userId of memberIds) {
      await db.insert(schema.teamMemberships).values({ teamId: created!.id, userId });
    }
    return created!.id;
  }
  async function task(
    entries: TaskAudienceEntryInput[],
    values: Partial<typeof schema.jobs.$inferInsert> = {},
  ) {
    const [created] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "proofread",
        status: "waiting_for_review",
        assignmentMode: "claim",
        inputPayload: { sourceFileId: "file_1", metadata: { workflowTaskStep: "proofread" } },
        ...values,
      })
      .returning({ id: schema.jobs.id });
    await replaceTaskAudience(db, { organizationId: organization.id, jobId: created!.id, entries });
    return created!.id;
  }
  async function ownerOf(jobId: string) {
    const [row] = await db
      .select({ ownerUserId: schema.jobs.ownerUserId, assigneeType: schema.jobs.assigneeType })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, jobId));
    return row;
  }
  async function changeEvents(jobId: string) {
    return db
      .select({
        type: schema.jobChangeEvents.type,
        actorUserId: schema.jobChangeEvents.actorUserId,
      })
      .from(schema.jobChangeEvents)
      .where(
        and(
          eq(schema.jobChangeEvents.jobId, jobId),
          eq(schema.jobChangeEvents.type, "job.assignee_changed"),
        ),
      );
  }
  async function noticesFor(jobId: string) {
    return db
      .select({
        type: schema.issueNotifications.type,
        recipientUserId: schema.issueNotifications.recipientUserId,
      })
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.jobId, jobId))
      .orderBy(schema.issueNotifications.recipientUserId);
  }
  return {
    organizationId: organization.id,
    projectId: project.id,
    creatorId: user.id,
    member,
    workosIdOf: (userId: string) => workosIds.get(userId)!,
    team,
    task,
    ownerOf,
    changeEvents,
    noticesFor,
  };
}

describe("task audiences", () => {
  it("lets anyone in a team in the audience claim the task, and only the first wins", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben]) }]);

    expect(await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).toEqual(
      [ana, ben].toSorted(),
    );

    const [first, second] = await Promise.all([
      claimTask({ organizationId: t.organizationId, jobId, userId: ana }),
      claimTask({ organizationId: t.organizationId, jobId, userId: ben }),
    ]);
    const winners = [first, second].filter(isOk);
    expect(winners).toHaveLength(1);
    const loser = [first, second].find(isErr);
    expect(loser && isErr(loser) && loser.error).toEqual({ code: "task_already_claimed" });

    const owner = await t.ownerOf(jobId);
    expect([ana, ben]).toContain(owner?.ownerUserId);
    expect(owner?.assigneeType).toBe("user");
    // The owner change is recorded, so Job changed workflows and notices see it.
    expect(await t.changeEvents(jobId)).toEqual([
      { type: "job.assignee_changed", actorUserId: owner?.ownerUserId },
    ]);
  });

  it("narrows an entry to the roles it names", async () => {
    const t = await setup();
    const reviewer = await t.member("reviewer");
    const translator = await t.member("translator");
    const jobId = await t.task([
      { kind: "team", teamId: await t.team([reviewer, translator]), roles: ["reviewer"] },
    ]);

    const refused = await claimTask({
      organizationId: t.organizationId,
      jobId,
      userId: translator,
    });
    expect(isErr(refused) && refused.error).toEqual({ code: "not_in_task_audience" });
    expect(
      isOk(await claimTask({ organizationId: t.organizationId, jobId, userId: reviewer })),
    ).toBe(true);
  });

  it("never gives the task to someone left out, someone who only reads, or an outsider", async () => {
    const t = await setup();
    const left = await t.member("reviewer");
    const reader = await t.member("member");
    const outsider = await t.member("reviewer");
    const jobId = await t.task(
      [
        { kind: "user", userId: left },
        { kind: "user", userId: reader },
      ],
      { excludedUserIds: [left] },
    );

    expect(await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).toEqual([]);
    for (const userId of [left, reader]) {
      const result = await claimTask({ organizationId: t.organizationId, jobId, userId });
      expect(isErr(result) && result.error).toEqual({ code: "not_in_task_audience" });
    }
    const result = await claimTask({ organizationId: t.organizationId, jobId, userId: outsider });
    expect(isErr(result) && result.error).toEqual({ code: "not_in_task_audience" });
  });

  it("lets a waiting task be claimed, but not a finished one or one with a named owner", async () => {
    const t = await setup();
    const ana = await t.member("translator");
    const waiting = await t.task([{ kind: "user", userId: ana }], {
      status: "queued",
      afterJobId: await t.task([], { assignmentMode: "direct" }),
    });
    expect(
      isOk(await claimTask({ organizationId: t.organizationId, jobId: waiting, userId: ana })),
    ).toBe(true);

    const finished = await t.task([{ kind: "user", userId: ana }], { status: "succeeded" });
    const direct = await t.task([{ kind: "user", userId: ana }], { assignmentMode: "direct" });
    for (const jobId of [finished, direct]) {
      const result = await claimTask({ organizationId: t.organizationId, jobId, userId: ana });
      expect(isErr(result) && result.error).toEqual({ code: "job_action_unavailable" });
    }
  });

  it("lists available tasks and gives a claimed task back to the audience", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben]) }]);

    const available = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(availableTaskWhere({ organizationId: t.organizationId, userId: ben }));
    expect(available.map((row) => row.id)).toEqual([jobId]);

    await claimTask({ organizationId: t.organizationId, jobId, userId: ana });
    expect(await findAvailableTask({ organizationId: t.organizationId, userId: ben, jobId })).toBe(
      null,
    );

    // Only the owner gives it back.
    const notOwner = await releaseTask({ organizationId: t.organizationId, jobId, userId: ben });
    expect(isErr(notOwner) && notOwner.error).toEqual({ code: "job_not_found" });
    expect(isOk(await releaseTask({ organizationId: t.organizationId, jobId, userId: ana }))).toBe(
      true,
    );
    expect(await t.ownerOf(jobId)).toEqual({ ownerUserId: null, assigneeType: null });
    expect(
      await findAvailableTask({ organizationId: t.organizationId, userId: ben, jobId }),
    ).toEqual({
      jobId,
      projectId: expect.any(String),
    });
  });

  it("does not offer a task again to someone who declined it, until its audience changes", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const entries = [
      { kind: "user" as const, userId: ana },
      { kind: "user" as const, userId: ben },
    ];
    const jobId = await t.task(entries);
    await db
      .insert(schema.jobTaskAnswers)
      .values({ jobId, userId: ana, organizationId: t.organizationId, answer: "declined" });
    const task = { organizationId: t.organizationId, jobId };

    expect(await listEligibleTaskOwnerIds(task)).toEqual([ben]);
    expect(await findAvailableTask({ ...task, userId: ana })).toBe(null);
    const refused = await claimTask({ ...task, userId: ana });
    expect(isErr(refused) && refused.error).toEqual({ code: "not_in_task_audience" });

    await replaceTaskAudience(db, { ...task, entries });
    expect(await listEligibleTaskOwnerIds(task)).toEqual([ana, ben].toSorted());
    expect(isOk(await claimTask({ ...task, userId: ana }))).toBe(true);
  });

  it("counts a claim as a yes, and forgets it once the task is given back", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const jobId = await t.task([{ kind: "user", userId: ana }]);
    const task = { organizationId: t.organizationId, jobId, userId: ana };
    const answers = () =>
      db
        .select({ userId: schema.jobTaskAnswers.userId, answer: schema.jobTaskAnswers.answer })
        .from(schema.jobTaskAnswers)
        .where(eq(schema.jobTaskAnswers.jobId, jobId));

    await claimTask(task);
    expect(await answers()).toEqual([{ userId: ana, answer: "accepted" }]);
    await releaseTask(task);
    expect(await answers()).toEqual([]);
  });

  it("checks an audience against the workspace", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ok = await validateTaskAudience({
      organizationId: t.organizationId,
      entries: [
        { kind: "user", userId: ana, roles: [] },
        { kind: "user", userId: ana },
      ],
    });
    expect(isOk(ok) && ok.value).toEqual([{ kind: "user", userId: ana, roles: null }]);

    const stranger = await validateTaskAudience({
      organizationId: t.organizationId,
      entries: [{ kind: "team", teamId: randomUUID() }],
    });
    expect(isErr(stranger) && stranger.error.code).toBe("invalid_task_audience");
    const empty = await validateTaskAudience({ organizationId: t.organizationId, entries: [] });
    expect(isErr(empty)).toBe(true);
  });

  it("tells everyone who may claim an open task, but not who gave it back", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben]) }]);
    const event = {
      id: randomUUID(),
      organizationId: t.organizationId,
      jobId,
      projectId: t.projectId,
      kind: "proofread" as const,
      type: "job.assignee_changed" as const,
      fromStatus: "waiting_for_review" as const,
      toStatus: "waiting_for_review" as const,
      assigneeType: null,
      actorUserId: ana,
      occurredAt: new Date(),
    };

    expect(await notifyForJobChangeEvent(event)).toHaveLength(1);
    expect(await t.noticesFor(jobId)).toEqual([{ type: "job_available", recipientUserId: ben }]);
  });

  it("tells people once about a task claimed and given back before its changes were handled", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben]) }]);
    for (const ownerUserId of [ana, null]) {
      await updateJobs(db, {
        set: { ownerUserId, assigneeType: ownerUserId ? "user" : null },
        where: eq(schema.jobs.id, jobId),
        actorUserId: ana,
      });
    }

    const events = await db
      .select()
      .from(schema.jobChangeEvents)
      .where(eq(schema.jobChangeEvents.jobId, jobId))
      .orderBy(schema.jobChangeEvents.occurredAt);
    expect(events.map((event) => event.type)).toEqual([
      "job.assignee_changed",
      "job.assignee_changed",
    ]);
    for (const event of events) {
      await notifyForJobChangeEvent(event);
    }

    expect(await t.noticesFor(jobId)).toEqual([{ type: "job_available", recipientUserId: ben }]);
  });

  it("still tells people about a task claimed and given back within one millisecond", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben]) }]);
    // PostgreSQL tells these apart; a JavaScript date reads both as .123.
    for (const [ownerUserId, occurredAt] of [
      [ana, "2026-12-22T00:00:00.123100Z"],
      [null, "2026-12-22T00:00:00.123900Z"],
    ] as const) {
      await updateJobs(db, {
        set: { ownerUserId, assigneeType: ownerUserId ? "user" : null },
        where: eq(schema.jobs.id, jobId),
        actorUserId: ana,
      });
      await db
        .update(schema.jobChangeEvents)
        .set({ occurredAt: sql`${occurredAt}::timestamptz` })
        .where(
          and(
            eq(schema.jobChangeEvents.jobId, jobId),
            ownerUserId
              ? eq(schema.jobChangeEvents.assigneeType, "user")
              : sql`${schema.jobChangeEvents.assigneeType} is null`,
          ),
        );
    }

    const events = await db
      .select()
      .from(schema.jobChangeEvents)
      .where(eq(schema.jobChangeEvents.jobId, jobId))
      .orderBy(schema.jobChangeEvents.occurredAt);
    expect(events.map((event) => event.assigneeType)).toEqual(["user", null]);
    expect(events[0]!.occurredAt).toEqual(events[1]!.occurredAt);
    for (const event of events) {
      await notifyForJobChangeEvent(event);
    }

    expect(await t.noticesFor(jobId)).toEqual([{ type: "job_available", recipientUserId: ben }]);
  });

  it("lets only people who can work in the project claim a translate task with no file", async () => {
    const t = await setup();
    const inTeam = await t.member("translator");
    const granted = await t.member("translator");
    const viewer = await t.member("translator");
    const outside = await t.member("translator");
    const vendor = await t.member("translator");
    const manager = await t.member("localization_manager");
    const projectTeam = await t.team([inTeam]);
    await db
      .update(schema.projects)
      .set({ teamId: projectTeam })
      .where(eq(schema.projects.id, t.projectId));
    await db.insert(schema.projectAccessGrants).values([
      { organizationId: t.organizationId, projectId: t.projectId, userId: granted },
      { organizationId: t.organizationId, projectId: t.projectId, userId: viewer, role: "viewer" },
    ]);
    const vendorTeam = await t.team([vendor]);
    await db.update(schema.teams).set({ isVendor: true }).where(eq(schema.teams.id, vendorTeam));
    const everyone = [inTeam, granted, viewer, outside, vendor, manager];
    const jobId = await t.task(
      everyone.map((userId) => ({ kind: "user" as const, userId })),
      {
        kind: "translation",
        assigneeType: "user",
        inputPayload: { metadata: { workflowTaskStep: "translate" } },
      },
    );

    expect(await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).toEqual(
      [inTeam, granted, manager].toSorted(),
    );
    for (const userId of [viewer, outside, vendor]) {
      const result = await claimTask({ organizationId: t.organizationId, jobId, userId });
      expect(isErr(result) && result.error).toEqual({ code: "not_in_task_audience" });
    }
    expect(
      isOk(await claimTask({ organizationId: t.organizationId, jobId, userId: granted })),
    ).toBe(true);
  });

  it("only offers a task to people whose project access covers its language", async () => {
    const t = await setup();
    const french = await t.member("reviewer");
    const everyLanguage = await t.member("reviewer");
    const noGrant = await t.member("reviewer");
    const viaTeam = await t.member("reviewer");
    const manager = await t.member("localization_manager");
    const frenchTeam = await t.team([viaTeam]);
    await db.insert(schema.projectAccessGrants).values([
      {
        organizationId: t.organizationId,
        projectId: t.projectId,
        userId: french,
        locales: ["FR_fr"],
      },
      { organizationId: t.organizationId, projectId: t.projectId, userId: everyLanguage },
      {
        organizationId: t.organizationId,
        projectId: t.projectId,
        teamId: frenchTeam,
        locales: ["fr-FR"],
      },
      // A manager sees every project: a narrow grant does not hold them back.
      {
        organizationId: t.organizationId,
        projectId: t.projectId,
        userId: manager,
        locales: ["fr-FR"],
      },
    ]);
    const everyone = [french, everyLanguage, noGrant, viaTeam, manager];
    const taskFor = (locale: string, values: Partial<typeof schema.jobs.$inferInsert> = {}) =>
      t.task(
        everyone.map((userId) => ({ kind: "user" as const, userId })),
        {
          inputPayload: {
            sourceFileId: "file_1",
            targetLocales: [locale],
            metadata: { workflowTaskStep: "proofread" },
          },
          ...values,
        },
      );

    const frenchTask = await taskFor("fr-fr");
    expect(
      await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId: frenchTask }),
    ).toEqual(everyone.toSorted());

    const germanTask = await taskFor("de-DE");
    expect(
      await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId: germanTask }),
    ).toEqual([everyLanguage, noGrant, manager].toSorted());
    for (const userId of [french, viaTeam]) {
      const result = await claimTask({
        organizationId: t.organizationId,
        jobId: germanTask,
        userId,
      });
      expect(isErr(result) && result.error).toEqual({ code: "not_in_task_audience" });
    }

    // Auto-assignment picks only among them too.
    const autoGerman = await taskFor("de-DE", { assignmentMode: "auto", autoStrategy: "first" });
    await replaceTaskAudience(db, {
      organizationId: t.organizationId,
      jobId: autoGerman,
      entries: [french, viaTeam, noGrant].map((userId) => ({ kind: "user" as const, userId })),
    });
    expect(await autoAssignTask({ organizationId: t.organizationId, jobId: autoGerman })).toEqual({
      kind: "assigned",
      ownerUserId: noGrant,
    });
    expect(
      await memberCoversTaskLocales({
        organizationId: t.organizationId,
        projectId: t.projectId,
        userId: french,
        locales: ["de-DE"],
      }),
    ).toBe(false);
    expect(
      await memberCoversTaskLocales({
        organizationId: t.organizationId,
        projectId: t.projectId,
        userId: french,
        locales: ["fr-FR"],
      }),
    ).toBe(true);
  });

  it("lets anyone in the audience who works on jobs claim a translate task on a file, a vendor included", async () => {
    const t = await setup();
    const outside = await t.member("translator");
    const vendor = await t.member("translator");
    const reader = await t.member("member");
    const projectTeam = await t.team([]);
    await db
      .update(schema.projects)
      .set({ teamId: projectTeam })
      .where(eq(schema.projects.id, t.projectId));
    const vendorTeam = await t.team([vendor]);
    await db.update(schema.teams).set({ isVendor: true }).where(eq(schema.teams.id, vendorTeam));
    const jobId = await t.task(
      [outside, vendor, reader].map((userId) => ({ kind: "user" as const, userId })),
      {
        kind: "translation",
        inputPayload: { sourceFileId: "file_1", metadata: { workflowTaskStep: "translate" } },
      },
    );

    expect(await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).toEqual(
      [outside, vendor].toSorted(),
    );
    expect(isOk(await claimTask({ organizationId: t.organizationId, jobId, userId: vendor }))).toBe(
      true,
    );
  });

  it("tells the creator and the localization managers when nobody claims a task in time", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const manager = await t.member("localization_manager");
    const jobId = await t.task([{ kind: "user", userId: ana }], {
      claimWithinHours: 2,
      createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
    });

    await runUnclaimedTaskSweep();
    const notices = await t.noticesFor(jobId);
    expect(notices.map((notice) => notice.recipientUserId).toSorted()).toEqual(
      [...new Set([t.creatorId, manager])].toSorted(),
    );
    expect(notices.every((notice) => notice.type === "job_unclaimed")).toBe(true);
    // Once is enough.
    await runUnclaimedTaskSweep();
    expect(await t.noticesFor(jobId)).toHaveLength(notices.length);
  });
});

describe("due date notices", () => {
  it("tells the owner the old and the new date, once when it moved away and back", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const [monday, friday] = [3, 7].map((days) => new Date(Date.now() + days * 86_400_000));
    const jobId = await t.task([], {
      assignmentMode: "direct",
      ownerUserId: ana,
      assigneeType: "user",
      dueAt: monday,
    });
    const move = async (...dates: (Date | null)[]) => {
      for (const dueAt of dates) {
        await updateJobs(db, {
          set: { dueAt },
          where: eq(schema.jobs.id, jobId),
          actorUserId: t.creatorId,
        });
      }
      await dispatchJobChangeEvents();
      return db
        .select({
          type: schema.issueNotifications.type,
          recipientUserId: schema.issueNotifications.recipientUserId,
          payload: schema.issueNotifications.payload,
        })
        .from(schema.issueNotifications)
        .where(eq(schema.issueNotifications.jobId, jobId))
        .orderBy(schema.issueNotifications.createdAt);
    };

    const first = await move(friday!);
    expect(first).toMatchObject([
      { type: "job_due_changed", recipientUserId: ana, payload: { dueAt: friday!.toISOString() } },
    ]);
    expect(await move(monday!, friday!)).toHaveLength(1);
    const removed = await move(null);
    expect(removed).toHaveLength(2);
    expect(removed[1]!.payload).toMatchObject({
      dueAt: null,
      previousDueAt: friday!.toISOString(),
    });
  });

  it("tells the owner that a task is urgent, once for each time it is marked", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const jobId = await t.task([], {
      assignmentMode: "direct",
      ownerUserId: ana,
      assigneeType: "user",
    });
    const mark = async (...marks: boolean[]) => {
      for (const isUrgent of marks) {
        await updateJobs(db, {
          set: { isUrgent },
          where: eq(schema.jobs.id, jobId),
          actorUserId: t.creatorId,
        });
      }
      await dispatchJobChangeEvents();
      return t.noticesFor(jobId);
    };

    expect(await mark(true)).toMatchObject([{ type: "job_marked_urgent", recipientUserId: ana }]);
    expect(await mark(true)).toHaveLength(1);
    expect(await mark(false)).toHaveLength(1);
    expect(await mark(true)).toHaveLength(2);
    // Marked, taken off and marked again before anyone was told: they hear of it once.
    expect(await mark(false, true, false, true)).toHaveLength(3);
  });

  it("tells the maker once that someone is late, and not when the task is their own", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const late = {
      assignmentMode: "direct" as const,
      assigneeType: "user" as const,
      dueAt: new Date(Date.now() - 60 * 60 * 1000),
    };
    const jobId = await t.task([], { ...late, ownerUserId: ana });
    const ownJobId = await t.task([], { ...late, ownerUserId: t.creatorId });

    await runJobDueReminderSweep();
    await runJobDueReminderSweep();

    const pairs = async (id: string) =>
      (await t.noticesFor(id))
        .map(({ type, recipientUserId }) => [type, recipientUserId])
        .toSorted((a, b) => a[0]!.localeCompare(b[0]!));
    expect(await pairs(jobId)).toEqual([
      ["job_late", t.creatorId],
      ["job_overdue", ana],
    ]);
    expect(await pairs(ownJobId)).toEqual([["job_overdue", t.creatorId]]);
  });
});

describe("assignment notices", () => {
  it("tells someone given a new task once, when its creation is handled after the assignment", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const jobId = `job_${randomUUID()}`;
    await insertJobs(db, {
      values: {
        id: jobId,
        organizationId: t.organizationId,
        projectId: t.projectId,
        createdByUserId: t.creatorId,
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: { metadata: { workflowTaskStep: "proofread" } },
      },
    });
    // Given to Ana before the creation was handled, as a manager assigning from the jobs list.
    await updateJobs(db, {
      set: { ownerUserId: ana, assigneeType: "user" },
      where: eq(schema.jobs.id, jobId),
      actorUserId: t.creatorId,
    });

    const events = await db
      .select()
      .from(schema.jobChangeEvents)
      .where(eq(schema.jobChangeEvents.jobId, jobId))
      .orderBy(schema.jobChangeEvents.occurredAt);
    expect(events.map((event) => event.type)).toEqual(["job.created", "job.assignee_changed"]);
    for (const event of events) {
      await notifyForJobChangeEvent(event);
    }

    expect(await t.noticesFor(jobId)).toEqual([{ type: "job_assigned", recipientUserId: ana }]);
  });

  it("still tells the owner a job was created for", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const jobId = `job_${randomUUID()}`;
    await insertJobs(db, {
      values: {
        id: jobId,
        organizationId: t.organizationId,
        projectId: t.projectId,
        createdByUserId: t.creatorId,
        ownerUserId: ana,
        assigneeType: "user",
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: { metadata: { workflowTaskStep: "proofread" } },
      },
    });

    const [created] = await db
      .select()
      .from(schema.jobChangeEvents)
      .where(eq(schema.jobChangeEvents.jobId, jobId));
    await notifyForJobChangeEvent(created!);

    expect(await t.noticesFor(jobId)).toEqual([{ type: "job_assigned", recipientUserId: ana }]);
  });
});

describe("tasks whose person left the workspace", () => {
  type Setup = Awaited<ReturnType<typeof setup>>;

  /** Takes the task off its owner as removing them from the workspace does, and tells people. */
  async function ownerLeaves(t: Setup, jobId: string, actorUserId: string | null = null) {
    await updateJobs(db, {
      set: { ownerUserId: null, assigneeType: null },
      where: eq(schema.jobs.id, jobId),
      actorUserId,
    });
    const events = await db
      .select()
      .from(schema.jobChangeEvents)
      .where(eq(schema.jobChangeEvents.jobId, jobId))
      .orderBy(schema.jobChangeEvents.occurredAt);
    // Handled twice: a replayed change must tell nobody again.
    for (const event of [...events, ...events]) {
      await notifyForJobChangeEvent(event);
    }
  }
  const direct = (ownerUserId: string) => ({
    assignmentMode: "direct" as const,
    assigneeType: "user" as const,
    ownerUserId,
  });

  it("tells the maker and the localization managers that nobody has it, open or waiting", async () => {
    const t = await setup();
    const ana = await t.member("translator");
    const manager = await t.member("localization_manager");
    const open = await t.task([], direct(ana));
    const waiting = await t.task([], { ...direct(ana), status: "queued", afterJobId: open });
    for (const jobId of [open, waiting]) {
      await ownerLeaves(t, jobId);
      expect(await t.noticesFor(jobId)).toEqual(
        [t.creatorId, manager]
          .toSorted()
          .map((recipientUserId) => ({ type: "job_unclaimed", recipientUserId })),
      );
    }
  });

  it("tells nobody about a task a manager took off its owner, or one already given on", async () => {
    const t = await setup();
    const ana = await t.member("translator");
    const manager = await t.member("localization_manager");
    const byHand = await t.task([], direct(ana));
    await ownerLeaves(t, byHand, manager);
    expect(await t.noticesFor(byHand)).toEqual([]);

    const givenOn = await t.task([], direct(ana));
    await updateJobs(db, {
      set: { ownerUserId: null, assigneeType: null },
      where: eq(schema.jobs.id, givenOn),
    });
    const [left] = await db
      .select()
      .from(schema.jobChangeEvents)
      .where(eq(schema.jobChangeEvents.jobId, givenOn));
    await updateJobs(db, {
      set: { ownerUserId: manager, assigneeType: "user" },
      where: eq(schema.jobs.id, givenOn),
      actorUserId: t.creatorId,
    });
    await notifyForJobChangeEvent(left!);
    expect(await t.noticesFor(givenOn)).toEqual([]);
  });

  it("does not tell a maker who left too", async () => {
    const t = await setup();
    const ana = await t.member("translator");
    const maker = await t.member("translator");
    const manager = await t.member("localization_manager");
    const jobId = await t.task([], { ...direct(ana), createdByUserId: maker });
    await db
      .delete(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.userId, maker));
    await ownerLeaves(t, jobId);
    expect(await t.noticesFor(jobId)).toEqual([
      { type: "job_unclaimed", recipientUserId: manager },
    ]);
  });

  it("offers a claimed task to the rest of its audience, or says that nobody is left in it", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const claimed = { assigneeType: "user" as const, ownerUserId: ana };
    const shared = await t.task(
      [
        { kind: "user", userId: ana },
        { kind: "user", userId: ben },
      ],
      claimed,
    );
    const alone = await t.task([{ kind: "user", userId: ana }], claimed);
    await db
      .delete(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.userId, ana));

    await ownerLeaves(t, shared);
    expect(await t.noticesFor(shared)).toEqual([{ type: "job_available", recipientUserId: ben }]);
    await ownerLeaves(t, alone);
    expect(await t.noticesFor(alone)).toEqual([
      { type: "job_unclaimed", recipientUserId: t.creatorId },
    ]);
  });
});

describe("unclaimed task reminders", () => {
  const HOUR_MS = 60 * 60 * 1000;
  const DAY_MS = 24 * HOUR_MS;

  it("keeps the claim window from when the task opened, not from its last edit", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const jobId = await t.task([{ kind: "user", userId: ana }], {
      claimWithinHours: 4,
      createdAt: new Date(Date.now() - 5 * HOUR_MS),
    });
    // A manager edited the open task an hour ago: every event records the current status.
    await db.insert(schema.jobChangeEvents).values({
      organizationId: t.organizationId,
      jobId,
      projectId: t.projectId,
      kind: "proofread",
      type: "job.details_changed",
      fromStatus: "waiting_for_review",
      toStatus: "waiting_for_review",
      occurredAt: new Date(Date.now() - HOUR_MS),
    });

    await runUnclaimedTaskSweep();
    expect(await t.noticesFor(jobId)).toContainEqual({
      type: "job_unclaimed",
      recipientUserId: t.creatorId,
    });
  });

  it("does not let tasks already reminded or long overdue crowd out newer ones", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const reminded = await t.task([{ kind: "user", userId: ana }], {
      claimWithinHours: 1,
      createdAt: new Date(Date.now() - 300 * DAY_MS),
    });
    await runUnclaimedTaskSweep();
    expect(await t.noticesFor(reminded)).not.toHaveLength(0);

    const longOverdue = await t.task([{ kind: "user", userId: ana }], {
      dueAt: new Date(Date.now() - 30 * DAY_MS),
      createdAt: new Date(Date.now() - 299 * DAY_MS),
    });
    const waiting = await t.task([{ kind: "user", userId: ana }], {
      claimWithinHours: 1,
      createdAt: new Date(Date.now() - 298 * DAY_MS),
    });

    // Two slots: the older tasks would take both if they still matched.
    await runUnclaimedTaskSweep({ limit: 2 });
    expect(await t.noticesFor(longOverdue)).toHaveLength(0);
    expect(await t.noticesFor(waiting)).toContainEqual({
      type: "job_unclaimed",
      recipientUserId: t.creatorId,
    });
  });

  it("does not let tasks nobody can hear about crowd out newer ones", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    // No maker, and the workspace has no localization manager: no reminder can be written.
    const unheard = [];
    for (const daysAgo of [400, 399]) {
      unheard.push(
        await t.task([{ kind: "user", userId: ana }], {
          createdByUserId: null,
          claimWithinHours: 1,
          createdAt: new Date(Date.now() - daysAgo * DAY_MS),
        }),
      );
    }
    const waiting = await t.task([{ kind: "user", userId: ana }], {
      claimWithinHours: 1,
      createdAt: new Date(Date.now() - 398 * DAY_MS),
    });

    // Two slots: the unheard tasks would take both if they still matched.
    await runUnclaimedTaskSweep({ limit: 2 });
    expect(await t.noticesFor(waiting)).toContainEqual({
      type: "job_unclaimed",
      recipientUserId: t.creatorId,
    });

    // Once the workspace has a manager, they hear about the tasks that had nobody.
    const manager = await t.member("localization_manager");
    await runUnclaimedTaskSweep({ limit: 2 });
    for (const jobId of unheard) {
      expect(await t.noticesFor(jobId)).toEqual([
        { type: "job_unclaimed", recipientUserId: manager },
      ]);
    }
  });
});

describe("assigning automatically", () => {
  const auto = (strategy: "least_busy" | "round_robin" | "first") => ({
    assignmentMode: "auto" as const,
    autoStrategy: strategy,
  });

  it("gives the task to whoever has the fewest open jobs, and logs it as the system", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    await t.task([], { assignmentMode: "direct", ownerUserId: ana, assigneeType: "user" });
    const jobId = await t.task(
      [{ kind: "team", teamId: await t.team([ana, ben]) }],
      auto("least_busy"),
    );

    expect(await autoAssignTask({ organizationId: t.organizationId, jobId })).toEqual({
      kind: "assigned",
      ownerUserId: ben,
    });
    expect((await t.ownerOf(jobId))?.ownerUserId).toBe(ben);
    expect(activity.events).toContainEqual(
      expect.objectContaining({
        eventType: "job_updated",
        actorKind: "system",
        payload: expect.objectContaining({ changedFields: ["owner"], strategy: "least_busy" }),
      }),
    );
    // Once given, a second run changes nothing.
    expect(await autoAssignTask({ organizationId: t.organizationId, jobId })).toEqual({
      kind: "skipped",
    });
  });

  it("takes the first in the audience's order, or takes turns", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const first = await t.task(
      [
        { kind: "user", userId: ben },
        { kind: "user", userId: ana },
      ],
      auto("first"),
    );
    expect(await autoAssignTask({ organizationId: t.organizationId, jobId: first })).toEqual({
      kind: "assigned",
      ownerUserId: ben,
    });

    const team = await t.team([ana, ben]);
    const owners: string[] = [];
    for (let turn = 0; turn < 2; turn += 1) {
      const jobId = await t.task([{ kind: "team", teamId: team }], auto("round_robin"));
      const outcome = await autoAssignTask({ organizationId: t.organizationId, jobId });
      if (outcome.kind === "assigned") owners.push(outcome.ownerUserId);
    }
    // Ben was just given a task, so Ana goes first, then Ben.
    expect(owners).toEqual([ana, ben]);
  });

  it("keeps to the turn when an earlier task is edited or marked done", async () => {
    const t = await setup();
    const [ana, ben, chloe] = [
      await t.member("reviewer"),
      await t.member("reviewer"),
      await t.member("reviewer"),
    ].toSorted() as [string, string, string];
    const team = await t.team([ana, ben, chloe]);
    const give = async () => {
      const jobId = await t.task([{ kind: "team", teamId: team }], auto("round_robin"));
      const outcome = await autoAssignTask({ organizationId: t.organizationId, jobId });
      return { jobId, owner: outcome.kind === "assigned" ? outcome.ownerUserId : null };
    };
    const first = await give();
    const second = await give();
    const third = await give();
    expect([first.owner, second.owner, third.owner]).toEqual([ana, ben, chloe]);

    // Ana finishes hers and Ben's gets a due date, both after Chloe was given the last one.
    for (const [jobId, set] of [
      [first.jobId, { status: "succeeded" as const }],
      [second.jobId, { dueAt: new Date("2027-01-15T10:00:00Z") }],
    ] as const) {
      await updateJobs(db, {
        set: { ...set, updatedAt: new Date() },
        where: eq(schema.jobs.id, jobId),
      });
    }
    expect([(await give()).owner, (await give()).owner, (await give()).owner]).toEqual([
      ana,
      ben,
      chloe,
    ]);
  });

  it("skips people who are away, and opens the task to claim when everyone is", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const team = await t.team([ana, ben]);
    const day = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const away = (userId: string, startsOn: string, endsOn: string) =>
      db
        .insert(schema.userAvailabilityPeriods)
        .values({ userId, kind: "away", startsOn, endsOn, timezone: "UTC" });
    const give = async () => {
      const jobId = await t.task([{ kind: "team", teamId: team }], auto("least_busy"));
      return { jobId, outcome: await autoAssignTask({ organizationId: t.organizationId, jobId }) };
    };

    // Ben's holiday is next month, so only Ana's counts.
    await away(ana, day(-1), day(1));
    await away(ben, day(30), day(40));
    for (let task = 0; task < 2; task += 1) {
      expect((await give()).outcome).toEqual({ kind: "assigned", ownerUserId: ben });
    }

    await away(ben, day(0), day(0));
    const { jobId, outcome } = await give();
    expect(outcome.kind).not.toBe("assigned");
    const [task] = await db
      .select({ mode: schema.jobs.assignmentMode, ownerUserId: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, jobId));
    expect(task).toEqual({ mode: "claim", ownerUserId: null });
    // Being away takes nothing from them: who has a moment can still claim it.
    expect(isOk(await claimTask({ organizationId: t.organizationId, jobId, userId: ana }))).toBe(
      true,
    );
  });

  it("gives a tie to whoever has time for more work", async () => {
    const t = await setup();
    const people = [await t.member("reviewer"), await t.member("reviewer")];
    const today = new Date().toISOString().slice(0, 10);
    const jobId = await t.task(
      people.map((userId) => ({ kind: "user" as const, userId })),
      auto("least_busy"),
    );
    await db.insert(schema.userAvailabilityPeriods).values({
      userId: people[1]!,
      kind: "has_time",
      startsOn: today,
      endsOn: today,
      timezone: "UTC",
    });
    expect(await autoAssignTask({ organizationId: t.organizationId, jobId })).toEqual({
      kind: "assigned",
      ownerUserId: people[1],
    });
  });

  it("gives a released task to someone else, and opens it to claim when nobody is left", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const jobId = await t.task(
      [
        { kind: "user", userId: ana },
        { kind: "user", userId: ben },
      ],
      auto("first"),
    );
    await autoAssignTask({ organizationId: t.organizationId, jobId });
    expect((await t.ownerOf(jobId))?.ownerUserId).toBe(ana);
    // The pump has already sent out the assignment to Ana.
    const beforeHandover = new Set(
      (
        await db
          .select({ id: schema.jobChangeEvents.id })
          .from(schema.jobChangeEvents)
          .where(eq(schema.jobChangeEvents.jobId, jobId))
      ).map((event) => event.id),
    );

    const handedOn = await releaseTaskAndReassign({
      organizationId: t.organizationId,
      jobId,
      userId: ana,
    });
    expect(isOk(handedOn) && handedOn.value.nextOwnerUserId).toBe(ben);
    // Ben hears once that the platform gave it to him, and nothing claims Ana assigned it.
    const handoverEvents = await db
      .select()
      .from(schema.jobChangeEvents)
      .where(
        and(
          eq(schema.jobChangeEvents.jobId, jobId),
          eq(schema.jobChangeEvents.type, "job.assignee_changed"),
        ),
      )
      .orderBy(schema.jobChangeEvents.occurredAt);
    expect(handoverEvents.filter((event) => !beforeHandover.has(event.id))).toHaveLength(2);
    for (const event of handoverEvents.filter((event) => !beforeHandover.has(event.id))) {
      await notifyForJobChangeEvent(event);
    }
    const assignedToBen = await db
      .select({ actorUserId: schema.issueNotifications.actorUserId })
      .from(schema.issueNotifications)
      .where(
        and(
          eq(schema.issueNotifications.jobId, jobId),
          eq(schema.issueNotifications.recipientUserId, ben),
          eq(schema.issueNotifications.type, "job_assigned"),
        ),
      );
    expect(assignedToBen).toEqual([{ actorUserId: null }]);

    // Ben gives it back too: both have given it back, so it is open to claim.
    const back = await releaseTaskAndReassign({
      organizationId: t.organizationId,
      jobId,
      userId: ben,
    });
    expect(isOk(back) && back.value.nextOwnerUserId).toBe(null);
    const [row] = await db
      .select({ mode: schema.jobs.assignmentMode, owner: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, jobId));
    expect(row).toEqual({ mode: "claim", owner: null });
    expect(await t.noticesFor(jobId)).toContainEqual({
      type: "job_unclaimed",
      recipientUserId: t.creatorId,
    });
    // Either can still take it back.
    expect(isOk(await claimTask({ organizationId: t.organizationId, jobId, userId: ana }))).toBe(
      true,
    );
  });

  it("gives out a task the public API service made or had given back, from the change pump", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const jobId = await t.task(
      [
        { kind: "user", userId: ana },
        { kind: "user", userId: ben },
      ],
      auto("first"),
    );
    // As apps/public-api records a new task: the job row and its job.created event, nothing else.
    await db.insert(schema.jobChangeEvents).values({
      organizationId: t.organizationId,
      jobId,
      projectId: t.projectId,
      kind: "proofread",
      type: "job.created",
      toStatus: "waiting_for_review",
    });
    await dispatchJobChangeEvents({
      organizationId: t.organizationId,
      notifyPeople: async () => [],
    });
    expect((await t.ownerOf(jobId))?.ownerUserId).toBe(ana);

    // Ana gives it back through the public API service, which records who did.
    await db
      .update(schema.jobs)
      .set({ ownerUserId: null, assigneeType: null })
      .where(eq(schema.jobs.id, jobId));
    await db.insert(schema.jobChangeEvents).values({
      organizationId: t.organizationId,
      jobId,
      projectId: t.projectId,
      kind: "proofread",
      type: "job.assignee_changed",
      fromStatus: "waiting_for_review",
      toStatus: "waiting_for_review",
      actorUserId: ana,
    });
    await dispatchJobChangeEvents({
      organizationId: t.organizationId,
      notifyPeople: async () => [],
    });
    expect((await t.ownerOf(jobId))?.ownerUserId).toBe(ben);
  });

  it("assigns a waiting task when it opens, not before", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const earlier = await t.task([], { assignmentMode: "direct" });
    const jobId = await t.task([{ kind: "user", userId: ana }], {
      ...auto("least_busy"),
      status: "queued",
      afterJobId: earlier,
    });
    expect(await autoAssignTask({ organizationId: t.organizationId, jobId })).toEqual({
      kind: "skipped",
    });

    await db.update(schema.jobs).set({ status: "succeeded" }).where(eq(schema.jobs.id, earlier));
    expect(await openWaitingTasks(db, { organizationId: t.organizationId })).toBe(1);
    expect(await t.ownerOf(jobId)).toEqual({ ownerUserId: ana, assigneeType: "user" });
  });
});

describe("different reviewer", () => {
  it("never lets whoever owns the task before claim this one", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const earlier = await t.task([], {
      assignmentMode: "direct",
      ownerUserId: ana,
      assigneeType: "user",
    });
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben]) }], {
      status: "queued",
      afterJobId: earlier,
      excludeAfterJobOwner: true,
    });

    expect(await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).toEqual([
      ben,
    ]);
    const refused = await claimTask({ organizationId: t.organizationId, jobId, userId: ana });
    expect(isErr(refused) && refused.error).toEqual({ code: "not_in_task_audience" });
    expect(isOk(await claimTask({ organizationId: t.organizationId, jobId, userId: ben }))).toBe(
      true,
    );
  });

  it("with only the previous step ruled out, lets someone from two steps back claim it", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const cal = await t.member("reviewer");
    const translate = await t.task([], {
      assignmentMode: "direct",
      ownerUserId: ana,
      assigneeType: "user",
    });
    const edit = await t.task([], {
      assignmentMode: "direct",
      ownerUserId: ben,
      assigneeType: "user",
      afterJobId: translate,
    });
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben, cal]) }], {
      status: "queued",
      afterJobId: edit,
      excludeAfterJobOwner: true,
    });

    expect(
      (await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).sort(),
    ).toEqual([ana, cal].sort());
  });

  it("with every earlier step ruled out, lets nobody who worked on the chain claim it", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const cal = await t.member("reviewer");
    const translate = await t.task([], {
      assignmentMode: "direct",
      ownerUserId: ana,
      assigneeType: "user",
    });
    // An AI step with no owner sits between them and is skipped.
    const machine = await t.task([], { assignmentMode: "direct", afterJobId: translate });
    const edit = await t.task([], {
      assignmentMode: "direct",
      ownerUserId: ben,
      assigneeType: "user",
      afterJobId: machine,
    });
    const jobId = await t.task([{ kind: "team", teamId: await t.team([ana, ben, cal]) }], {
      status: "queued",
      afterJobId: edit,
      excludeAfterJobOwner: true,
      excludeAllEarlierOwners: true,
    });

    expect(await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).toEqual([
      cal,
    ]);
    const refused = await claimTask({ organizationId: t.organizationId, jobId, userId: ana });
    expect(isErr(refused) && refused.error).toEqual({ code: "not_in_task_audience" });
  });

  it("keeps the steps before it from someone who claimed it ahead of time, until they give it back", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const team = await t.team([ana, ben]);
    const audience = [{ kind: "team" as const, teamId: team }];
    const translate = await t.task(audience);
    const edit = await t.task(audience, { status: "queued", afterJobId: translate });
    const proofread = await t.task(audience, {
      status: "queued",
      afterJobId: edit,
      excludeAfterJobOwner: true,
    });
    const claim = async (jobId: string, userId: string) => {
      const result = await claimTask({ organizationId: t.organizationId, jobId, userId });
      return isErr(result) ? result.error.code : "claimed";
    };
    const mayOwn = async (jobId: string) =>
      (await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).sort();

    expect(await claim(proofread, ana)).toBe("claimed");
    expect(await mayOwn(edit)).toEqual([ben]);
    expect(await claim(edit, ana)).toBe("not_in_task_audience");
    // Two steps back is free with only the step right before ruled out, and not with every one.
    expect(await mayOwn(translate)).toEqual([ana, ben].sort());
    await db
      .update(schema.jobs)
      .set({ excludeAllEarlierOwners: true })
      .where(eq(schema.jobs.id, proofread));
    expect(await mayOwn(translate)).toEqual([ben]);

    // A manager cannot hand it to her either.
    await db
      .update(schema.jobs)
      .set({ assignmentMode: "direct" })
      .where(eq(schema.jobs.id, translate));
    const given = await updateNativeJob({
      organizationId: t.organizationId,
      jobId: translate,
      accessWhere: eq(schema.jobs.organizationId, t.organizationId),
      body: { ownerWorkosUserId: t.workosIdOf(ana) },
    });
    expect(isErr(given) && given.error.code).toBe("assignee_same_as_previous_review");

    // A cancelled review keeps nobody out, and neither does one given back.
    await db.update(schema.jobs).set({ status: "cancelled" }).where(eq(schema.jobs.id, proofread));
    expect(await mayOwn(edit)).toEqual([ana, ben].sort());
    await db.update(schema.jobs).set({ status: "queued" }).where(eq(schema.jobs.id, proofread));
    expect(await mayOwn(edit)).toEqual([ben]);
    expect(
      isOk(await releaseTask({ organizationId: t.organizationId, jobId: proofread, userId: ana })),
    ).toBe(true);
    expect(await claim(edit, ana)).toBe("claimed");
    expect(await claim(proofread, ana)).toBe("not_in_task_audience");
  });
});

describe("managers", () => {
  it("change who a task is for, and give it only to someone in its audience", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const outsider = await t.member("reviewer");
    const jobId = await t.task([], { assignmentMode: "direct" });
    const accessWhere = eq(schema.jobs.organizationId, t.organizationId);

    const set = await setTaskAudience({
      organizationId: t.organizationId,
      jobId,
      accessWhere,
      mode: "claim",
      entries: [{ kind: "team", teamId: await t.team([ana, ben]), roles: ["reviewer"] }],
      claimWithinHours: 4,
      actorUserId: t.creatorId,
    });
    expect(isOk(set) && set.value.entries).toHaveLength(1);
    expect(await listEligibleTaskOwnerIds({ organizationId: t.organizationId, jobId })).toEqual(
      [ana, ben].toSorted(),
    );

    const refused = await updateNativeJob({
      organizationId: t.organizationId,
      jobId,
      accessWhere,
      body: { ownerWorkosUserId: t.workosIdOf(outsider) },
    });
    expect(isErr(refused) && refused.error.code).toBe("assignee_not_in_task_audience");
    const given = await updateNativeJob({
      organizationId: t.organizationId,
      jobId,
      accessWhere,
      body: { ownerWorkosUserId: t.workosIdOf(ana) },
    });
    expect(isOk(given)).toBe(true);
    expect((await t.ownerOf(jobId))?.ownerUserId).toBe(ana);

    // Back to one person: the audience goes, the owner stays.
    await setTaskAudience({
      organizationId: t.organizationId,
      jobId,
      accessWhere,
      mode: "direct",
      entries: [],
      actorUserId: t.creatorId,
    });
    expect(await t.ownerOf(jobId)).toEqual({ ownerUserId: ana, assigneeType: "user" });
    expect(
      await db
        .select({ id: schema.jobAudienceEntries.id })
        .from(schema.jobAudienceEntries)
        .where(eq(schema.jobAudienceEntries.jobId, jobId)),
    ).toEqual([]);
  });

  it("cannot give a task for one person to someone left out of it or who did an earlier step", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const ben = await t.member("reviewer");
    const chloe = await t.member("reviewer");
    const owned = (ownerUserId: string) => ({
      assignmentMode: "direct" as const,
      ownerUserId,
      assigneeType: "user" as const,
    });
    const translate = await t.task([], owned(ana));
    const edit = await t.task([], { ...owned(ben), afterJobId: translate });
    const proofread = await t.task([], {
      assignmentMode: "direct",
      status: "queued",
      afterJobId: edit,
      excludeAfterJobOwner: true,
      excludedUserIds: [chloe],
    });
    const give = async (userId: string) => {
      const result = await updateNativeJob({
        organizationId: t.organizationId,
        jobId: proofread,
        accessWhere: eq(schema.jobs.organizationId, t.organizationId),
        body: { ownerWorkosUserId: t.workosIdOf(userId) },
      });
      return isErr(result) ? result.error.code : "given";
    };

    expect(await give(ben)).toBe("assignee_same_as_previous_review");
    expect(await give(chloe)).toBe("assignee_same_as_previous_review");
    expect((await t.ownerOf(proofread))?.ownerUserId).toBeNull();
    // Only the step right before is ruled out, so whoever did the first one may have it.
    expect(await give(ana)).toBe("given");

    // With every earlier step ruled out she may not be given it, but someone who has it keeps it.
    await db
      .update(schema.jobs)
      .set({ excludeAllEarlierOwners: true })
      .where(eq(schema.jobs.id, proofread));
    expect(await give(ana)).toBe("given");
    await db.update(schema.jobs).set({ ownerUserId: null }).where(eq(schema.jobs.id, proofread));
    expect(await give(ana)).toBe("assignee_same_as_previous_review");
  });

  it("refuses an audience for a job that is not a task for people", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const jobId = await t.task([], { assignmentMode: "direct", status: "succeeded" });

    const result = await setTaskAudience({
      organizationId: t.organizationId,
      jobId,
      accessWhere: eq(schema.jobs.organizationId, t.organizationId),
      mode: "claim",
      entries: [{ kind: "user", userId: ana }],
      actorUserId: t.creatorId,
    });
    expect(isErr(result) && result.error.code).toBe("job_action_unavailable");
  });

  it("make an automatic task open to claim when they take it off its owner", async () => {
    const t = await setup();
    const ana = await t.member("reviewer");
    const jobId = await t.task([{ kind: "user", userId: ana }], {
      assignmentMode: "auto",
      ownerUserId: ana,
      assigneeType: "user",
    });

    const result = await updateNativeJob({
      organizationId: t.organizationId,
      jobId,
      accessWhere: eq(schema.jobs.organizationId, t.organizationId),
      body: { ownerWorkosUserId: null },
    });
    expect(isOk(result)).toBe(true);
    const [row] = await db
      .select({ mode: schema.jobs.assignmentMode, owner: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, jobId));
    expect(row).toEqual({ mode: "claim", owner: null });
  });
});
