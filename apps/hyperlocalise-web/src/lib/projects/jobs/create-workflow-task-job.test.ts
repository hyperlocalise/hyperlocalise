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

import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr, isOk } from "@/lib/primitives/result/results";
import { assertOrganizationCanEnqueueTranslationJobInTransaction } from "@/lib/security/organization-operation-budget";

import { createWorkflowTaskJob } from "./create-workflow-task-job";

const mocks = vi.hoisted(() => ({
  startTaskAnalysis: vi.fn(async () => undefined),
  enqueueJobCreatedActivity: vi.fn(async (_input: Record<string, unknown>) => undefined),
  enqueueJobUpdatedActivity: vi.fn(async () => undefined),
}));

vi.mock("@/lib/reporting/task-analysis-start", () => ({
  startTaskAnalysis: mocks.startTaskAnalysis,
}));
vi.mock("@/lib/activity-log/job-automation-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/job-automation-events")>()),
  enqueueJobCreatedActivity: mocks.enqueueJobCreatedActivity,
  enqueueJobUpdatedActivity: mocks.enqueueJobUpdatedActivity,
}));

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  mocks.startTaskAnalysis.mockClear();
  await projectFixture.cleanup();
});

describe("createWorkflowTaskJob", () => {
  it("records the task's strings for Reports in the background, under the step's name", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    for (const [step, reportStep] of [
      ["translate", "translation"],
      ["edit", "review"],
      ["proofread", "review"],
    ] as const) {
      const result = await createWorkflowTaskJob({
        organizationId: organization.id,
        projectId: project.id,
        sourceFileId: file.id,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        step,
      });
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;
      expect(mocks.startTaskAnalysis).toHaveBeenLastCalledWith({
        organizationId: organization.id,
        projectId: project.id,
        jobId: result.value.jobId,
        step: reportStep,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        repositorySourceFileId: expect.any(String),
      });
    }
    expect(mocks.startTaskAnalysis).toHaveBeenCalledTimes(3);
  });

  it("refuses an archived project", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    await db
      .update(schema.projects)
      .set({ isActive: false })
      .where(eq(schema.projects.id, project.id));

    const result = await createWorkflowTaskJob({
      organizationId: organization.id,
      projectId: project.id,
      sourceFileId: "file_any",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      step: "proofread",
    });

    expect(result).toMatchObject({ ok: false, error: { code: "project_archived" } });
  });

  it("does not create a task from another member's workspace file", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      createdByUserId: user.id,
      filename: "secret.png",
      contentType: "image/png",
    });

    const result = await createWorkflowTaskJob({
      organizationId: organization.id,
      projectId: project.id,
      sourceFileId: file.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      step: "proofread",
    });

    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.code).toBe("source_file_not_found");
    expect(mocks.startTaskAnalysis).not.toHaveBeenCalled();
  });

  it("makes a task that comes after an unfinished job wait, and one after a finished job open", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    const task = { organizationId: organization.id, projectId: project.id, sourceFileId: file.id };
    const create = (step: "translate" | "edit" | "proofread", afterJobId?: string) =>
      createWorkflowTaskJob({
        ...task,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        step,
        afterJobId,
      });
    const stored = async (jobId: string) => {
      const [job] = await db
        .select({ status: schema.jobs.status, afterJobId: schema.jobs.afterJobId })
        .from(schema.jobs)
        .where(eq(schema.jobs.id, jobId));
      return job;
    };

    const postEdit = await create("edit");
    if (!isOk(postEdit)) throw new Error("post-edit task not created");
    expect(postEdit.value.status).toBe("waiting_for_review");

    const proofread = await create("proofread", postEdit.value.jobId);
    if (!isOk(proofread)) throw new Error("proofread task not created");
    expect(proofread.value.status).toBe("queued");
    expect(await stored(proofread.value.jobId)).toEqual({
      status: "queued",
      afterJobId: postEdit.value.jobId,
    });

    // Only a finished earlier job opens the task at once; a cancelled one leaves it waiting.
    // Each earlier proofread is cancelled first: one unfinished task per string and step.
    let previous = proofread.value.jobId;
    for (const [status, expected] of [
      ["succeeded", "waiting_for_review"],
      ["cancelled", "queued"],
    ] as const) {
      await db.update(schema.jobs).set({ status: "cancelled" }).where(eq(schema.jobs.id, previous));
      await db.update(schema.jobs).set({ status }).where(eq(schema.jobs.id, postEdit.value.jobId));
      const late = await create("proofread", postEdit.value.jobId);
      if (!isOk(late)) throw new Error("late proofread task not created");
      expect(late.value.status).toBe(expected);
      previous = late.value.jobId;
    }

    const translate = await create("translate", postEdit.value.jobId);
    expect(isErr(translate) && translate.error.code).toBe("translate_task_cannot_wait");

    // A job in another project is not one this task can come after.
    const other = await projectFixture.createStoredProjectFixture();
    const [elsewhere] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${crypto.randomUUID()}`,
        organizationId: other.organization.id,
        projectId: other.project.id,
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: {},
      })
      .returning({ id: schema.jobs.id });
    for (const afterJobId of [elsewhere!.id, "job_missing"]) {
      const refused = await create("proofread", afterJobId);
      expect(isErr(refused) && refused.error.code).toBe("after_job_not_found");
    }
  });

  it("gives an open task to its audience automatically, and logs how it is given out", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    const reviewer = await projectFixture.createLocalWorkosIdentity(
      projectFixture.createWorkosIdentityForOrganization(identity.organization, "reviewer"),
    );

    const result = await createWorkflowTaskJob({
      organizationId: organization.id,
      projectId: project.id,
      sourceFileId: file.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      step: "proofread",
      audience: {
        mode: "auto",
        strategy: "first",
        entries: [{ kind: "user", workosUserId: reviewer.user.workosUserId, roles: ["reviewer"] }],
        excludeWorkosUserIds: [],
      },
    });

    expect(isOk(result) && result.value.ownerUserId).toBe(reviewer.user.id);
    expect(mocks.enqueueJobCreatedActivity).toHaveBeenLastCalledWith(
      expect.objectContaining({
        assignment: { mode: "auto", people: 1, teams: 0, roles: ["reviewer"] },
      }),
    );
    expect(mocks.enqueueJobUpdatedActivity).toHaveBeenCalledWith(
      expect.objectContaining({ actorKind: "system", changedFields: ["owner"], strategy: "first" }),
    );
  });

  it("refuses a different-reviewer task for whoever owns the task before", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    const editor = await projectFixture.createLocalWorkosIdentity(
      projectFixture.createWorkosIdentityForOrganization(identity.organization, "reviewer"),
    );
    const task = {
      organizationId: organization.id,
      projectId: project.id,
      sourceFileId: file.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      assigneeWorkosUserId: editor.user.workosUserId,
    };
    const edit = await createWorkflowTaskJob({ ...task, step: "edit" });
    if (!isOk(edit)) throw new Error("edit task not created");

    const refused = await createWorkflowTaskJob({
      ...task,
      step: "proofread",
      afterJobId: edit.value.jobId,
      differentReviewer: true,
    });
    expect(isErr(refused) && refused.error.code).toBe("assignee_same_as_previous_review");

    const unassigned = await createWorkflowTaskJob({
      ...task,
      assigneeWorkosUserId: undefined,
      step: "proofread",
      afterJobId: edit.value.jobId,
      differentReviewer: true,
    });
    if (!isOk(unassigned)) throw new Error("proofread task not created");
    const [stored] = await db
      .select({ excludeAfterJobOwner: schema.jobs.excludeAfterJobOwner })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, unassigned.value.jobId));
    expect(stored).toEqual({ excludeAfterJobOwner: true });
  });

  it("refuses an every-earlier-step task for whoever did a step two back", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    const translator = await projectFixture.createLocalWorkosIdentity(
      projectFixture.createWorkosIdentityForOrganization(identity.organization, "reviewer"),
    );
    const editor = await projectFixture.createLocalWorkosIdentity(
      projectFixture.createWorkosIdentityForOrganization(identity.organization, "reviewer"),
    );
    const task = {
      organizationId: organization.id,
      projectId: project.id,
      sourceFileId: file.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    };
    const translate = await createWorkflowTaskJob({
      ...task,
      step: "translate",
      assigneeWorkosUserId: translator.user.workosUserId,
    });
    if (!isOk(translate)) throw new Error("translate task not created");
    const edit = await createWorkflowTaskJob({
      ...task,
      step: "edit",
      assigneeWorkosUserId: editor.user.workosUserId,
      afterJobId: translate.value.jobId,
      differentReviewer: "previous",
    });
    if (!isOk(edit)) throw new Error("edit task not created");

    // Only the step right before is ruled out: the translator may proofread.
    const previousOnly = await createWorkflowTaskJob({
      ...task,
      step: "proofread",
      assigneeWorkosUserId: translator.user.workosUserId,
      afterJobId: edit.value.jobId,
      differentReviewer: "previous",
    });
    expect(isOk(previousOnly)).toBe(true);
    // One unfinished proofread of these strings at a time: cancel it to make the next.
    if (isOk(previousOnly)) {
      await db
        .update(schema.jobs)
        .set({ status: "cancelled" })
        .where(eq(schema.jobs.id, previousOnly.value.jobId));
    }

    const refused = await createWorkflowTaskJob({
      ...task,
      step: "proofread",
      assigneeWorkosUserId: translator.user.workosUserId,
      afterJobId: edit.value.jobId,
      differentReviewer: "all_earlier",
    });
    expect(isErr(refused) && refused.error.code).toBe("assignee_same_as_previous_review");

    const unassigned = await createWorkflowTaskJob({
      ...task,
      step: "proofread",
      afterJobId: edit.value.jobId,
      differentReviewer: "all_earlier",
    });
    if (!isOk(unassigned)) throw new Error("proofread task not created");
    const [stored] = await db
      .select({
        excludeAfterJobOwner: schema.jobs.excludeAfterJobOwner,
        excludeAllEarlierOwners: schema.jobs.excludeAllEarlierOwners,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, unassigned.value.jobId));
    expect(stored).toEqual({ excludeAfterJobOwner: true, excludeAllEarlierOwners: true });
  });

  it("creates a task while 50 AI jobs are open, and the tasks leave room for AI jobs", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    const aiJobIds = Array.from({ length: 50 }, () => `job_${crypto.randomUUID()}`);
    await db.insert(schema.jobs).values(
      aiJobIds.map((id) => ({
        id,
        organizationId: organization.id,
        projectId: project.id,
        kind: "translation" as const,
        status: "queued" as const,
        inputPayload: {},
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      })),
    );

    for (const step of ["translate", "edit", "proofread"] as const) {
      const task = await createWorkflowTaskJob({
        organizationId: organization.id,
        projectId: project.id,
        sourceFileId: file.id,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        step,
      });
      expect(isOk(task)).toBe(true);
    }

    // With one AI job finished, the three open tasks do not take its place.
    await db
      .update(schema.jobs)
      .set({ status: "succeeded" })
      .where(eq(schema.jobs.id, aiJobIds[0]!));
    const budget = await db.transaction((tx) =>
      assertOrganizationCanEnqueueTranslationJobInTransaction(tx, organization.id),
    );
    expect(isOk(budget)).toBe(true);
  });

  it("refuses a task on strings another unfinished task of its step and language holds", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    const create = (step: "translate" | "edit" | "proofread", targetLocales: string[]) =>
      createWorkflowTaskJob({
        organizationId: organization.id,
        projectId: project.id,
        sourceFileId: file.id,
        sourceLocale: "en-US",
        targetLocales,
        step,
      });

    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "de-DE", "es-ES"] })
      .where(eq(schema.projects.id, project.id));
    const first = await create("proofread", ["fr-FR"]);
    if (!isOk(first)) throw new Error("proofread task not created");
    // Languages compare without case and with _ as -, as an older task may have stored them.
    await db
      .update(schema.jobs)
      .set({
        inputPayload: sql`jsonb_set(${schema.jobs.inputPayload}, '{targetLocales}', '["FR_fr"]')`,
      })
      .where(eq(schema.jobs.id, first.value.jobId));

    // The same file, step and language is refused, naming the task.
    const clash = await create("proofread", ["es-ES", "fr-FR"]);
    expect(isErr(clash) && clash.error).toEqual({
      code: "strings_in_active_task",
      message: expect.any(String),
      details: { jobIds: [first.value.jobId] },
    });

    // Another step or another language is fine.
    expect(isOk(await create("edit", ["fr-FR"]))).toBe(true);
    expect(isOk(await create("proofread", ["de-DE"]))).toBe(true);

    // Once the first is finished, the strings are free again.
    await db
      .update(schema.jobs)
      .set({ status: "succeeded" })
      .where(eq(schema.jobs.id, first.value.jobId));
    expect(isOk(await create("proofread", ["fr-FR"]))).toBe(true);
  });

  it("binds the stored file version on the requested branch", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });
    const result = await createWorkflowTaskJob({
      organizationId: organization.id,
      projectId: project.id,
      sourceFileId: file.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      step: "proofread",
      branchName: "feature-checkout",
    });
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    const [job] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, result.value.jobId));
    expect(job?.inputPayload).toMatchObject({
      sourceFileId: file.id,
      branch: "feature-checkout",
    });
  });
});
