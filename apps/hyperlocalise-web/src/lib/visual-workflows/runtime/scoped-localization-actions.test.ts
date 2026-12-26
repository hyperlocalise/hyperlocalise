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

import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  enqueue: vi.fn(async (event: { jobId: string }) => ({ ids: [event.jobId] })),
  runProjectTranslationQaScan: vi.fn(),
}));

vi.mock("@/lib/reporting/task-analysis-start", () => ({
  startTaskAnalysis: vi.fn(async () => undefined),
}));
vi.mock("@/lib/activity-log/job-automation-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/job-automation-events")>()),
  enqueueJobCreatedActivity: vi.fn(async () => undefined),
  enqueueJobFailedActivity: vi.fn(async () => undefined),
  enqueueJobUpdatedActivity: vi.fn(async () => undefined),
}));
vi.mock("@/lib/billing/ai-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/ai-features")>()),
  ensureAiFeaturesAllowed: vi.fn(async () => ({ ok: true, value: undefined })),
}));
vi.mock("@/lib/workflow/queues", () => ({
  createTranslationJobEventQueue: () => ({ enqueue: mocks.enqueue }),
}));
vi.mock("@/lib/qa/run-project-qa-scan", () => ({
  runProjectTranslationQaScan: (...args: unknown[]) => mocks.runProjectTranslationQaScan(...args),
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { taskStepOfJob } from "@/lib/projects/jobs/person-task";
import { claimTask } from "@/lib/projects/jobs/task-audience";
import type { TranslationQaScanScope } from "@/lib/qa/types";

import type { VisualAssignmentRule, VisualWorkScope } from "../schema/types";
import { runQaChecksAction } from "./localization-actions";
import {
  runScopedCheckProgressAction,
  runScopedCreateTaskAction,
  runScopedMachineTranslateAction,
  runScopedQaChecksAction,
} from "./scoped-localization-actions";
import {
  insertWorkFile,
  insertWorkKey,
  insertWorkTranslation,
  setProjectTargetLocales,
  type WorkFileFixture,
} from "./work-scope.fixture";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await fixture.cleanup();
});

const TRIGGER_FILES: VisualWorkScope = {
  files: { mode: "trigger" },
  languages: { mode: "project" },
  strings: { state: "all" },
};

async function setUp() {
  const { identity: admin, organization, project } = await fixture.createStoredProjectFixture();
  await setProjectTargetLocales(project, ["fr-FR", "de-DE"]);
  const home = await insertWorkFile(project, "locales/home.json", { workflowRunId: "sync-1" });
  const checkout = await insertWorkFile(project, "locales/checkout.json", {
    workflowRunId: "sync-1",
  });
  const keys = {
    homeTitle: await insertWorkKey(project, home, "home.title", { words: 3 }),
    homeBody: await insertWorkKey(project, home, "home.body", { words: 10 }),
    checkoutPay: await insertWorkKey(project, checkout, "checkout.pay", { words: 2 }),
  };

  /** Adds a member with the role, in no team. "vendor" is a reviewer in a vendor team. */
  async function member(role: "translator" | "reviewer" | "vendor", name?: string) {
    const identity = fixture.createWorkosIdentityForOrganization(
      admin.organization,
      role === "vendor" ? "reviewer" : role,
    );
    await fixture.authHeadersFor(identity);
    if (role === "vendor") await fixture.joinVendorTeam(identity);
    const id = await fixture.getLocalUserId(identity.user.workosUserId);
    if (name) {
      const [firstName, lastName] = name.split(" ");
      await db.update(schema.users).set({ firstName, lastName }).where(eq(schema.users.id, id));
    }
    return { workosUserId: identity.user.workosUserId, id };
  }

  const triggerOf = (...files: WorkFileFixture[]) => ({
    projectId: project.id,
    batch: { id: "sync-1", source: "sync", commit: null, branch: "main" },
    files: files.map((file) => ({
      sourceFileId: file.sourceFileId,
      sourceFileVersionId: file.sourceFileVersionId,
      repositorySourceFileId: file.repositorySourceFileId,
      path: file.path,
      name: file.name,
    })),
  });
  const base = {
    organizationId: organization.id,
    projectId: project.id,
    scope: TRIGGER_FILES,
    trigger: triggerOf(home, checkout),
    nodes: {},
  };
  return { organization, project, home, checkout, keys, member, triggerOf, base };
}

async function jobsOfProject(projectId: string) {
  return db
    .select()
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(schema.jobs.createdAt, schema.jobs.id);
}

async function jobKeyIds(jobId: string) {
  const rows = await db
    .select({ id: schema.translationJobKeys.translationKeyId })
    .from(schema.translationJobKeys)
    .where(eq(schema.translationJobKeys.jobId, jobId));
  return rows.map((row) => row.id).toSorted();
}

async function jobTypes(jobIds: string[]) {
  const rows = await db
    .select({ jobId: schema.translationJobDetails.jobId, type: schema.translationJobDetails.type })
    .from(schema.translationJobDetails)
    .where(inArray(schema.translationJobDetails.jobId, jobIds));
  return new Map(rows.map((row) => [row.jobId, row.type]));
}

type ActionOutput = {
  jobId: string;
  jobIds: string[];
  count: number;
  status: string;
  assigned: boolean;
  scanCoversScopeOnly: boolean;
  tasks: { jobId: string; jobIds: string[]; language: string }[];
  work: { files: unknown[] };
};

function outputOf(result: Awaited<ReturnType<typeof runScopedCreateTaskAction>>) {
  if (!result.ok)
    throw new Error(`expected success, got ${result.error.code}: ${result.error.message}`);
  return result.output as unknown as ActionOutput;
}

describe("runScopedMachineTranslateAction", () => {
  it("translates several files into every language with one job on their strings", async () => {
    const { project, base, keys, home, checkout } = await setUp();
    const input = { ...base, useTranslationMemory: true, idempotencyKey: "run-1/translate/0" };

    const output = outputOf(await runScopedMachineTranslateAction(input));

    const jobs = await jobsOfProject(project.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: "translation", status: "queued" });
    expect(jobs[0]!.inputPayload).toMatchObject({
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      metadata: { workflowStepKey: "run-1/translate/0::all::0" },
    });
    expect((await jobTypes([jobs[0]!.id])).get(jobs[0]!.id)).toBe("keys");
    expect(await jobKeyIds(jobs[0]!.id)).toEqual(Object.values(keys).toSorted());
    expect(mocks.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: jobs[0]!.id, type: "keys" }),
    );
    expect(output).toEqual({
      work: {
        branch: "main",
        files: [
          { sourceFileId: home.sourceFileId, path: "locales/home.json", name: "home.json" },
          {
            sourceFileId: checkout.sourceFileId,
            path: "locales/checkout.json",
            name: "checkout.json",
          },
        ],
        languages: ["fr-FR", "de-DE"],
        counts: { files: 2, languages: 2, strings: 3, words: 15 },
      },
      jobs: [{ jobId: jobs[0]!.id, languages: ["fr-FR", "de-DE"], fileCount: 2 }],
      jobId: jobs[0]!.id,
      jobIds: [jobs[0]!.id],
      count: 1,
      status: "queued",
      targetLocales: ["fr-FR", "de-DE"],
      fileCount: 2,
      stringCount: 3,
    });

    // A retry of the step finds its job and makes no other.
    const again = outputOf(await runScopedMachineTranslateAction(input));
    expect(again.jobIds).toEqual([jobs[0]!.id]);
    expect(await jobsOfProject(project.id)).toHaveLength(1);
    expect(mocks.enqueue).toHaveBeenCalledTimes(1);
  });

  it("translates one whole file with a file job, as a step without a scope does", async () => {
    const { project, base, home, triggerOf } = await setUp();
    const input = {
      ...base,
      trigger: triggerOf(home),
      useTranslationMemory: false,
      idempotencyKey: "run-2/translate/0",
    };

    const output = outputOf(await runScopedMachineTranslateAction(input));

    const jobs = await jobsOfProject(project.id);
    expect(jobs).toHaveLength(1);
    expect((await jobTypes([jobs[0]!.id])).get(jobs[0]!.id)).toBe("file");
    expect(jobs[0]!.inputPayload).toMatchObject({
      sourceFileId: home.sourceFileId,
      targetLocales: ["fr-FR", "de-DE"],
      metadata: { workflowStepKey: "run-2/translate/0::all::0" },
    });
    expect(output).toMatchObject({ jobId: jobs[0]!.id, count: 1, fileCount: 1 });

    outputOf(await runScopedMachineTranslateAction(input));
    expect(await jobsOfProject(project.id)).toHaveLength(1);
  });

  it("translates only the chosen strings, and makes no job when none is left", async () => {
    const { project, base, keys } = await setUp();
    for (const locale of ["fr-FR", "de-DE"]) {
      await insertWorkTranslation(project, keys.homeTitle, locale, "approved");
      await insertWorkTranslation(project, keys.homeBody, locale, "draft");
    }
    await insertWorkTranslation(project, keys.checkoutPay, "fr-FR", "approved");
    const scope: VisualWorkScope = { ...TRIGGER_FILES, strings: { state: "untranslated" } };

    const output = outputOf(
      await runScopedMachineTranslateAction({ ...base, scope, useTranslationMemory: true }),
    );
    expect(output).toMatchObject({ count: 1, stringCount: 1, fileCount: 2 });
    expect(await jobKeyIds(output.jobId)).toEqual([keys.checkoutPay]);
    const [job] = await jobsOfProject(project.id);
    expect(job!.inputPayload).not.toHaveProperty("overwriteUnapproved");

    // "Not approved" asks the AI to redo translations that are not approved.
    const unapproved = outputOf(
      await runScopedMachineTranslateAction({
        ...base,
        scope: { ...TRIGGER_FILES, strings: { state: "unapproved" } },
        useTranslationMemory: true,
      }),
    );
    expect(await jobKeyIds(unapproved.jobId)).toEqual([keys.homeBody, keys.checkoutPay].toSorted());
    const [redo] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, unapproved.jobId));
    expect(redo!.inputPayload).toMatchObject({ overwriteUnapproved: true });

    await insertWorkTranslation(project, keys.checkoutPay, "de-DE", "approved");
    const nothing = outputOf(
      await runScopedMachineTranslateAction({ ...base, scope, useTranslationMemory: true }),
    );
    expect(nothing).toMatchObject({
      jobs: [],
      jobId: null,
      jobIds: [],
      count: 0,
      status: "skipped",
      stringCount: 0,
    });
  });

  it("on a retry, makes jobs only for the strings earlier jobs do not hold, whatever their order", async () => {
    const { project, base, keys, home, checkout, triggerOf } = await setUp();
    const scope: VisualWorkScope = { ...TRIGGER_FILES, strings: { state: "untranslated" } };
    const input = {
      ...base,
      scope,
      useTranslationMemory: true,
      idempotencyKey: "run-4/translate/0",
    };

    // The first attempt sees home.json alone and makes job 0 for its strings.
    const first = outputOf(
      await runScopedMachineTranslateAction({ ...input, trigger: triggerOf(home) }),
    );
    expect(await jobKeyIds(first.jobId)).toEqual([keys.homeTitle, keys.homeBody].toSorted());

    // Before the retry job 0 translated a string, and checkout.json joined the scope. Matched
    // by position the new plan's job 0 would be taken as made, and checkout.json left out.
    for (const locale of ["fr-FR", "de-DE"]) {
      await insertWorkTranslation(project, keys.homeTitle, locale, "draft");
    }
    const retried = outputOf(
      await runScopedMachineTranslateAction({ ...input, trigger: triggerOf(home, checkout) }),
    );
    const jobs = await jobsOfProject(project.id);
    expect(jobs).toHaveLength(2);
    expect(retried.jobIds).toEqual([first.jobId, jobs[1]!.id]);
    expect(await jobKeyIds(jobs[1]!.id)).toEqual([keys.checkoutPay]);
    expect(jobs[1]!.inputPayload).toMatchObject({
      metadata: { workflowStepKey: "run-4/translate/0::all::1" },
    });
    expect(retried.status).toBe("queued");

    // Every string of the scope is in a job now: another retry makes none.
    const again = outputOf(
      await runScopedMachineTranslateAction({ ...input, trigger: triggerOf(home, checkout) }),
    );
    expect(again.jobIds).toEqual(retried.jobIds);
    expect(await jobsOfProject(project.id)).toHaveLength(2);
  });

  it("fails when a job of an earlier attempt failed", async () => {
    const { base } = await setUp();
    const input = { ...base, useTranslationMemory: true, idempotencyKey: "run-3/translate/0" };
    const output = outputOf(await runScopedMachineTranslateAction(input));
    await db.update(schema.jobs).set({ status: "failed" }).where(eq(schema.jobs.id, output.jobId));

    const retried = await runScopedMachineTranslateAction(input);
    expect(retried).toMatchObject({ ok: false, error: { code: "translation_job_failed" } });
  });
});

describe("runScopedCreateTaskAction", () => {
  const rule = (overrides: Partial<VisualAssignmentRule>): VisualAssignmentRule => ({
    id: "rule",
    name: "",
    locales: "",
    jobTypes: [],
    assigneeIds: [],
    ...overrides,
  });

  it("makes one post-edit task per language and picks who by rules", async () => {
    const { project, base, keys, member } = await setUp();
    const camille = await member("translator", "Camille Martin");
    const jonas = await member("translator", "Jonas Weber");
    // A task across files is worked on through the project, so its owners can work in it.
    await db.insert(schema.projectAccessGrants).values(
      [camille, jonas].map((person) => ({
        organizationId: base.organizationId,
        projectId: project.id,
        userId: person.id,
        role: "translator" as const,
      })),
    );
    const translate = outputOf(
      await runScopedMachineTranslateAction({ ...base, useTranslationMemory: true }),
    );
    const input = {
      ...base,
      // The same files as the AI translate step before it.
      scope: { ...TRIGGER_FILES, files: { mode: "step" as const, nodeId: "translate" } },
      nodes: { translate },
      step: "edit" as const,
      assigneeWorkosUserId: "",
      title: "",
      dueAt: "2026-05-01T17:00:00Z",
      afterJobId: translate.jobId as string,
      assignmentMode: "rules" as const,
      rules: [
        rule({ id: "french", locales: "fr", assigneeIds: [camille.workosUserId] }),
        rule({ id: "big", locales: "de", minSize: 1000, assigneeIds: [camille.workosUserId] }),
      ],
      fallbackAssigneeIds: [jonas.workosUserId],
      visualWorkflowId: undefined,
      nodeId: "assign",
      idempotencyKey: "run-1/assign/0",
    };

    const output = outputOf(await runScopedCreateTaskAction(input));

    expect(output.count).toBe(2);
    expect(output.tasks).toEqual([
      {
        jobId: expect.any(String),
        jobIds: [expect.any(String)],
        language: "fr-FR",
        languages: ["fr-FR"],
        fileCount: 2,
        fileNames: ["home.json", "checkout.json"],
        assigneeId: camille.workosUserId,
        assigneeName: "Camille Martin",
        dueAt: "2026-05-01T17:00:00.000Z",
        step: "edit",
      },
      {
        jobId: expect.any(String),
        jobIds: [expect.any(String)],
        language: "de-DE",
        languages: ["de-DE"],
        fileCount: 2,
        fileNames: ["home.json", "checkout.json"],
        // German is 15 words, under the rule's size, so the fallback takes it.
        assigneeId: jonas.workosUserId,
        assigneeName: "Jonas Weber",
        dueAt: "2026-05-01T17:00:00.000Z",
        step: "edit",
      },
    ]);
    expect(output).toMatchObject({
      jobId: output.tasks[0].jobId,
      jobIds: [output.tasks[0].jobId, output.tasks[1].jobId],
      step: "edit",
      assigned: true,
      claimable: false,
      targetLocales: ["fr-FR", "de-DE"],
      work: { counts: { files: 2, languages: 2, strings: 3, words: 15 } },
    });

    const [french] = await db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.id, output.tasks[0].jobId));
    // One task on the strings of both files: a post-edit task that waits for the AI job.
    expect(french).toMatchObject({
      kind: "proofread",
      status: "queued",
      ownerUserId: camille.id,
      afterJobId: translate.jobId,
    });
    expect(french!.inputPayload).toEqual({
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      metadata: {
        title: "Post-edit 2 files (fr-FR)",
        workflowTaskStep: "edit",
        workflowStepKey: "run-1/assign/0::lang:fr-FR::0",
      },
    });
    expect((await jobTypes([french!.id])).get(french!.id)).toBe("keys");
    expect(await jobKeyIds(french!.id)).toEqual(Object.values(keys).toSorted());

    // A retry makes nothing twice and reports the same tasks.
    const again = outputOf(await runScopedCreateTaskAction(input));
    expect(again.tasks).toEqual(output.tasks);
    expect(await jobsOfProject(project.id)).toHaveLength(3);
  });

  it("gives each language's task only the strings that language still needs", async () => {
    const { project, base, keys } = await setUp();
    await insertWorkTranslation(project, keys.homeTitle, "fr-FR", "approved");
    await insertWorkTranslation(project, keys.homeBody, "fr-FR", "approved");
    await insertWorkTranslation(project, keys.homeBody, "de-DE", "approved");
    for (const locale of ["fr-FR", "de-DE"]) {
      await insertWorkTranslation(project, keys.checkoutPay, locale, "approved");
    }

    const output = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        scope: { ...TRIGGER_FILES, strings: { state: "untranslated" } },
        step: "proofread",
        assigneeWorkosUserId: "",
        title: "",
      }),
    );
    // French is fully translated, so only German gets a task, on its one missing string.
    expect(output.tasks).toHaveLength(1);
    expect(output.tasks[0]).toMatchObject({
      language: "de-DE",
      fileCount: 1,
      fileNames: ["home.json"],
      assigneeId: null,
      assigneeName: null,
    });
    expect(await jobKeyIds(output.jobId)).toEqual([keys.homeTitle]);
    expect(output.assigned).toBe(false);
  });

  it("on a retry, gives a task only the strings the unit's earlier tasks do not hold", async () => {
    const { project, base, keys, home, checkout, triggerOf } = await setUp();
    const input = {
      ...base,
      scope: { ...TRIGGER_FILES, strings: { state: "untranslated" } } satisfies VisualWorkScope,
      step: "proofread" as const,
      split: "language" as const,
      assigneeWorkosUserId: "",
      title: "",
      idempotencyKey: "run-13/assign/0",
    };

    const first = outputOf(await runScopedCreateTaskAction({ ...input, trigger: triggerOf(home) }));
    expect(first.tasks.map((task: { language: string }) => task.language)).toEqual([
      "fr-FR",
      "de-DE",
    ]);

    // French translated a string of home.json meanwhile, and checkout.json joined the scope.
    await insertWorkTranslation(project, keys.homeTitle, "fr-FR", "draft");
    const retried = outputOf(
      await runScopedCreateTaskAction({ ...input, trigger: triggerOf(home, checkout) }),
    );
    expect(await jobsOfProject(project.id)).toHaveLength(4);
    for (const [index, task] of (retried.tasks as Array<{ jobIds: string[] }>).entries()) {
      // The task of the first attempt stays first; the new one holds checkout.json alone.
      expect(task.jobIds[0]).toBe(first.tasks[index].jobId);
      expect(task.jobIds).toHaveLength(2);
      expect(await jobKeyIds(task.jobIds[1]!)).toEqual([keys.checkoutPay]);
    }

    const again = outputOf(
      await runScopedCreateTaskAction({ ...input, trigger: triggerOf(home, checkout) }),
    );
    expect(again.tasks).toEqual(retried.tasks);
    expect(await jobsOfProject(project.id)).toHaveLength(4);
  });

  it("makes a named owner who cannot work in the project a task per file", async () => {
    const { base, member } = await setUp();
    // Reaches a task on a file through the task; a task across files would be out of reach.
    const outsider = await member("reviewer");
    const output = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        step: "proofread",
        assigneeWorkosUserId: outsider.workosUserId,
        title: "",
        idempotencyKey: "run-12/assign/0",
      }),
    );
    expect(output.count).toBe(2);
    expect(output.tasks[0].jobIds).toHaveLength(2);
    expect([...(await jobTypes(output.jobIds)).values()].every((type) => type !== "keys")).toBe(
      true,
    );
    expect(output.assigned).toBe(true);
  });

  it("makes one task across files for each language when people claim it", async () => {
    const { project, base, member } = await setUp();
    const reviewer = await member("reviewer");
    // In the task's people, but with no way into the project.
    const stranger = await member("reviewer");
    await db.insert(schema.projectAccessGrants).values({
      organizationId: base.organizationId,
      projectId: project.id,
      userId: reviewer.id,
      role: "translator",
    });
    const input = {
      ...base,
      step: "proofread" as const,
      assigneeWorkosUserId: "",
      title: "",
      assignmentMode: "claim" as const,
      assignTo: [
        {
          id: "audience-1",
          kind: "user" as const,
          value: `${reviewer.workosUserId}, ${stranger.workosUserId}`,
        },
      ],
      idempotencyKey: "run-4/assign/0",
    };

    const output = outputOf(await runScopedCreateTaskAction(input));

    expect(output.count).toBe(2);
    expect(output.tasks[0]).toMatchObject({
      language: "fr-FR",
      fileCount: 2,
      assigneeId: null,
    });
    expect(output.tasks[0].jobIds).toHaveLength(1);
    expect(output.jobIds).toHaveLength(2);
    expect(output).toMatchObject({ assigned: false, claimable: true });
    const types = await jobTypes(output.jobIds);
    expect([...types.values()]).toEqual(["keys", "keys"]);
    const jobs = await jobsOfProject(project.id);
    expect(jobs.every((job) => job.assignmentMode === "claim")).toBe(true);
    expect(await jobKeyIds(output.jobIds[0])).toHaveLength(3);

    outputOf(await runScopedCreateTaskAction(input));
    expect(await jobsOfProject(project.id)).toHaveLength(2);

    // A task across files is worked on through the project: of the people it is for, the one
    // who can work in the project takes it, and the one who cannot is refused.
    const refused = await claimTask({
      organizationId: base.organizationId,
      jobId: output.jobIds[0],
      userId: stranger.id,
    });
    expect(refused).toMatchObject({ ok: false, error: { code: "not_in_task_audience" } });
    const claimed = await claimTask({
      organizationId: base.organizationId,
      jobId: output.jobIds[0],
      userId: reviewer.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    const [taken] = (await jobsOfProject(project.id)).filter((job) => job.id === output.jobIds[0]);
    expect(taken?.ownerUserId).toBe(reviewer.id);
  });

  it("makes each task of a later step wait for the earlier task of its file and language", async () => {
    const { project, base, member } = await setUp();
    const translator = await member("translator");
    const reviewer = await member("reviewer");
    const claimBy = (workosUserId: string) => ({
      ...base,
      assigneeWorkosUserId: "",
      title: "",
      assignmentMode: "claim" as const,
      assignTo: [{ id: "audience-1", kind: "user" as const, value: workosUserId }],
    });

    const translate = outputOf(
      await runScopedCreateTaskAction({
        ...claimBy(translator.workosUserId),
        step: "translate",
        idempotencyKey: "run-9/translate/0",
      }),
    );
    // One translate task for each language, across both files, for a person and not for AI.
    expect(translate.jobIds).toHaveLength(2);
    expect([...(await jobTypes(translate.jobIds)).values()]).toEqual(["keys", "keys"]);

    const edit = outputOf(
      await runScopedCreateTaskAction({
        ...claimBy(reviewer.workosUserId),
        step: "edit",
        // As a setting gives a list of ids.
        afterJobId: translate.jobIds.join(", "),
        idempotencyKey: "run-9/edit/0",
      }),
    );
    expect(edit.jobIds).toHaveLength(2);

    const jobs = await jobsOfProject(project.id);
    const byId = new Map(jobs.map((job) => [job.id, job]));
    for (const jobId of translate.jobIds as string[]) {
      const job = byId.get(jobId)!;
      expect(job).toMatchObject({ kind: "translation", status: "waiting_for_review" });
      expect(taskStepOfJob(job)).toBe("translate");
    }
    const languageOf = (jobId: string) =>
      (byId.get(jobId)!.inputPayload as { targetLocales: string[] }).targetLocales.join(",");
    for (const jobId of edit.jobIds as string[]) {
      const job = byId.get(jobId)!;
      expect(job.status).toBe("queued");
      expect(translate.jobIds).toContain(job.afterJobId);
      expect(languageOf(job.afterJobId!)).toBe(languageOf(jobId));
    }

    const missing = await runScopedCreateTaskAction({
      ...claimBy(reviewer.workosUserId),
      step: "proofread",
      afterJobId: "job_that_is_not_there",
      idempotencyKey: "run-9/proofread/0",
    });
    expect(missing).toMatchObject({ ok: false, error: { code: "after_job_not_found" } });
  });

  it("divides a task across files when the tasks before it were per file", async () => {
    const { project, base, keys, home, checkout, member } = await setUp();
    const outsider = await member("reviewer");
    const reviewer = await member("reviewer");
    await db.insert(schema.projectAccessGrants).values({
      organizationId: base.organizationId,
      projectId: project.id,
      userId: reviewer.id,
      role: "translator",
    });
    // Per file: the owner cannot work in the project.
    const edit = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        step: "edit",
        assigneeWorkosUserId: outsider.workosUserId,
        title: "",
        idempotencyKey: "run-13/edit/0",
      }),
    );
    expect(edit.jobIds).toHaveLength(4);

    const proofread = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        step: "proofread",
        assigneeWorkosUserId: reviewer.workosUserId,
        title: "",
        afterJobId: edit.jobIds.join(", "),
        differentReviewer: true,
        idempotencyKey: "run-13/proofread/0",
      }),
    );
    // Each task waits for the edit of its own file and language, never another file's.
    expect(proofread.jobIds).toHaveLength(4);
    const byId = new Map((await jobsOfProject(project.id)).map((job) => [job.id, job]));
    const payloadOf = (jobId: string) =>
      byId.get(jobId)!.inputPayload as { targetLocales: string[]; sourceFileId?: string };
    const fileOfKey = new Map([
      [keys.homeTitle, home.sourceFileId],
      [keys.homeBody, home.sourceFileId],
      [keys.checkoutPay, checkout.sourceFileId],
    ]);
    for (const jobId of proofread.jobIds as string[]) {
      const after = byId.get(jobId)!.afterJobId!;
      expect(edit.jobIds).toContain(after);
      expect(payloadOf(after).targetLocales).toEqual(payloadOf(jobId).targetLocales);
      const files = new Set((await jobKeyIds(jobId)).map((key) => fileOfKey.get(key)));
      expect([...files]).toEqual([payloadOf(after).sourceFileId]);
    }

    // A retry finds every task it made.
    const again = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        step: "proofread",
        assigneeWorkosUserId: reviewer.workosUserId,
        title: "",
        afterJobId: edit.jobIds.join(", "),
        differentReviewer: true,
        idempotencyKey: "run-13/proofread/0",
      }),
    );
    expect(new Set(again.jobIds)).toEqual(new Set(proofread.jobIds));
  });

  it("makes a task per file for a vendor, and one translate task across files", async () => {
    const { base, member } = await setUp();
    const vendor = await member("vendor");

    const forVendor = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        split: "all",
        step: "edit",
        assigneeWorkosUserId: vendor.workosUserId,
        title: "",
      }),
    );
    expect(forVendor.count).toBe(1);
    expect(forVendor.tasks[0]).toMatchObject({
      language: "fr-FR, de-DE",
      languages: ["fr-FR", "de-DE"],
      fileCount: 2,
      assigneeId: vendor.workosUserId,
    });
    expect(forVendor.tasks[0].jobIds).toHaveLength(2);
    expect([...(await jobTypes(forVendor.jobIds)).values()]).toEqual(["file", "file"]);

    const translate = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        split: "all",
        step: "translate",
        assigneeWorkosUserId: "",
        title: "",
      }),
    );
    expect([...(await jobTypes(translate.jobIds)).values()]).toEqual(["keys"]);
    // One string, one person per step and language: end the vendor's edit tasks first.
    await db
      .update(schema.jobs)
      .set({ status: "cancelled" })
      .where(inArray(schema.jobs.id, forVendor.jobIds as string[]));

    // People and teams with a vendor among them still get a task for each file.
    const forVendors = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        split: "all",
        step: "edit",
        assigneeWorkosUserId: "",
        title: "",
        assignmentMode: "claim",
        assignTo: [{ id: "audience-1", kind: "user", value: vendor.workosUserId }],
        idempotencyKey: "run-8/vendors/0",
      }),
    );
    expect([...(await jobTypes(forVendors.jobIds)).values()]).toEqual(["file", "file"]);
  });

  it("makes a task on a file for a unit of one whole file", async () => {
    const { base, home, triggerOf, member } = await setUp();
    const reviewer = await member("reviewer");

    const output = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        trigger: triggerOf(home),
        split: "file_and_language",
        step: "proofread",
        assigneeWorkosUserId: reviewer.workosUserId,
        title: "",
      }),
    );
    expect(output.count).toBe(2);
    expect(output.tasks.map((task: { language: string }) => task.language)).toEqual([
      "fr-FR",
      "de-DE",
    ]);
    expect([...(await jobTypes(output.jobIds)).values()]).toEqual(["file", "file"]);
    expect(output.assigned).toBe(true);
  });

  it("stops when rules name nobody", async () => {
    const { base } = await setUp();
    const result = await runScopedCreateTaskAction({
      ...base,
      step: "edit",
      assigneeWorkosUserId: "",
      title: "",
      assignmentMode: "rules",
      rules: [rule({ locales: "fr" })],
      fallbackAssigneeIds: [],
    });
    expect(result).toMatchObject({ ok: false, error: { code: "missing_assignment_rules" } });
  });
});

describe("runScopedCheckProgressAction", () => {
  it("counts the scope's files and languages, or its chosen strings", async () => {
    const { project, base, keys, home, triggerOf } = await setUp();
    await insertWorkKey(project, home, "home.hidden", { isHidden: true });
    await insertWorkTranslation(project, keys.homeTitle, "fr-FR", "approved");
    await insertWorkTranslation(project, keys.homeBody, "fr-FR", "draft");
    await insertWorkTranslation(project, keys.checkoutPay, "fr-FR", "approved");

    const everything = outputOf(await runScopedCheckProgressAction({ ...base, jobId: "" }));
    expect(everything).toMatchObject({
      total: 6,
      approved: 2,
      needsReview: 1,
      untranslated: 3,
      isTranslated: false,
    });

    const french = outputOf(
      await runScopedCheckProgressAction({
        ...base,
        trigger: triggerOf(home),
        scope: { ...TRIGGER_FILES, languages: { mode: "only", locales: ["fr"] } },
        jobId: "",
      }),
    );
    expect(french).toMatchObject({ total: 2, approved: 1, needsReview: 1, isTranslated: true });
    expect(french.work.files).toHaveLength(1);

    const chosen = outputOf(
      await runScopedCheckProgressAction({
        ...base,
        scope: {
          ...TRIGGER_FILES,
          languages: { mode: "only", locales: ["fr-FR"] },
          strings: { state: "all", keys: ["home.title", "checkout.pay"] },
        },
        jobId: "",
      }),
    );
    expect(chosen).toMatchObject({ total: 2, approved: 2, isApproved: true });

    const missingJob = await runScopedCheckProgressAction({ ...base, jobId: "job_missing" });
    expect(missingJob).toMatchObject({ ok: false, error: { code: "job_not_found" } });
  });

  it("follows the strings a state names until they are done", async () => {
    const { project, base, keys } = await setUp();
    // "Untranslated" names the strings to follow; once all are done the check says so.
    for (const locale of ["fr-FR", "de-DE"]) {
      for (const key of [keys.homeTitle, keys.homeBody, keys.checkoutPay]) {
        await insertWorkTranslation(project, key, locale, "approved");
      }
    }
    const followed = outputOf(
      await runScopedCheckProgressAction({
        ...base,
        scope: { ...TRIGGER_FILES, strings: { state: "untranslated" } },
        jobId: "",
      }),
    );
    expect(followed).toMatchObject({ total: 6, approved: 6, isTranslated: true });
  });
});

describe("runScopedQaChecksAction", () => {
  it("scans only the scope's files, strings and languages", async () => {
    const { project, base, home, checkout, keys, triggerOf } = await setUp();
    const [run] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: project.organizationId,
        projectId: project.id,
        trigger: "manual",
        summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
      })
      .returning({ id: schema.translationQaRuns.id });
    mocks.runProjectTranslationQaScan.mockResolvedValue({ ok: true, runId: run!.id });
    const scope: VisualWorkScope = {
      ...TRIGGER_FILES,
      languages: { mode: "only", locales: ["fr-FR"] },
    };

    const one = outputOf(
      await runScopedQaChecksAction({ ...base, scope, trigger: triggerOf(home) }),
    );
    expect(mocks.runProjectTranslationQaScan).toHaveBeenLastCalledWith(
      expect.objectContaining({
        projectId: project.id,
        scope: { repositorySourceFileId: home.repositorySourceFileId, targetLocales: ["fr-FR"] },
      }),
    );
    expect(one).toMatchObject({
      runId: run!.id,
      targetLocales: ["fr-FR"],
      scanCoversScopeOnly: true,
      work: { counts: { files: 1, languages: 1 } },
    });

    // Two files of a project with three: the third is not part of the scan.
    const other = await insertWorkFile(project, "locales/other.json", { workflowRunId: "sync-1" });
    await insertWorkKey(project, other, "other.title", { words: 1 });
    const several = outputOf(await runScopedQaChecksAction({ ...base, scope }));
    expect(mocks.runProjectTranslationQaScan).toHaveBeenLastCalledWith(
      expect.objectContaining({
        scope: {
          repositorySourceFileIds: expect.arrayContaining([
            home.repositorySourceFileId,
            checkout.repositorySourceFileId,
          ]),
          targetLocales: ["fr-FR"],
        },
      }),
    );
    expect(
      (mocks.runProjectTranslationQaScan.mock.lastCall![0] as { scope: TranslationQaScanScope })
        .scope.repositorySourceFileIds,
    ).toHaveLength(2);
    expect(several.scanCoversScopeOnly).toBe(true);

    // Chosen strings narrow the scan to those strings.
    const chosen = outputOf(
      await runScopedQaChecksAction({
        ...base,
        scope: { ...scope, strings: { state: "all", keys: ["home.title", "checkout.pay"] } },
      }),
    );
    const chosenScope = (
      mocks.runProjectTranslationQaScan.mock.lastCall![0] as { scope: TranslationQaScanScope }
    ).scope;
    expect(chosenScope.translationKeyIds).toHaveLength(2);
    expect(chosenScope.translationKeyIds).toEqual(
      expect.arrayContaining([keys.homeTitle, keys.checkoutPay]),
    );
    expect(chosen.scanCoversScopeOnly).toBe(true);

    const noStrings = await runScopedQaChecksAction({
      ...base,
      scope: { ...scope, strings: { state: "all", keys: ["missing.key"] } },
    });
    expect(noStrings).toMatchObject({ ok: false, error: { code: "qa_scope_empty" } });

    const empty = await runScopedQaChecksAction({ ...base, scope, trigger: triggerOf() });
    expect(empty).toMatchObject({ ok: false, error: { code: "qa_scope_empty" } });
  });

  it("checks only a finished task's own strings when the task covers several files", async () => {
    const { project, base } = await setUp();
    const task = outputOf(
      await runScopedCreateTaskAction({
        ...base,
        step: "edit",
        assigneeWorkosUserId: "",
        title: "",
      }),
    );
    const [french] = task.tasks as Array<{ jobId: string; language: string }>;
    // Strings of another file, which the task does not hold.
    const other = await insertWorkFile(project, "locales/other.json", { workflowRunId: "sync-2" });
    await insertWorkKey(project, other, "other.title", { words: 1 });
    const [run] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: project.organizationId,
        projectId: project.id,
        trigger: "manual",
        summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
      })
      .returning({ id: schema.translationQaRuns.id });
    mocks.runProjectTranslationQaScan.mockResolvedValue({ ok: true, runId: run!.id });
    const check = () =>
      runQaChecksAction({
        organizationId: base.organizationId,
        projectId: project.id,
        jobId: french!.jobId,
      });

    expect(outputOf(await check())).toMatchObject({ targetLocales: [french!.language] });
    const { scope } = mocks.runProjectTranslationQaScan.mock.lastCall![0] as {
      scope: TranslationQaScanScope;
    };
    expect(scope).toEqual({
      translationKeyIds: expect.any(Array),
      targetLocales: [french!.language],
    });
    expect(scope.translationKeyIds!.toSorted()).toEqual(
      (await jobKeyIds(french!.jobId)).toSorted(),
    );

    // A task whose strings are all gone has nothing to check, which is not a pass.
    await db
      .delete(schema.translationJobKeys)
      .where(eq(schema.translationJobKeys.jobId, french!.jobId));
    expect(await check()).toMatchObject({ ok: false, error: { code: "qa_scope_empty" } });
  });

  it("scans the whole project, strings with no file too, when the scope is the project", async () => {
    const { project, base } = await setUp();
    const [run] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: project.organizationId,
        projectId: project.id,
        trigger: "manual",
        summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
      })
      .returning({ id: schema.translationQaRuns.id });
    mocks.runProjectTranslationQaScan.mockResolvedValue({ ok: true, runId: run!.id });
    const scope: VisualWorkScope = {
      files: { mode: "project" },
      languages: { mode: "only", locales: ["fr-FR"] },
      strings: { state: "all" },
    };

    const whole = outputOf(await runScopedQaChecksAction({ ...base, scope }));

    // No file filter: a file filter would leave out strings made by the API or key jobs.
    expect(mocks.runProjectTranslationQaScan).toHaveBeenLastCalledWith(
      expect.objectContaining({ projectId: project.id, scope: { targetLocales: ["fr-FR"] } }),
    );
    expect(whole.scanCoversScopeOnly).toBe(true);

    // Chosen strings still narrow it.
    await runScopedQaChecksAction({
      ...base,
      scope: { ...scope, strings: { state: "all", keys: ["home.title"] } },
    });
    const narrowed = (
      mocks.runProjectTranslationQaScan.mock.lastCall![0] as { scope: TranslationQaScanScope }
    ).scope;
    expect(narrowed.translationKeyIds).toHaveLength(1);
  });
});
