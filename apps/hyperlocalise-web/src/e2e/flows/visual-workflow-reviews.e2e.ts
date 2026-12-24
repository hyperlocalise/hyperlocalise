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
/**
 * The workflow templates that give people work: MTPE, TEP, Two-step review, Review done and the QA gate. Each
 * starts from a real upload, and its tasks are done by the people who get them. The scheduled jobs
 * that start a sync's run, open tasks and go on with waiting runs are global, so this flow is in
 * SERIAL_FLOWS.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq, isNull } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsCreatePageViewMessages as createPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-create-page-view.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";
import { DEFAULT_QA_SCORING_POLICY } from "@/lib/qa/qa-scoring";
import { taskStepOfJob } from "@/lib/projects/jobs/person-task";
import type { QaDomain } from "@/lib/qa/quality-domains";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { readTranslations, seedSourceFile } from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import { waitForFileJob } from "../helpers/file-job-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { readJob } from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { createTeam } from "../helpers/library-fixture";
import {
  announceChanges,
  expectNotices,
  joinTeam,
  markDone,
  openTask,
  requestAs,
} from "../helpers/person-task-fixture";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import {
  openWorkflowEditor,
  patchWorkflow,
  readStepRuns,
  readStepStatuses,
  readWorkflow,
  readWorkflowRuns,
  requestPublish,
  statusSwitch,
  waitForWorkflowRuns,
  type WorkflowDefinition,
} from "../helpers/visual-workflow-fixture";

/** Several people work in turn, and a sync's run starts a minute after its last file. */
const TEST_TIMEOUT_MS = 900_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
/** A sync counts as over once nothing was uploaded for a minute. */
const SYNC_OVER = { timeout: 180_000, interval: 5_000 };
/** The QA gate looks at its job once a minute, and the step after it runs a QA scan. */
const RESUMED = { timeout: 300_000, interval: 5_000 };
const RESUME_CRON = "github-repository-automation-dispatch";
const HOUR_MS = 3_600_000;
/**
 * The templates gather their Slack messages for five minutes, so no message is sent during a
 * test: what each step has queued for this channel is read from the database.
 */
const SLACK_CHANNEL = "C0E2EREVIEWS";
/** The AI mock leaves this text as it is, and a translation equal to its source fails QA here. */
const UNTRANSLATABLE = "MOCK_AI_KEEP Track your parcel";

type TemplateTitle = Parameters<typeof uiText>[0];
type Setup = Awaited<ReturnType<typeof setUp>>;

/** A signed-in admin with an API key and a French and German project. */
async function setUp() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionReviewProject(owner);
  const { secret } = await createApiKey(page, owner);
  const add = (firstName: string, role: OrganizationMembershipRole) =>
    addTeammate(owner, project.organizationId, role, { firstName, lastName: "Reviewtest" });
  return { page, owner, project, secret, add };
}

/** A project where a translation that is the same as its source fails QA. */
async function provisionReviewProject(
  owner: Parameters<typeof provisionNativeProjectFixture>[0],
  domain: QaDomain = "general",
) {
  const project = await provisionNativeProjectFixture(owner, "Workflow reviews E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  await db
    .update(schema.projects)
    .set({
      qaCheckPolicy: { ...DEFAULT_QA_POLICY, same_as_source: { enabled: true, severity: "error" } },
      qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, domain },
    })
    .where(eq(schema.projects.id, project.projectId));
  return project;
}

/** Starts a workflow from its card on the New automation page, and returns the draft's ID. */
async function startFromTemplate(
  page: Page,
  project: NativeProjectFixture,
  title: TemplateTitle,
): Promise<string> {
  await openPage(
    page,
    organizationPath(project.organizationSlug, "/automations/create"),
    "page-automations-create",
  );
  await waitForSettledPage(page);
  await page.getByRole("button", { name: uiText(title), exact: true }).click();
  await page.waitForURL(/\/visual-workflows\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/**
 * Makes the choices a template leaves to the person: a channel for every Slack step, and these
 * settings by step ID. Then publishes it. Before that, publishing is refused.
 */
async function finishTemplate(
  page: Page,
  project: NativeProjectFixture,
  workflowId: string,
  choices: Record<string, Record<string, unknown>> = {},
) {
  expect(await requestPublish(page, project, workflowId)).toMatchObject({
    status: 400,
    body: { error: "invalid_graph" },
  });
  const definition = (await readWorkflow(workflowId)).definition as WorkflowDefinition;
  expect(definition.nodes.map(({ id }) => id)).toEqual(
    expect.arrayContaining(Object.keys(choices)),
  );
  await patchWorkflow(page, project, workflowId, {
    definition: {
      ...definition,
      nodes: definition.nodes.map((node) => ({
        ...node,
        config: {
          ...(node.config as Record<string, unknown>),
          ...(node.type === "action.notify_slack" ? { channelId: SLACK_CHANNEL } : {}),
          ...choices[node.id],
        },
      })),
    },
  });
  const published = await requestPublish(page, project, workflowId);
  expect(published.status, JSON.stringify(published.body)).toBe(200);
}

const byLanguage = (locales: string, person: Teammate) => ({
  id: `rule-${locales}`,
  name: `Rule for ${locales}`,
  locales,
  jobTypes: [],
  assigneeIds: [person.identity.workosUserId],
});

/** Publishes the MTPE template: French goes to one person, every other language to another. */
async function publishMtpe({ page, project }: Setup, french: Teammate, others: Teammate) {
  const id = await startFromTemplate(page, project, createPageMessages.workflowTemplateMtpeTitle);
  await finishTemplate(page, project, id, {
    create_task: {
      rules: [byLanguage("fr", french)],
      fallbackAssigneeIds: [others.identity.workosUserId],
    },
  });
  return id;
}

async function publishReviewDone({ page, project }: Setup) {
  const id = await startFromTemplate(
    page,
    project,
    createPageMessages.workflowTemplateReviewDoneTitle,
  );
  await finishTemplate(page, project, id);
  return id;
}

/** Uploads files as one sync does: source text by string key, by file name. */
async function sync(
  { secret }: Pick<Setup, "secret">,
  { projectId }: NativeProjectFixture,
  files: Record<string, Record<string, string>>,
) {
  const batchId = `sync-${randomUUID()}`;
  for (const [name, strings] of Object.entries(files)) {
    const path = `locales/en/${name}`;
    await uploadSourceFile(
      secret,
      projectId,
      path,
      JSON.stringify(strings),
      name,
      undefined,
      batchId,
    );
  }
  return batchId;
}

/** Waits until a sync has been offered to the workflows, once a minute has passed without a file. */
async function waitForSyncOver(batchId: string) {
  const versions = schema.repositorySourceFileVersions;
  await vi.waitFor(async () => {
    await runCron("job-change-events");
    const waiting = await db
      .select({ id: versions.id })
      .from(versions)
      .where(
        and(eq(versions.workflowRunId, batchId), isNull(versions.automationBatchDispatchedAt)),
      );
    expect(waiting).toEqual([]);
  }, SYNC_OVER);
}

type Task = {
  id: string;
  title: string;
  step: string;
  language: string;
  status: string;
  ownerUserId: string | null;
  afterJobId: string | null;
  dueAt: Date | null;
  createdAt: Date;
};

/** The project's tasks for people, oldest first. */
async function readTasks({ projectId }: NativeProjectFixture): Promise<Task[]> {
  const rows = await db
    .select({
      id: schema.jobs.id,
      status: schema.jobs.status,
      ownerUserId: schema.jobs.ownerUserId,
      afterJobId: schema.jobs.afterJobId,
      dueAt: schema.jobs.dueAt,
      createdAt: schema.jobs.createdAt,
      kind: schema.jobs.kind,
      assigneeType: schema.jobs.assigneeType,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(asc(schema.jobs.createdAt), asc(schema.jobs.id));
  return rows.flatMap((job) => {
    const step = taskStepOfJob(job);
    if (!step) return [];
    const { metadata, targetLocales } = job.inputPayload as {
      metadata?: { title?: string };
      targetLocales: string[];
    };
    return [{ ...job, title: metadata?.title ?? "", step, language: targetLocales.join() }];
  });
}

/** The project's one task for this step and language. */
async function readTask(project: NativeProjectFixture, step: string, language: string) {
  const tasks = (await readTasks(project)).filter(
    (task) => task.step === step && task.language === language,
  );
  expect(tasks).toHaveLength(1);
  return tasks[0]!;
}

/** The source texts of the strings a task on chosen strings holds. */
async function readTaskStrings(task: Task) {
  const rows = await db
    .select({ sourceText: schema.projectTranslationKeys.sourceText })
    .from(schema.translationJobKeys)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
    )
    .where(eq(schema.translationJobKeys.jobId, task.id));
  return rows.map(({ sourceText }) => sourceText).sort();
}

function expectDue(task: Task, hours: number) {
  const due = task.dueAt!.getTime() - task.createdAt.getTime();
  expect(Math.abs(due - hours * HOUR_MS)).toBeLessThan(HOUR_MS / 6);
}

/** The Slack messages a workflow has queued, by run and step. */
async function readMessages(workflowId: string) {
  const messages = schema.visualWorkflowPendingMessages;
  return db
    .select({
      runId: messages.runId,
      step: messages.nodeId,
      target: messages.target,
      text: messages.message,
    })
    .from(messages)
    .where(eq(messages.workflowId, workflowId))
    .orderBy(asc(messages.createdAt));
}

/** Saves a translation of a string, found by its source text, as the editor does. */
async function translate(
  person: Pick<Teammate, "identity">,
  { projectId }: NativeProjectFixture,
  sourceText: string,
  targetLocale: string,
  text: string,
) {
  const keys = schema.projectTranslationKeys;
  const [string] = await db
    .select({ id: keys.id, sourcePath: schema.repositorySourceFiles.sourcePath })
    .from(keys)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, keys.repositorySourceFileId),
    )
    .where(and(eq(keys.projectId, projectId), eq(keys.sourceText, sourceText)));
  const { status, body } = await requestAs(
    person,
    "POST",
    `/projects/${projectId}/files/detail/cat/translations`,
    { sourcePath: string!.sourcePath, externalStringId: string!.id, targetLocale, text },
  );
  return { status, error: body.error };
}

async function claim(person: Teammate, task: Task) {
  const { status, body } = await requestAs(person, "POST", `/jobs/${task.id}/claim`);
  return { status, error: body.error };
}

/** Marks a task done through the route its page uses. */
async function finish(person: Pick<Teammate, "identity">, task: Task) {
  const { status, body } = await requestAs(person, "POST", `/jobs/${task.id}/mark-done`);
  return { status, error: body.error };
}

const DONE = { status: 200 };

/** Waits for the AI jobs a run made, and opens the tasks that come after them. */
async function finishAiJobs(project: NativeProjectFixture, jobIds: readonly string[]) {
  for (const jobId of jobIds) {
    expect(await waitForFileJob(jobId)).toMatchObject({ status: "succeeded" });
  }
  await announceChanges([
    ...jobIds.map((id) => ({ id, title: "" })),
    ...(await readTasks(project)),
  ]);
}

/** The finished runs of a workflow that a finished task started, newest last. */
async function waitForReviewRun(workflowId: string, count: number, task: Task) {
  const run = await waitForWorkflowRuns(workflowId, count);
  expect(run).toMatchObject({
    status: "succeeded",
    triggerSource: "job_changed",
    input: { jobId: task.id },
  });
  return { run, steps: await readStepRuns(run.id) };
}

describe("workflow templates that give people work", () => {
  useE2eBrowser();

  // @journey start.workflow > ai.done > edit.done
  it(
    "MTPE has AI translate a sync, then gives each language to its post-editor",
    async () => {
      const setup = await setUp();
      const { page, project, add } = setup;
      const fran = await add("Fran", "translator");
      const greta = await add("Greta", "translator");
      const workflowId = await startFromTemplate(
        page,
        project,
        createPageMessages.workflowTemplateMtpeTitle,
      );
      // The template has nobody to post-edit and no channel yet, so it cannot be turned on.
      await openWorkflowEditor(page, project.organizationSlug, workflowId);
      await page
        .getByTestId("visual-workflow-validation-issues")
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await statusSwitch(page, "draft").isDisabled()).toBe(true);
      await finishTemplate(page, project, workflowId, {
        create_task: {
          rules: [byLanguage("fr", fran)],
          fallbackAssigneeIds: [greta.identity.workosUserId],
        },
      });
      await openWorkflowEditor(page, project.organizationSlug, workflowId);
      expect(await statusSwitch(page, "active").isEnabled()).toBe(true);

      const files = {
        "home.json": { title: "Welcome back", body: "Pick up where you left off" },
        "checkout.json": { pay: "Pay now" },
      };
      await waitForSyncOver(await sync(setup, project, files));

      // Two files, two languages: one run, one AI job and a task per language.
      const run = await waitForWorkflowRuns(workflowId, 1);
      expect(run).toMatchObject({ status: "succeeded", triggerSource: "source_upload" });
      const steps = await readStepRuns(run.id);
      const { jobIds } = steps.machine_translate![0]!.output as { jobIds: string[] };
      expect(jobIds).toHaveLength(1);
      const french = await readTask(project, "edit", FRENCH);
      const german = await readTask(project, "edit", GERMAN);
      expect(await readTasks(project)).toHaveLength(2);
      const sourceTexts = ["Pay now", "Pick up where you left off", "Welcome back"];
      for (const [task, person] of [
        [french, fran],
        [german, greta],
      ] as const) {
        expect(task).toMatchObject({ ownerUserId: person.userId, afterJobId: jobIds[0] });
        expectDue(task, 48);
        expect(await readTaskStrings(task)).toEqual(sourceTexts);
      }
      const messages = await readMessages(workflowId);
      expect(messages).toMatchObject([
        { runId: run.id, step: "notify_slack", target: { channelId: SLACK_CHANNEL } },
      ]);
      expect(messages[0]!.text).toContain(
        "2 files are being translated with AI. 2 post-edit tasks",
      );
      expect(messages[0]!.text).toContain(`${FRENCH}: 2 files`);
      expect(messages[0]!.text).toContain(`${GERMAN}: 2 files`);

      // The tasks open when the AI is done, and their owners hear of it.
      await finishAiJobs(project, jobIds);
      for (const [task, person] of [
        [french, fran],
        [german, greta],
      ] as const) {
        expect(await readJob(task.id)).toMatchObject({ status: "waiting_for_review" });
        await expectNotices(project, task, [["job_opened", person.userId]], "job_opened");
      }
      expect((await readTranslations(project.projectId, FRENCH)).pay).toMatchObject({
        text: `[${FRENCH}] Pay now`,
      });

      // Each works in their own language, and one language does not wait for the other.
      expect(await translate(greta, project, "Pay now", FRENCH, "Zahlen")).toMatchObject({
        status: 403,
      });
      expect(await finish(greta, french)).toMatchObject({
        status: 403,
        error: "not_task_assignee",
      });
      expect(await translate(fran, project, "Pay now", FRENCH, "Payer")).toMatchObject(DONE);
      await switchTo(page, fran);
      await openTask(page, project, french);
      await markDone(page);
      await vi.waitFor(async () => {
        expect(await readJob(french.id)).toMatchObject({ status: "succeeded" });
      }, BACKGROUND_WORK);
      expect(await readJob(german.id)).toMatchObject({ status: "waiting_for_review" });

      // The same files again are nothing new: no run, and the French edit stays.
      await waitForSyncOver(await sync(setup, project, files));
      expect(await readWorkflowRuns(workflowId)).toHaveLength(1);
      expect(await readTasks(project)).toHaveLength(2);
      expect((await readTranslations(project.projectId, FRENCH)).pay).toMatchObject({
        text: "Payer",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.workflow > edit.done > review.done
  it(
    "TEP takes each language through three different people, one step at a time",
    async () => {
      const setup = await setUp();
      const { page, project, add } = setup;
      const tess = await add("Tess", "translator");
      const eddie = await add("Eddie", "reviewer");
      const pru = await add("Pru", "reviewer");
      const outsider = await add("Olga", "reviewer");
      const teamId = await createTeam(project.organizationId, "French and German desk");
      await joinTeam(teamId, [tess, eddie, pru]);
      const reviewDoneId = await publishReviewDone(setup);
      const workflowId = await startFromTemplate(
        page,
        project,
        createPageMessages.workflowTemplateTepTitle,
      );
      const assignTo = [{ id: "team", kind: "team", value: teamId }];
      await finishTemplate(page, project, workflowId, {
        create_task: { assignTo },
        create_task_2: { assignTo },
        create_task_3: { assignTo },
      });
      await waitForSyncOver(
        await sync(setup, project, {
          "home.json": { title: "Welcome back" },
          "checkout.json": { pay: "Pay now" },
        }),
      );
      const run = await waitForWorkflowRuns(workflowId, 1);
      expect(run).toMatchObject({ status: "succeeded" });
      expect(await readMessages(workflowId)).toMatchObject([
        { text: expect.stringContaining("2 files are ready for translation") },
      ]);

      // Three tasks per language, each after the one before it. No AI translates anything.
      const chain = async (language: string) => {
        const steps = [];
        for (const step of ["translate", "edit", "proofread"]) {
          steps.push(await readTask(project, step, language));
        }
        return steps as [Task, Task, Task];
      };
      const [translateTask, editTask, proofreadTask] = await chain(FRENCH);
      const german = await chain(GERMAN);
      const tasks = [translateTask, editTask, proofreadTask, ...german];
      expect(await readTasks(project)).toHaveLength(tasks.length);
      for (const [first, second, third] of [[translateTask, editTask, proofreadTask], german]) {
        expect(first).toMatchObject({ status: "waiting_for_review", afterJobId: null });
        expect(second).toMatchObject({ status: "queued", afterJobId: first!.id });
        expect(third).toMatchObject({ status: "queued", afterJobId: second!.id });
      }
      for (const task of tasks) {
        expect(task.ownerUserId).toBeNull();
        expectDue(task, 72);
        expect(await readTaskStrings(task)).toEqual(["Pay now", "Welcome back"]);
      }
      expect(await readTranslations(project.projectId, FRENCH)).toEqual({});

      // Only the team can claim. The translator cannot finish with a string left.
      expect(await claim(outsider, translateTask)).toMatchObject({ status: 403 });
      expect(await claim(tess, translateTask)).toMatchObject(DONE);
      expect(await claim(eddie, translateTask)).toMatchObject({ status: 409 });
      expect(await translate(tess, project, "Welcome back", FRENCH, "Bon retour")).toMatchObject(
        DONE,
      );
      expect(await finish(tess, translateTask)).toMatchObject({
        status: 409,
        error: "untranslated_strings",
      });
      expect(await translate(tess, project, "Pay now", FRENCH, "Payer")).toMatchObject(DONE);
      expect(await finish(tess, translateTask)).toMatchObject(DONE);
      await announceChanges(tasks);
      const statuses = async (...of: Task[]) =>
        Promise.all(of.map(async ({ id }) => (await readJob(id)).status));
      expect(await statuses(editTask, proofreadTask, ...german)).toEqual([
        "waiting_for_review",
        "queued",
        "waiting_for_review",
        "queued",
        "queued",
      ]);
      // A translation is not a review, so nothing is checked yet.
      expect(await readWorkflowRuns(reviewDoneId)).toEqual([]);

      // The translator may not edit their own work.
      expect(await claim(tess, editTask)).toMatchObject({ status: 403 });
      expect(await claim(eddie, editTask)).toMatchObject(DONE);
      expect(await translate(eddie, project, "Pay now", FRENCH, "Payer maintenant")).toMatchObject(
        DONE,
      );
      expect(await finish(eddie, editTask)).toMatchObject(DONE);
      await announceChanges(tasks);
      expect(await statuses(proofreadTask)).toEqual(["waiting_for_review"]);
      const afterEdit = await waitForReviewRun(reviewDoneId, 1, editTask);
      expect(afterEdit.run.input).toMatchObject({ taskStep: "edit" });

      // Nor may the translator or the editor proofread it.
      expect(await claim(tess, proofreadTask)).toMatchObject({ status: 403 });
      expect(await claim(eddie, proofreadTask)).toMatchObject({ status: 403 });
      expect(await claim(pru, proofreadTask)).toMatchObject(DONE);
      expect(await finish(pru, proofreadTask)).toMatchObject(DONE);
      await announceChanges(tasks);
      const afterProofread = await waitForReviewRun(reviewDoneId, 2, proofreadTask);
      expect(afterProofread.run.input).toMatchObject({
        taskStep: "proofread",
        assigneeId: pru.identity.workosUserId,
      });
      expect(afterProofread.steps.run_qa).toMatchObject([{ output: { passed: true } }]);

      // German is where it was, and the translator of the French may edit the German.
      const [germanTranslate, germanEdit] = german;
      expect(await claim(eddie, germanTranslate)).toMatchObject(DONE);
      for (const [sourceText, text] of [
        ["Welcome back", "Willkommen zurück"],
        ["Pay now", "Jetzt bezahlen"],
      ] as const) {
        expect(await translate(eddie, project, sourceText, GERMAN, text)).toMatchObject(DONE);
      }
      expect(await finish(eddie, germanTranslate)).toMatchObject(DONE);
      await announceChanges(tasks);
      expect(await claim(eddie, germanEdit)).toMatchObject({ status: 403 });
      expect(await claim(tess, germanEdit)).toMatchObject(DONE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.workflow > ai.done > review.second
  it(
    "Two-step review has two different people proofread each language after the AI",
    async () => {
      const setup = await setUp();
      const { page, project, add } = setup;
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const teamId = await createTeam(project.organizationId, "Medical reviewers");
      await joinTeam(teamId, [ana, ben]);
      const workflowId = await startFromTemplate(
        page,
        project,
        createPageMessages.workflowTemplateTwoStepReviewTitle,
      );
      const assignTo = [{ id: "team", kind: "team", value: teamId }];
      await finishTemplate(page, project, workflowId, {
        create_task: { assignTo },
        create_task_2: { assignTo },
      });
      await waitForSyncOver(await sync(setup, project, { "leaflet.json": { dose: "Pay now" } }));
      const run = await waitForWorkflowRuns(workflowId, 1);
      expect(run).toMatchObject({ status: "succeeded" });
      const { jobIds } = (await readStepRuns(run.id)).machine_translate![0]!.output as {
        jobIds: string[];
      };

      // Both reviews are proofread tasks, so they are told apart by their titles.
      const tasks = await readTasks(project);
      expect(tasks).toHaveLength(4);
      const review = (title: string, language: string) =>
        tasks.find((task) => task.title === title && task.language === language)!;
      for (const language of [FRENCH, GERMAN]) {
        const first = review("First review", language);
        expect(first).toMatchObject({ step: "proofread", status: "queued", afterJobId: jobIds[0] });
        expect(review("Second review", language)).toMatchObject({
          step: "proofread",
          status: "queued",
          afterJobId: first.id,
        });
      }
      const first = review("First review", FRENCH);
      const second = review("Second review", FRENCH);
      expectDue(first, 72);
      expectDue(second, 144);

      await finishAiJobs(project, jobIds);
      expect(await readJob(first.id)).toMatchObject({ status: "waiting_for_review" });
      expect(await readJob(second.id)).toMatchObject({ status: "queued" });
      expect(await claim(ana, first)).toMatchObject(DONE);
      expect(await translate(ana, project, "Pay now", FRENCH, "Payer")).toMatchObject(DONE);
      expect(await finish(ana, first)).toMatchObject(DONE);
      await announceChanges(tasks);
      expect(await readJob(second.id)).toMatchObject({ status: "waiting_for_review" });

      // Whoever did the first review may not do the second.
      expect(await claim(ana, second)).toMatchObject({ status: 403 });
      expect(await claim(ben, second)).toMatchObject(DONE);
      expect(await finish(ben, second)).toMatchObject(DONE);
      expect(await readJob(second.id)).toMatchObject({ status: "succeeded" });
      // The German reviews are where they were.
      expect(await readJob(review("Second review", GERMAN).id)).toMatchObject({ status: "queued" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.workflow > review.done > review.qa.back
  it(
    "Review done sends a file that fails QA back to its reviewer until it passes",
    async () => {
      const setup = await setUp();
      const { project, add } = setup;
      const fran = await add("Fran", "reviewer");
      const greta = await add("Greta", "reviewer");
      const mtpeId = await publishMtpe(setup, fran, greta);
      const reviewDoneId = await publishReviewDone(setup);
      await waitForSyncOver(
        await sync(setup, project, {
          "delivery.json": { title: "Delivery", track: UNTRANSLATABLE },
        }),
      );
      const mtpeRun = await waitForWorkflowRuns(mtpeId, 1);
      const { jobIds } = (await readStepRuns(mtpeRun.id)).machine_translate![0]!.output as {
        jobIds: string[];
      };
      await finishAiJobs(project, jobIds);
      const task = await readTask(project, "edit", FRENCH);
      // The AI job is not a review, so only the finished task starts a check.
      expect(await readWorkflowRuns(reviewDoneId)).toEqual([]);
      expect(await finish(fran, task)).toMatchObject(DONE);
      await announceChanges([task]);

      const failed = await waitForReviewRun(reviewDoneId, 1, task);
      expect(failed.steps.run_qa).toMatchObject([
        { output: { passed: false, errorCount: 1, targetLocales: [FRENCH] } },
      ]);
      const fix = (await readTasks(project)).at(-1)!;
      expect(fix).toMatchObject({
        title: "Fix 1 QA errors",
        step: "edit",
        language: FRENCH,
        status: "waiting_for_review",
        ownerUserId: fran.userId,
      });
      expectDue(fix, 24);

      expect(
        await translate(fran, project, UNTRANSLATABLE, FRENCH, "Suivre votre colis"),
      ).toMatchObject(DONE);
      expect(await finish(fran, fix)).toMatchObject(DONE);
      await announceChanges([fix]);
      const passed = await waitForReviewRun(reviewDoneId, 2, fix);
      expect(passed.steps.run_qa).toMatchObject([{ output: { passed: true, errorCount: 0 } }]);
      expect(await readStepStatuses(passed.run.id)).toMatchObject({
        notify_slack: "succeeded",
        create_task: "skipped",
      });
      expect(await readMessages(reviewDoneId)).toMatchObject([
        {
          runId: failed.run.id,
          text: "QA found 1 errors in a finished review task. It went back to the reviewer to fix.",
        },
        { runId: passed.run.id, text: expect.stringContaining("They are ready to ship.") },
      ]);
      // The German task and the fix are all there is: the loop has ended.
      expect(await readTasks(project)).toHaveLength(3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.workflow > review.done > review.qa.back
  it(
    "Review done checks and sends back all the files of a task, and no other file",
    async () => {
      const setup = await setUp();
      const { project, add } = setup;
      const fran = await add("Fran", "reviewer");
      const greta = await add("Greta", "reviewer");
      const mtpeId = await publishMtpe(setup, fran, greta);
      const reviewDoneId = await publishReviewDone(setup);
      // An older file of the project fails QA too. It is not part of the sync.
      await seedSourceFile(project, "locales/en/brands.json", [
        { key: "brand", sourceText: "Northwind parcels", text: "Northwind parcels" },
      ]);
      await waitForSyncOver(
        await sync(setup, project, {
          "delivery.json": { track: "Track your parcel" },
          "returns.json": { start: "Start a return" },
        }),
      );
      const mtpeRun = await waitForWorkflowRuns(mtpeId, 1);
      const { jobIds } = (await readStepRuns(mtpeRun.id)).machine_translate![0]!.output as {
        jobIds: string[];
      };
      await finishAiJobs(project, jobIds);
      const task = await readTask(project, "edit", FRENCH);
      // The post-editor leaves one string in English.
      const save = (text: string) => translate(fran, project, "Track your parcel", FRENCH, text);
      expect(await save("Track your parcel")).toMatchObject(DONE);
      expect(await finish(fran, task)).toMatchObject(DONE);
      await announceChanges([task]);

      const failed = await waitForReviewRun(reviewDoneId, 1, task);
      expect(failed.steps.run_qa).toMatchObject([{ output: { passed: false, errorCount: 1 } }]);
      expect(failed.steps.create_task).toMatchObject([{ status: "succeeded" }]);
      const tasks = await readTasks(project);
      // One task for both files, not one for each.
      expect(tasks).toHaveLength(3);
      const fix = tasks.at(-1)!;
      expect(fix).toMatchObject({
        title: "Fix 1 QA errors",
        language: FRENCH,
        ownerUserId: fran.userId,
      });
      expect(await readTaskStrings(fix)).toEqual(["Start a return", "Track your parcel"]);

      expect(await save("Suivre votre colis")).toMatchObject(DONE);
      expect(await finish(fran, fix)).toMatchObject(DONE);
      await announceChanges([fix]);
      // The older file still fails QA, which does not hold back this work.
      const passed = await waitForReviewRun(reviewDoneId, 2, fix);
      expect(passed.steps.run_qa).toMatchObject([{ output: { passed: true, errorCount: 0 } }]);
      expect(await readTasks(project)).toHaveLength(3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.workflow > ai.done > review.qa.gate
  it(
    "the QA gate asks people only for work that fails QA or that always needs a review",
    async () => {
      const setup = await setUp();
      const { page, owner, project, add } = setup;
      const medical = await provisionReviewProject(owner, "medical");
      const fran = await add("Fran", "reviewer");
      const greta = await add("Greta", "reviewer");
      const workflowId = await startFromTemplate(
        page,
        project,
        createPageMessages.workflowTemplateQaGateTitle,
      );
      await finishTemplate(page, project, workflowId, {
        pick_assignee: {
          rules: [byLanguage("fr", fran)],
          fallbackAssigneeIds: [greta.identity.workosUserId],
        },
      });
      // Each file has its own run, as it is uploaded.
      const upload = (to: NativeProjectFixture, name: string, text: string) =>
        uploadSourceFile(
          setup.secret,
          to.projectId,
          `locales/en/${name}`,
          JSON.stringify({ title: text }),
          name,
        );
      await upload(project, "clean.json", "Welcome back");
      await upload(project, "failing.json", UNTRANSLATABLE);
      await upload(medical, "leaflet.json", "Take one tablet a day");

      await vi.waitFor(async () => {
        await runCron(RESUME_CRON);
        const runs = await readWorkflowRuns(workflowId);
        expect(runs.map(({ status }) => status)).toEqual(["succeeded", "succeeded", "succeeded"]);
      }, RESUMED);
      const runs = await readWorkflowRuns(workflowId);
      const outcomeOf = async (name: string) => {
        const run = runs.find(({ input }) => input.sourcePath === `locales/en/${name}`)!;
        const [qa] = (await readStepRuns(run.id)).run_qa!;
        const messages = (await readMessages(workflowId)).filter(({ runId }) => runId === run.id);
        return { qa: qa!.output, messages };
      };

      const clean = await outcomeOf("clean.json");
      expect(clean.qa).toMatchObject({ passed: true, needsHumanReview: false });
      expect(clean.messages).toMatchObject([
        {
          step: "notify_slack",
          text: "locales/en/clean.json is translated with AI and passed the QA gate. It is ready to ship without review.",
        },
      ]);

      const failing = await outcomeOf("failing.json");
      expect(failing.qa).toMatchObject({ needsHumanReview: true, reviewReasons: ["qa_failed"] });
      expect(failing.messages).toMatchObject([
        { step: "notify_slack_2", text: expect.stringContaining("2 QA errors") },
      ]);
      const leaflet = await outcomeOf("leaflet.json");
      expect(leaflet.qa).toMatchObject({
        passed: true,
        needsHumanReview: true,
        reviewReasons: ["domain_requires_review"],
      });

      // The clean file has no task. The others have one per language, open at once.
      for (const [of, name] of [
        [project, "failing.json"],
        [medical, "leaflet.json"],
      ] as const) {
        const tasks = await readTasks(of);
        expect(tasks).toHaveLength(2);
        for (const [language, person] of [
          [FRENCH, fran],
          [GERMAN, greta],
        ] as const) {
          const task = tasks.find((candidate) => candidate.language === language)!;
          expect(task).toMatchObject({
            title: `Review ${name} (${language})`,
            step: "edit",
            status: "waiting_for_review",
            ownerUserId: person.userId,
          });
          expectDue(task, 48);
        }
      }
    },
    TEST_TIMEOUT_MS,
  );
});
