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

import { eq, inArray, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import {
  insertPublicTranslationJob,
  insertStoredSourceFile,
} from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr, isOk } from "@/lib/primitives/result/results";
import { MAX_JOBS_CREATED_PER_HOUR } from "@/lib/security/organization-job-rate";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

import { applyJobTemplate } from "./apply-job-template";
import { createJobTemplate, updateJobTemplate } from "./job-templates-service";

vi.mock("@/lib/reporting/task-analysis-start", () => ({
  startTaskAnalysis: vi.fn(async () => undefined),
}));
vi.mock("@/lib/activity-log/job-automation-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/job-automation-events")>()),
  enqueueJobCreatedActivity: vi.fn(async () => undefined),
}));

// The AI head job is a plain queued file job here; starting it fails, as when the queue is down.
vi.mock("@/lib/projects/jobs/enqueue-file-translation-job", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/jobs/enqueue-file-translation-job")>()),
  createFileTranslationJob: vi.fn(async (input: { organizationId: string; projectId: string }) => {
    const job = await insertPublicTranslationJob({
      organizationId: input.organizationId,
      projectId: input.projectId,
      status: "queued",
      type: "file",
    });
    return { ok: true, jobId: job.id };
  }),
  enqueueExistingFileTranslationJob: vi.fn(async () => ({
    ok: false,
    code: "translation_job_enqueue_failed",
    message: "Unable to enqueue translation job.",
  })),
}));

const projectFixture = createProjectTestFixture();
const jobQueue: JobQueue<TranslationJobEventData> = {
  enqueue: vi.fn(async () => ({ ids: [] })),
};

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

async function setup() {
  const { identity, organization, project, user } =
    await projectFixture.createStoredProjectFixture();
  await db
    .update(schema.projects)
    .set({ targetLocales: ["fr-FR", "de-DE"] })
    .where(eq(schema.projects.id, project.id));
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
  const proofreader = await projectFixture.createLocalWorkosIdentity(
    projectFixture.createWorkosIdentityForOrganization(identity.organization, "reviewer"),
  );
  const created = await createJobTemplate({
    organizationId: organization.id,
    userId: user.id,
    body: {
      name: "TEP",
      description: "",
      head: "none",
      steps: [
        {
          id: "pe",
          step: "post_edit",
          assignment: { mode: "direct", workosUserId: editor.user.workosUserId },
          dueInHours: 24,
        },
        {
          id: "pr",
          step: "proofread",
          title: "Final read",
          assignment: { mode: "at_apply" },
          differentReviewer: "all_earlier",
        },
      ],
    },
  });
  if (!isOk(created)) throw new Error("template not created");
  return { organization, project, user, file, editor, proofreader, template: created.value };
}

async function templateJobs(templateId: string) {
  return db
    .select({
      id: schema.jobs.id,
      status: schema.jobs.status,
      afterJobId: schema.jobs.afterJobId,
      ownerUserId: schema.jobs.ownerUserId,
      createdByUserId: schema.jobs.createdByUserId,
      excludeAfterJobOwner: schema.jobs.excludeAfterJobOwner,
      excludeAllEarlierOwners: schema.jobs.excludeAllEarlierOwners,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(sql`${schema.jobs.inputPayload}->'metadata'->>'jobTemplateId' = ${templateId}`)
    .orderBy(schema.jobs.createdAt);
}

describe("applyJobTemplate", () => {
  it("makes one chain per language, each step after the one before", async () => {
    const { organization, project, user, file, editor, proofreader, template } = await setup();
    const result = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      userId: user.id,
      jobQueue,
      body: {
        projectId: project.id,
        sourceFileIds: [file.id],
        steps: {
          pr: { assignment: { mode: "direct", workosUserId: proofreader.user.workosUserId } },
        },
      },
    });
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.jobCount).toBe(4);
    expect(result.value.chains.map((chain) => chain.targetLocale)).toEqual(["fr-FR", "de-DE"]);
    for (const chain of result.value.chains) {
      const [edit, proofread] = chain.jobs;
      expect(edit).toMatchObject({ stepId: "pe", status: "waiting_for_review", after: null });
      expect(proofread).toMatchObject({ stepId: "pr", status: "queued", after: edit.id });
    }

    const jobs = await templateJobs(template.id);
    expect(jobs).toHaveLength(4);
    const byId = new Map(jobs.map((job) => [job.id, job]));
    const [chain] = result.value.chains;
    const edit = byId.get(chain.jobs[0].id)!;
    const proofread = byId.get(chain.jobs[1].id)!;
    expect(edit.ownerUserId).toBe(editor.user.id);
    // Whoever applied it is told what happens to its tasks.
    expect(jobs.map((job) => job.createdByUserId)).toEqual(jobs.map(() => user.id));
    expect(proofread).toMatchObject({
      ownerUserId: proofreader.user.id,
      afterJobId: edit.id,
      excludeAfterJobOwner: true,
      excludeAllEarlierOwners: true,
    });
    const metadata = (proofread.inputPayload as { metadata: Record<string, string> }).metadata;
    expect(metadata).toMatchObject({
      jobTemplateId: template.id,
      jobTemplateRevision: "1",
      jobTemplateStepId: "pr",
      jobChainId: chain.chainId,
      title: expect.stringMatching(/^Final read: messages\.json/),
    });
    expect((proofread.inputPayload as { targetLocales: string[] }).targetLocales).toEqual([
      "fr-FR",
    ]);
  });

  it("makes nothing in an archived project", async () => {
    const { organization, project, user, file, template } = await setup();
    await db
      .update(schema.projects)
      .set({ isActive: false })
      .where(eq(schema.projects.id, project.id));

    const result = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      userId: user.id,
      jobQueue,
      body: { projectId: project.id, sourceFileIds: [file.id] },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "project_archived" } });
    expect(await templateJobs(template.id)).toHaveLength(0);
  });

  it("keeps the workflow that applied it, so its author is told about the tasks", async () => {
    const { organization, project, file, template } = await setup();
    const result = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      visualWorkflowId: "workflow_1",
      jobQueue,
      body: {
        projectId: project.id,
        sourceFileIds: [file.id],
        steps: { pr: { assignment: { mode: "unassigned" } } },
      },
    });
    expect(isOk(result)).toBe(true);

    const jobs = await templateJobs(template.id);
    expect(jobs).toHaveLength(4);
    for (const job of jobs) {
      expect(job.createdByUserId).toBeNull();
      expect(job.inputPayload).toMatchObject({
        metadata: { jobTemplateId: template.id, visualWorkflowId: "workflow_1" },
      });
    }
  });

  it("starts each chain with a person's translate task when the template has one", async () => {
    const { organization, project, user, file, editor, proofreader } = await setup();
    const created = await createJobTemplate({
      organizationId: organization.id,
      userId: user.id,
      body: {
        name: "TP",
        description: "",
        head: "none",
        steps: [
          {
            id: "tr",
            step: "translate",
            assignment: { mode: "direct", workosUserId: editor.user.workosUserId },
          },
          {
            id: "pr",
            step: "proofread",
            assignment: { mode: "direct", workosUserId: proofreader.user.workosUserId },
          },
        ],
      },
    });
    if (!isOk(created)) throw new Error("template not created");

    const result = await applyJobTemplate({
      organizationId: organization.id,
      templateId: created.value.id,
      userId: user.id,
      jobQueue,
      body: { projectId: project.id, sourceFileIds: [file.id], targetLocales: ["fr-FR"] },
    });
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    const [translate, proofread] = result.value.chains[0].jobs;
    expect(translate).toMatchObject({
      stepId: "tr",
      kind: "translation",
      status: "waiting_for_review",
      after: null,
    });
    expect(proofread).toMatchObject({
      stepId: "pr",
      kind: "proofread",
      status: "queued",
      after: translate.id,
    });
    const [stored] = await db
      .select({ kind: schema.jobs.kind, inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, translate.id));
    expect(stored.kind).toBe("translation");
    expect((stored.inputPayload as { metadata: Record<string, string> }).metadata).toMatchObject({
      workflowTaskStep: "translate",
      title: expect.stringMatching(/^Translate: messages\.json/),
    });

    // A translate step goes first, and only without AI translation before it.
    const misplaced = await createJobTemplate({
      organizationId: organization.id,
      userId: user.id,
      body: {
        name: "PT",
        description: "",
        head: "none",
        steps: [
          { id: "pr", step: "proofread", assignment: { mode: "unassigned" } },
          { id: "tr", step: "translate", assignment: { mode: "unassigned" } },
        ],
      },
    });
    expect(isErr(misplaced) && misplaced.error.code).toBe("invalid_job_template_step_order");
    const toAi = await updateJobTemplate({
      organizationId: organization.id,
      templateId: created.value.id,
      userId: user.id,
      expectedRevision: 1,
      changes: { head: "ai_translate" },
    });
    expect(isErr(toAi) && toAi.error.code).toBe("invalid_job_template_step_order");
  });

  it("leaves a task without an owner when the named person's access leaves out its language", async () => {
    const { organization, project, user, file, editor, template } = await setup();
    await db.insert(schema.projectAccessGrants).values({
      organizationId: organization.id,
      projectId: project.id,
      userId: editor.user.id,
      locales: ["fr-FR"],
    });
    const result = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      userId: user.id,
      jobQueue,
      body: {
        projectId: project.id,
        sourceFileIds: [file.id],
        steps: { pr: { assignment: { mode: "unassigned" } } },
      },
    });
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    const owners = new Map(
      (await templateJobs(template.id)).map((job) => [job.id, job.ownerUserId]),
    );
    const editOwner = (locale: string) =>
      owners.get(result.value.chains.find((chain) => chain.targetLocale === locale)!.jobs[0].id);
    expect(editOwner("fr-FR")).toBe(editor.user.id);
    expect(editOwner("de-DE")).toBeNull();
  });

  it("returns the first apply again for the same idempotency key", async () => {
    const { organization, project, user, file, template } = await setup();
    const apply = (targetLocales: string[]) =>
      applyJobTemplate({
        organizationId: organization.id,
        templateId: template.id,
        userId: user.id,
        jobQueue,
        idempotencyKey: "run_1:step_1",
        body: {
          projectId: project.id,
          sourceFileIds: [file.id],
          targetLocales,
          steps: { pr: { assignment: { mode: "unassigned" } } },
        },
      });
    const first = await apply(["fr-FR"]);
    const second = await apply(["fr-FR"]);
    expect(isOk(first) && first.value.replayed).toBe(false);
    expect(isOk(second) && second.value.replayed).toBe(true);
    expect(isOk(second) && isOk(first) && second.value.chains).toEqual(
      isOk(first) && first.value.chains,
    );
    expect(await templateJobs(template.id)).toHaveLength(2);

    const different = await apply(["de-DE"]);
    expect(isErr(different) && different.error.code).toBe("idempotency_key_conflict");
  });

  it("cancels an AI job that cannot start, so its chain is not left waiting", async () => {
    const { organization, project, user, file, editor } = await setup();
    const created = await createJobTemplate({
      organizationId: organization.id,
      userId: user.id,
      body: {
        name: "MTPE",
        description: "",
        head: "ai_translate",
        steps: [
          {
            id: "pe",
            step: "post_edit",
            assignment: { mode: "direct", workosUserId: editor.user.workosUserId },
          },
        ],
      },
    });
    if (!isOk(created)) throw new Error("template not created");
    const apply = () =>
      applyJobTemplate({
        organizationId: organization.id,
        templateId: created.value.id,
        userId: user.id,
        jobQueue,
        idempotencyKey: "run_ai:step_1",
        body: { projectId: project.id, sourceFileIds: [file.id], targetLocales: ["fr-FR"] },
      });

    const result = await apply();
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    const [ai, edit] = result.value.chains[0].jobs;
    expect(ai).toMatchObject({ kind: "translation", status: "cancelled" });
    expect(edit).toMatchObject({ stepId: "pe", after: ai.id });

    const [aiJob] = await db
      .select({ status: schema.jobs.status, outcomePayload: schema.jobs.outcomePayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, ai.id));
    expect(aiJob).toMatchObject({
      status: "cancelled",
      outcomePayload: { code: "job_template_ai_translation_not_started" },
    });
    // A cancelled job opens nothing by itself; the apply opens the post-edit task without it.
    const [editJob] = await db
      .select({ status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, edit.id));
    expect(editJob?.status).toBe("waiting_for_review");

    // A retry with the same key replays the real status, not "queued".
    const replay = await apply();
    expect(isOk(replay) && replay.value.replayed).toBe(true);
    expect(isOk(replay) && replay.value.chains[0].jobs[0].status).toBe("cancelled");
  });

  it("makes nothing when a task cannot be made", async () => {
    const { organization, project, user, file, editor, template } = await setup();
    const sameAsEditor = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      userId: user.id,
      jobQueue,
      body: {
        projectId: project.id,
        sourceFileIds: [file.id],
        steps: { pr: { assignment: { mode: "direct", workosUserId: editor.user.workosUserId } } },
      },
    });
    expect(isErr(sameAsEditor) && sameAsEditor.error.code).toBe("job_template_same_assignee");

    // The first task's insert fails inside the transaction: none of the four is kept.
    const missingAfter = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      userId: user.id,
      jobQueue,
      body: {
        projectId: project.id,
        sourceFileIds: [file.id],
        after: "job_missing",
        steps: { pr: { assignment: { mode: "unassigned" } } },
      },
    });
    expect(isErr(missingAfter) && missingAfter.error.code).toBe("after_job_not_found");
    expect(await templateJobs(template.id)).toHaveLength(0);
  });

  it("makes nothing when a task would hold strings an unfinished task holds", async () => {
    const { organization, project, user, file, proofreader, template } = await setup();
    const apply = () =>
      applyJobTemplate({
        organizationId: organization.id,
        templateId: template.id,
        userId: user.id,
        jobQueue,
        body: {
          projectId: project.id,
          sourceFileIds: [file.id],
          steps: {
            pr: { assignment: { mode: "direct", workosUserId: proofreader.user.workosUserId } },
          },
        },
      });
    const first = await apply();
    if (!isOk(first)) throw new Error("first apply failed");
    const firstEdit = first.value.chains[0].jobs[0].id;

    // The same file again: its post-edit tasks clash with the first apply's, so none is made.
    const second = await apply();
    expect(isErr(second) && second.error).toMatchObject({
      code: "strings_in_active_task",
      details: { jobIds: [firstEdit] },
    });
    expect(await templateJobs(template.id)).toHaveLength(4);
  });

  it("chains the same step twice without the second clashing with the first", async () => {
    const { organization, project, user, file } = await setup();
    const created = await createJobTemplate({
      organizationId: organization.id,
      userId: user.id,
      body: {
        name: "Two reads",
        description: "",
        head: "none",
        steps: [
          { id: "pr", step: "proofread", assignment: { mode: "unassigned" } },
          {
            id: "pr_2",
            step: "proofread",
            title: "Final read",
            assignment: { mode: "unassigned" },
          },
        ],
      },
    });
    if (!isOk(created)) throw new Error("template not created");
    const result = await applyJobTemplate({
      organizationId: organization.id,
      templateId: created.value.id,
      userId: user.id,
      jobQueue,
      body: { projectId: project.id, sourceFileIds: [file.id] },
    });
    expect(isOk(result) ? result.value.jobCount : result.error).toBe(4);
  });

  it("checks without making anything on a dry run, and refuses a stale revision", async () => {
    const { organization, project, user, file, template } = await setup();
    const body = {
      projectId: project.id,
      sourceFileIds: [file.id],
      steps: { pr: { assignment: { mode: "unassigned" as const } } },
    };
    const dryRun = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      userId: user.id,
      jobQueue,
      dryRun: true,
      body,
    });
    expect(isOk(dryRun) && dryRun.value.chains[0].jobs.map((job) => job.status)).toEqual([
      "planned",
      "planned",
    ]);
    expect(await templateJobs(template.id)).toHaveLength(0);

    const stale = await applyJobTemplate({
      organizationId: organization.id,
      templateId: template.id,
      userId: user.id,
      jobQueue,
      body: { ...body, revision: 2 },
    });
    expect(isErr(stale) && stale.error.code).toBe("job_template_revision_conflict");
  });
  it("checks the hourly job rate once for the whole apply, on a dry run too", async () => {
    const { organization, project, user, file, template } = await setup();
    // The apply makes four tasks; leave room for three.
    const recentIds = Array.from(
      { length: MAX_JOBS_CREATED_PER_HOUR - 3 },
      () => `job_${randomUUID()}`,
    );
    await db.insert(schema.jobs).values(
      recentIds.map((id) => ({
        id,
        organizationId: organization.id,
        projectId: project.id,
        kind: "proofread" as const,
        status: "cancelled" as const,
        inputPayload: { sourceLocale: "en-US", targetLocales: ["fr-FR"], metadata: {} },
      })),
    );
    const apply = (dryRun: boolean) =>
      applyJobTemplate({
        organizationId: organization.id,
        templateId: template.id,
        userId: user.id,
        jobQueue,
        dryRun,
        body: {
          projectId: project.id,
          sourceFileIds: [file.id],
          steps: { pr: { assignment: { mode: "unassigned" } } },
        },
      });

    const dryRun = await apply(true);
    expect(isErr(dryRun) && dryRun.error.code).toBe("organization_job_budget_exceeded");
    const refused = await apply(false);
    expect(isErr(refused) && refused.error.code).toBe("organization_job_budget_exceeded");
    expect(await templateJobs(template.id)).toHaveLength(0);

    // Room for exactly four: every task is made.
    await db.delete(schema.jobs).where(inArray(schema.jobs.id, recentIds.slice(0, 1)));
    const applied = await apply(false);
    expect(isOk(applied) && applied.value.jobCount).toBe(4);
    expect(await templateJobs(template.id)).toHaveLength(4);
  });
});
