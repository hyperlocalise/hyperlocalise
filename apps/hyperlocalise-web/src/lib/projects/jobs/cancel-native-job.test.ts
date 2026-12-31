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
import { isOk } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  captureJobStatus: vi.fn(async () => undefined),
  recordJobEvents: vi.fn(async () => undefined),
  enqueueJobCancelledActivity: vi.fn(async () => undefined),
  enqueueJobOpenedActivities: vi.fn(async () => undefined),
}));

vi.mock("@/lib/reporting/capture", () => ({ captureJobStatus: mocks.captureJobStatus }));
vi.mock("@/lib/job-events/job-events-writer", () => ({ recordJobEvents: mocks.recordJobEvents }));
vi.mock("@/lib/activity-log/job-automation-events", () => ({
  enqueueJobCancelledActivity: mocks.enqueueJobCancelledActivity,
  enqueueJobOpenedActivities: mocks.enqueueJobOpenedActivities,
}));

import { cancelNativeJob } from "./cancel-native-job";
import { openWaitingTasks } from "./waiting-task";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  for (const mock of Object.values(mocks)) mock.mockClear();
  await projectFixture.cleanup();
});

describe("cancelNativeJob", () => {
  it("cancels an open task and tells Reports, so its unfinished strings leave Progress", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [task] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: {},
      })
      .returning();

    const result = await cancelNativeJob({
      organizationId: organization.id,
      jobId: task.id,
      actorUserId: user.id,
      accessWhere: eq(schema.jobs.organizationId, organization.id),
    });

    expect(isOk(result) && result.value).toEqual({ id: task.id, laterJobIds: [] });
    const [cancelled] = await db
      .select({ status: schema.jobs.status, completedAt: schema.jobs.completedAt })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, task.id));
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.completedAt).not.toBeNull();
    expect(mocks.captureJobStatus).toHaveBeenCalledWith({
      jobId: task.id,
      status: "cancelled",
    });
  });

  it("keeps the files a job had when a retry of its languages left is cancelled", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const jobId = `job_${randomUUID()}`;
    const fileId = `file_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      kind: "translation",
      status: "running",
      inputPayload: { targetLocales: ["fr-FR", "de-DE"] },
    });
    await db.insert(schema.translationJobDetails).values({ jobId, type: "file" });
    await db.insert(schema.storedFiles).values({
      id: fileId,
      organizationId: organization.id,
      projectId: project.id,
      role: "output",
      sourceKind: "job_output",
      storageProvider: "vercel_blob",
      storageKey: fileId,
      storageUrl: fileId,
      filename: "fr.json",
      contentType: "application/json",
      byteSize: 2,
      sha256: "x",
    });
    const event = { jobId, organizationId: organization.id };
    await db.insert(schema.jobEvents).values([
      { ...event, type: "locale_completed", locale: "fr-FR", payload: { fileId } },
      {
        ...event,
        type: "job_retried",
        payload: { targetLocales: ["de-DE"], previousStatus: "succeeded" },
      },
    ]);

    await cancelNativeJob({
      organizationId: organization.id,
      jobId,
      actorUserId: user.id,
      accessWhere: eq(schema.jobs.organizationId, organization.id),
    });

    const [cancelled] = await db
      .select({
        status: schema.jobs.status,
        outcome: schema.jobs.outcomePayload,
        kind: schema.translationJobDetails.outcomeKind,
      })
      .from(schema.jobs)
      .innerJoin(
        schema.translationJobDetails,
        eq(schema.translationJobDetails.jobId, schema.jobs.id),
      )
      .where(eq(schema.jobs.id, jobId));
    expect(cancelled).toEqual({
      status: "cancelled",
      kind: "file_result",
      outcome: {
        code: "cancelled_by_user",
        message: "Cancelled by user",
        outputFiles: [{ fileId, locale: "fr-FR", filename: "fr.json" }],
      },
    });
  });

  async function chain() {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const insert = async (values: Partial<typeof schema.jobs.$inferInsert>) => {
      const [job] = await db
        .insert(schema.jobs)
        .values({
          id: `job_${randomUUID()}`,
          organizationId: organization.id,
          projectId: project.id,
          createdByUserId: user.id,
          kind: "proofread",
          status: "queued",
          inputPayload: {},
          ...values,
        })
        .returning();
      return job!;
    };
    // An AI job, then post-edit and proofread tasks that wait for it, one after another.
    const machine = await insert({ kind: "translation", status: "running" });
    const edit = await insert({ afterJobId: machine.id });
    const proofread = await insert({ afterJobId: edit.id });
    const statusOf = async (id: string) =>
      (
        await db
          .select({ status: schema.jobs.status })
          .from(schema.jobs)
          .where(eq(schema.jobs.id, id))
      )[0]!.status;
    return { organization, user, machine, edit, proofread, statusOf };
  }

  it("without cascade, leaves the tasks after it waiting: a cancelled step opens nothing", async () => {
    const t = await chain();
    const result = await cancelNativeJob({
      organizationId: t.organization.id,
      jobId: t.machine.id,
      actorUserId: t.user.id,
      accessWhere: eq(schema.jobs.organizationId, t.organization.id),
    });
    expect(isOk(result) && result.value.laterJobIds).toEqual([]);

    expect(await openWaitingTasks(db, { organizationId: t.organization.id })).toBe(0);
    expect(await t.statusOf(t.machine.id)).toBe("cancelled");
    expect(await t.statusOf(t.edit.id)).toBe("queued");
    expect(await t.statusOf(t.proofread.id)).toBe("queued");

    // The waiting tasks can still be cancelled by hand.
    const edit = await cancelNativeJob({
      organizationId: t.organization.id,
      jobId: t.edit.id,
      actorUserId: t.user.id,
      accessWhere: eq(schema.jobs.organizationId, t.organization.id),
      cascade: true,
    });
    expect(isOk(edit) && edit.value.laterJobIds).toEqual([t.proofread.id]);
  });

  it("opens the task after a job only once that job is marked done", async () => {
    const t = await chain();
    await db
      .update(schema.jobs)
      .set({ status: "succeeded" })
      .where(eq(schema.jobs.id, t.machine.id));
    expect(await openWaitingTasks(db, { organizationId: t.organization.id })).toBe(1);
    expect(await t.statusOf(t.edit.id)).toBe("waiting_for_review");
    expect(await t.statusOf(t.proofread.id)).toBe("queued");
  });

  it("with cascade, cancels every unfinished job after it so none opens", async () => {
    const t = await chain();
    const result = await cancelNativeJob({
      organizationId: t.organization.id,
      jobId: t.machine.id,
      actorUserId: t.user.id,
      accessWhere: eq(schema.jobs.organizationId, t.organization.id),
      cascade: true,
    });
    expect(isOk(result) && [...result.value.laterJobIds].sort()).toEqual(
      [t.edit.id, t.proofread.id].sort(),
    );

    await openWaitingTasks(db, { organizationId: t.organization.id });
    expect(await t.statusOf(t.machine.id)).toBe("cancelled");
    expect(await t.statusOf(t.edit.id)).toBe("cancelled");
    expect(await t.statusOf(t.proofread.id)).toBe("cancelled");
    expect(mocks.captureJobStatus).toHaveBeenCalledTimes(3);
    expect(mocks.enqueueJobCancelledActivity).toHaveBeenCalledTimes(3);
  });

  it("with cascade, leaves a later job that is already finished as it is", async () => {
    const t = await chain();
    await db
      .update(schema.jobs)
      .set({ status: "succeeded" })
      .where(eq(schema.jobs.id, t.proofread.id));
    const result = await cancelNativeJob({
      organizationId: t.organization.id,
      jobId: t.edit.id,
      actorUserId: t.user.id,
      accessWhere: eq(schema.jobs.organizationId, t.organization.id),
      cascade: true,
    });
    expect(isOk(result) && result.value.laterJobIds).toEqual([]);
    expect(await t.statusOf(t.proofread.id)).toBe("succeeded");
  });

  it("with cascade, cancels nothing after a job it could not cancel", async () => {
    const t = await chain();
    await db
      .update(schema.jobs)
      .set({ status: "succeeded" })
      .where(eq(schema.jobs.id, t.machine.id));
    const result = await cancelNativeJob({
      organizationId: t.organization.id,
      jobId: t.machine.id,
      actorUserId: t.user.id,
      accessWhere: eq(schema.jobs.organizationId, t.organization.id),
      cascade: true,
    });
    expect(!isOk(result) && result.error).toEqual({ code: "job_action_unavailable" });
    expect(await t.statusOf(t.edit.id)).toBe("queued");
  });
});
