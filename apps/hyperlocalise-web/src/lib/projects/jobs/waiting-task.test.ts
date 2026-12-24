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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr, isOk, ok } from "@/lib/primitives/result/results";
import { claimTranslationJob } from "@/lib/translation/jobs";

const activity = vi.hoisted(() => ({
  enqueueJobCompletedActivity: vi.fn(async () => undefined),
  enqueueJobOpenedActivities: vi.fn(async () => []),
}));
vi.mock("@/lib/activity-log/job-automation-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/job-automation-events")>()),
  ...activity,
}));
vi.mock("@/lib/billing/ai-features", () => ({
  ensureAiFeaturesAllowed: vi.fn(async () => ok(undefined)),
}));

import { enqueueExistingFileTranslationJob } from "./enqueue-file-translation-job";
import { markTaskDone } from "./mark-task-done";
import { openWaitingTasks } from "./waiting-task";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

describe("a waiting task", () => {
  it("is never started as AI work, and cannot be marked done until it opens", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const job = { organizationId: organization.id, projectId: project.id };
    const [earlier] = await db
      .insert(schema.jobs)
      .values({
        ...job,
        id: `job_${randomUUID()}`,
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: { metadata: { workflowTaskStep: "edit" } },
      })
      .returning();
    const [task] = await db
      .insert(schema.jobs)
      .values({
        ...job,
        id: `job_${randomUUID()}`,
        ownerUserId: user.id,
        assigneeType: "user",
        kind: "proofread",
        status: "queued",
        afterJobId: earlier!.id,
        inputPayload: { metadata: { workflowTaskStep: "proofread" } },
      })
      .returning();
    await db.insert(schema.translationJobDetails).values({ jobId: task!.id, type: "file" });

    const enqueue = vi.fn(async () => ({ ids: ["run"] }));
    const assigned = await enqueueExistingFileTranslationJob({
      organizationId: organization.id,
      jobId: task!.id,
      jobQueue: { enqueue },
    });
    expect(assigned).toMatchObject({ ok: false, code: "file_translation_job_required" });
    expect(enqueue).not.toHaveBeenCalled();

    await expect(
      claimTranslationJob({
        event: { kind: "translation", jobId: task!.id, projectId: project.id, type: "file" },
        runId: "wrun_test",
      }),
    ).rejects.toThrow();

    const done = await markTaskDone({
      organizationId: organization.id,
      jobId: task!.id,
      actorUserId: user.id,
      actorMayFinishAnyTask: true,
      accessWhere: eq(schema.jobs.organizationId, organization.id),
      activityActor: { actorCredentialId: null, actorKind: "user" as const, actorUserId: user.id },
    });
    expect(isErr(done) && done.error.code).toBe("job_action_unavailable");

    const [after] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, task!.id));
    expect(after).toMatchObject({
      status: "queued",
      workflowRunId: null,
      assigneeType: "user",
      ownerUserId: user.id,
    });

    // Once the earlier task is marked done, the next sweep opens it and it can be marked done.
    const finish = (jobId: string) =>
      markTaskDone({
        organizationId: organization.id,
        jobId,
        actorUserId: user.id,
        actorMayFinishAnyTask: true,
        accessWhere: eq(schema.jobs.organizationId, organization.id),
        activityActor: {
          actorCredentialId: null,
          actorKind: "user" as const,
          actorUserId: user.id,
        },
      });
    expect(isOk(await finish(earlier!.id))).toBe(true);
    expect(activity.enqueueJobCompletedActivity).toHaveBeenLastCalledWith(
      expect.objectContaining({ jobId: earlier!.id, taskStep: "edit" }),
    );
    expect(await openWaitingTasks(db, { organizationId: organization.id })).toBe(1);
    // The activity log records that the proofread opened after the post-edit.
    expect(activity.enqueueJobOpenedActivities).toHaveBeenCalledWith([
      {
        afterJobId: earlier!.id,
        jobId: task!.id,
        kind: "proofread",
        organizationId: organization.id,
        projectId: project.id,
        taskStep: "proofread",
      },
    ]);
    // A second sweep opens nothing and logs nothing.
    activity.enqueueJobOpenedActivities.mockClear();
    expect(await openWaitingTasks(db, { organizationId: organization.id })).toBe(0);
    expect(activity.enqueueJobOpenedActivities).not.toHaveBeenCalled();
    expect(isOk(await finish(task!.id))).toBe(true);
  });

  it("opens after a failed AI translation once its automatic follow-up succeeds", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const addJob = async (values: Partial<typeof schema.jobs.$inferInsert>) => {
      const id = `job_${randomUUID()}`;
      await db.insert(schema.jobs).values({
        id,
        organizationId: organization.id,
        projectId: project.id,
        kind: "translation",
        inputPayload: {},
        ...values,
      });
      return id;
    };
    const statusOf = async (id: string) =>
      (await db.select().from(schema.jobs).where(eq(schema.jobs.id, id)))[0]!.status;
    const sweep = () => openWaitingTasks(db, { organizationId: organization.id });

    const followUp = await addJob({ status: "running" });
    const failed = await addJob({
      status: "failed",
      outcomePayload: { code: "file_translation_failed", followUpJobId: followUp },
    });
    const failedForGood = await addJob({ status: "failed", outcomePayload: { code: "timeout" } });
    // Stopped by hand: nobody wants the steps after it to start.
    const cancelled = await addJob({
      status: "cancelled",
      outcomePayload: { followUpJobId: followUp },
    });
    const waiting = (afterJobId: string) =>
      addJob({ kind: "proofread", status: "queued", afterJobId });
    const task = await waiting(failed);
    const later = await waiting(task);
    const stuck = [await waiting(failedForGood), await waiting(cancelled)];

    expect(await sweep()).toBe(0);
    await db.update(schema.jobs).set({ status: "failed" }).where(eq(schema.jobs.id, followUp));
    expect(await sweep()).toBe(0);

    await db.update(schema.jobs).set({ status: "succeeded" }).where(eq(schema.jobs.id, followUp));
    expect(await sweep()).toBe(1);
    expect(await statusOf(task)).toBe("waiting_for_review");
    for (const id of [later, ...stuck]) {
      expect(await statusOf(id)).toBe("queued");
    }
    expect(await sweep()).toBe(0);
  });
});
