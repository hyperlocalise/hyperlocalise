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
 * A workflow on a schedule that finds the translations waiting for a review and shares them out, as
 * "Follow up edits on a schedule" in docs/platform/visual-workflows.mdx describes: List work to
 * review, For each, Pick assignee, Assign task and Send email. In the serial group: the scheduled job
 * here starts every workspace's due workflows.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { taskStepOfJob } from "@/lib/projects/jobs/person-task";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile, seedTranslations } from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import { emailsTo } from "../helpers/emails";
import { createEmulatorWorkosClient } from "../helpers/emulator-client";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { readJob } from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import {
  markDone,
  openTask,
  requestAs,
  trySaveTranslationAs,
  seedPersonTasks,
} from "../helpers/person-task-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  readStepRuns,
  readWebhookUrl,
  recordStep,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowEdge,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";

const TEST_TIMEOUT_MS = 600_000;
/** Starts scheduled workflows that are due. */
const SCHEDULER_CRON = "github-repository-automation-dispatch";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const WEBHOOK: WorkflowNode = { id: "trigger", type: "trigger.webhook" };

type Rule = {
  locales?: string;
  jobTypes?: string[];
  minSize?: number;
  maxSize?: number;
  dueWithinHours?: number;
};

const idOf = (person: Teammate) => person.identity.workosUserId;

/** A row of the Pick assignee step's table: this work goes to one of these people. */
function rule(name: string, conditions: Rule, people: readonly Teammate[]) {
  return {
    id: name.toLowerCase().replaceAll(" ", "-"),
    name,
    locales: "",
    jobTypes: [],
    ...conditions,
    assigneeIds: people.map(idOf),
  };
}

async function setUp() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Review sharing E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  const addReviewer = (firstName: string) =>
    addTeammate(owner, project.organizationId, "reviewer", { firstName, lastName: "Sharetest" });
  return { page, owner, project, addReviewer };
}

/** Connects the workspace's own Resend account for this person, which the email step sends with. */
async function connectResend(identity: EmulatorIdentity) {
  await createEmulatorWorkosClient().pipes.createUserConnectedAccount({
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
    slug: "resend",
    accessToken: `re_e2e_${randomUUID()}`,
  });
}

/** Starts a scheduled workflow as if the time until its next start had passed, and waits for the run. */
async function runOnSchedule(workflowId: string, count: number) {
  // Each start is another time of the schedule: one time starts at most one run.
  const slot = new Date(Date.now() - HOUR_MS + count * MINUTE_MS);
  await db
    .update(schema.visualWorkflows)
    .set({ nextRunAt: slot })
    .where(eq(schema.visualWorkflows.id, workflowId));
  await runCron(SCHEDULER_CRON);
  const run = await waitForWorkflowRuns(workflowId, count);
  expect(run, JSON.stringify(run.error)).toMatchObject({
    status: "succeeded",
    triggerSource: "scheduled",
  });
  return readStepRuns(run.id);
}

/** Publishes a workflow that a webhook starts, and returns what runs it once with a body. */
async function publishForWebhook(
  page: Page,
  project: NativeProjectFixture,
  name: string,
  nodes: readonly WorkflowNode[],
  edges: readonly WorkflowEdge[],
) {
  const id = await seedPublishedWorkflow(
    page,
    project,
    workflowDefinition(name, [WEBHOOK, ...nodes], edges),
  );
  const url = await readWebhookUrl(page, project, id);
  let runs = 0;
  return async (body: Record<string, unknown> = {}) => {
    expect(await sendWebhook(url, JSON.stringify(body))).toMatchObject({ status: 202 });
    runs += 1;
    const { id: runId, status, error } = await waitForWorkflowRuns(id, runs);
    return { status, error, steps: await readStepRuns(runId) };
  };
}

/** The project's tasks for people, oldest first. */
async function readTasks({ projectId }: NativeProjectFixture) {
  const rows = await db
    .select({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      ownerUserId: schema.jobs.ownerUserId,
      assigneeType: schema.jobs.assigneeType,
      dueAt: schema.jobs.dueAt,
      createdAt: schema.jobs.createdAt,
      inputPayload: schema.jobs.inputPayload,
      path: schema.repositorySourceFileVersions.sourcePath,
    })
    .from(schema.jobs)
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .innerJoin(
      schema.repositorySourceFileVersions,
      eq(schema.repositorySourceFileVersions.id, schema.translationJobDetails.sourceFileVersionId),
    )
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(asc(schema.jobs.createdAt), asc(schema.jobs.id));
  return rows.map(({ kind, assigneeType, inputPayload, dueAt, createdAt, ...task }) => ({
    ...task,
    step: taskStepOfJob({ kind, assigneeType, inputPayload }),
    locales: (inputPayload as { targetLocales: string[] }).targetLocales,
    dueInHours: dueAt ? Math.round((dueAt.getTime() - createdAt.getTime()) / HOUR_MS) : null,
  }));
}

/** What a List work to review step found. */
function listed(steps: Awaited<ReturnType<typeof readStepRuns>>) {
  const output = steps.list!.at(-1)!.output as {
    items: { path: string; targetLocale: string; needsReview: number }[];
    count: number;
    truncated: boolean;
  };
  return {
    count: output.count,
    truncated: output.truncated,
    items: output.items.map(({ path, targetLocale, needsReview }) => [
      path,
      targetLocale,
      needsReview,
    ]),
  };
}

const NOTHING_LISTED = { count: 0, truncated: false, items: [] };

const SAVED = { status: 200 };

describe("a workflow that shares out waiting reviews", () => {
  useE2eBrowser();

  // @journey flow.time > flow.waiting
  it(
    "gives each waiting file and language to one person, and lists it again only for new work",
    async () => {
      const { page, owner, project, addReviewer } = await setUp();
      const rita = await addReviewer("Rita");
      const rob = await addReviewer("Rob");
      const ruth = await addReviewer("Ruth");
      const greta = await addReviewer("Greta");
      await connectResend(owner);
      const checkout = await seedSourceFile(project, "locales/checkout.json", [
        { key: "pay", sourceText: "Pay now", text: "Payer" },
        { key: "cart", sourceText: "Your cart", text: "Votre panier", status: "approved" },
      ]);
      const home = await seedSourceFile(project, "locales/home.json", [
        { key: "welcome", sourceText: "Welcome back", text: "Bon retour" },
        {
          key: "resume",
          sourceText: "Pick up where you left off",
          text: "Reprenez",
          status: "draft",
        },
        { key: "retired", sourceText: "Summer sale", text: "Soldes" },
        { key: "help", sourceText: "Help" },
      ]);
      await seedTranslations(project, GERMAN, {
        pay: { text: "Jetzt bezahlen", status: "approved" },
        welcome: { text: "Willkommen zurück", status: "needs_review" },
      });
      // Nobody sees a hidden string, and a branch has its own reviews.
      await db
        .update(schema.projectTranslationKeys)
        .set({ isHidden: true })
        .where(eq(schema.projectTranslationKeys.id, home.keyIds.retired!));
      await seedSourceFile(project, "locales/preview.json", [
        { key: "preview", sourceText: "Preview", text: "Aperçu" },
      ]);
      await db
        .update(schema.repositorySourceFiles)
        .set({ branchName: "feature/preview" })
        .where(
          and(
            eq(schema.repositorySourceFiles.projectId, project.projectId),
            eq(schema.repositorySourceFiles.sourcePath, "locales/preview.json"),
          ),
        );

      const workflowId = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Share out reviews",
          [
            {
              id: "trigger",
              type: "trigger.scheduled",
              config: { schedule: { cadence: "daily", hourUtc: 6, timezone: "UTC" } },
            },
            {
              id: "list",
              type: "action.list_review_work",
              config: { projectId: project.projectId },
            },
            {
              id: "loop",
              type: "logic.for_each",
              config: { collection: "{{ nodes.list.items }}" },
              bodyNodeIds: ["pick", "task", "mail"],
            },
            {
              id: "pick",
              type: "action.pick_assignee",
              config: {
                locale: "{{ nodes.loop.item.targetLocale }}",
                jobType: "proofread",
                size: "{{ nodes.loop.item.needsReview }}",
                rules: [rule("French desk", { locales: "fr" }, [rita, rob, ruth])],
                fallbackAssigneeIds: [idOf(greta)],
                strategy: "round_robin",
              },
            },
            {
              id: "task",
              type: "action.create_task",
              config: {
                projectId: "{{ nodes.loop.item.projectId }}",
                sourceFileId: "{{ nodes.loop.item.sourceFileId }}",
                targetLocales: "{{ nodes.loop.item.targetLocale }}",
                step: "proofread",
                assigneeWorkosUserId: "{{ nodes.pick.assigneeId }}",
                dueAt: "+3d",
              },
            },
            {
              id: "mail",
              type: "action.notify_email",
              config: {
                workosUserId: owner.workosUserId,
                from: "reviews@example.test",
                recipients: "{{ nodes.pick.assigneeEmail }}",
                subject:
                  "To review: {{ nodes.loop.item.path }} ({{ nodes.loop.item.targetLocale }})",
                message: "{{ nodes.loop.item.needsReview }} strings are waiting for you.",
              },
            },
          ],
          [
            ["trigger", "list"],
            ["list", "loop"],
            ["loop", "pick", "each"],
            ["pick", "task"],
            ["task", "mail"],
          ],
        ),
      );
      /** The workflow's own emails to a person: the app also sends its own about new tasks. */
      const mailTo = async ({ identity }: Teammate) =>
        (await emailsTo(identity.email))
          .filter(({ subject }) => subject.startsWith("To review: "))
          .map(({ subject, text }) => [subject, text]);

      const first = await runOnSchedule(workflowId, 1);
      expect(listed(first)).toEqual({
        count: 3,
        truncated: false,
        items: [
          [checkout.sourcePath, FRENCH, 1],
          [home.sourcePath, GERMAN, 1],
          [home.sourcePath, FRENCH, 2],
        ],
      });
      const tasks = await readTasks(project);
      const given = { status: "waiting_for_review", step: "proofread", dueInHours: 72 };
      expect(tasks).toMatchObject([
        { ...given, path: checkout.sourcePath, locales: [FRENCH], ownerUserId: rita.userId },
        { ...given, path: home.sourcePath, locales: [GERMAN], ownerUserId: greta.userId },
        { ...given, path: home.sourcePath, locales: [FRENCH], ownerUserId: rob.userId },
      ]);
      const firstMail = {
        rita: [[`To review: ${checkout.sourcePath} (${FRENCH})`, "1 strings are waiting for you."]],
        greta: [[`To review: ${home.sourcePath} (${GERMAN})`, "1 strings are waiting for you."]],
        rob: [[`To review: ${home.sourcePath} (${FRENCH})`, "2 strings are waiting for you."]],
      };
      expect(await mailTo(rita)).toEqual(firstMail.rita);
      expect(await mailTo(greta)).toEqual(firstMail.greta);
      expect(await mailTo(rob)).toEqual(firstMail.rob);

      // The next run finds the same strings, but people have them. It ends well and tells nobody.
      expect(listed(await runOnSchedule(workflowId, 2))).toEqual(NOTHING_LISTED);
      expect(await readTasks(project)).toHaveLength(3);
      expect(await mailTo(rita)).toEqual(firstMail.rita);

      // Rita approves the string and finishes the task from its page. Nothing waits in that file.
      const pay = { key: "pay", targetLocale: FRENCH, text: "Payer maintenant", approve: true };
      expect(await trySaveTranslationAs(rita, project, pay)).toMatchObject(SAVED);
      await switchTo(page, rita);
      const ritasTask = tasks[0]!;
      await openTask(page, project, ritasTask);
      await markDone(page);
      await vi.waitFor(async () => {
        expect(await readJob(ritasTask.id)).toMatchObject({ status: "succeeded" });
      }, BACKGROUND_WORK);
      expect(listed(await runOnSchedule(workflowId, 3))).toEqual(NOTHING_LISTED);

      // A later edit waits for a review again. The turn goes to the person after Rob, not to Rita.
      const cart = { key: "cart", targetLocale: FRENCH, text: "Votre panier d’achat" };
      expect(await trySaveTranslationAs({ identity: owner }, project, cart)).toMatchObject(SAVED);
      expect(listed(await runOnSchedule(workflowId, 4))).toEqual({
        count: 1,
        truncated: false,
        items: [[checkout.sourcePath, FRENCH, 1]],
      });
      const after = await readTasks(project);
      expect(after).toHaveLength(4);
      expect(after.at(-1)).toMatchObject({
        ...given,
        path: checkout.sourcePath,
        locales: [FRENCH],
        ownerUserId: ruth.userId,
      });
      expect(await mailTo(ruth)).toEqual(firstMail.rita);
      expect(await mailTo(rita)).toEqual(firstMail.rita);
      expect(await mailTo(rob)).toEqual(firstMail.rob);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.waiting
  it(
    "lists 100 files and languages, says there is more, and gives out the rest next time",
    async () => {
      const { page, project, addReviewer } = await setUp();
      const rita = await addReviewer("Rita");
      const files = Array.from({ length: 51 }, (_, index) => `f${String(index).padStart(2, "0")}`);
      for (const name of files) {
        await seedSourceFile(project, `locales/${name}.json`, [
          { key: `${name}.title`, sourceText: `Title ${name}`, text: `Titre ${name}` },
        ]);
      }
      await seedTranslations(
        project,
        GERMAN,
        Object.fromEntries(
          files.map((name) => [
            `${name}.title`,
            { text: `Titel ${name}`, status: "needs_review" as const },
          ]),
        ),
      );
      const run = await publishForWebhook(
        page,
        project,
        "Share out a large backlog",
        [
          { id: "list", type: "action.list_review_work", config: { projectId: project.projectId } },
          {
            id: "loop",
            type: "logic.for_each",
            config: { collection: "{{ nodes.list.items }}" },
            bodyNodeIds: ["task"],
          },
          {
            id: "task",
            type: "action.create_task",
            config: {
              projectId: "{{ nodes.loop.item.projectId }}",
              sourceFileId: "{{ nodes.loop.item.sourceFileId }}",
              targetLocales: "{{ nodes.loop.item.targetLocale }}",
              step: "proofread",
              assigneeWorkosUserId: idOf(rita),
            },
          },
        ],
        [
          ["trigger", "list"],
          ["list", "loop"],
          ["loop", "task", "each"],
        ],
      );
      const first = await run();
      expect(first).toMatchObject({ status: "succeeded", error: null });
      expect(listed(first.steps)).toMatchObject({ count: 100, truncated: true });
      expect(await readTasks(project)).toHaveLength(100);

      const second = await run();
      expect(second).toMatchObject({ status: "succeeded", error: null });
      expect(listed(second.steps)).toEqual({
        count: 2,
        truncated: false,
        items: [
          ["locales/f50.json", GERMAN, 1],
          ["locales/f50.json", FRENCH, 1],
        ],
      });
      const tasks = await readTasks(project);
      expect(new Set(tasks.map(({ path, locales }) => `${path} ${locales.join()}`)).size).toBe(102);
      expect(tasks).toHaveLength(102);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.waiting
  it(
    "picks people by the first rule that fits, how busy they are, and who did the step before",
    async () => {
      const { page, project, addReviewer } = await setUp();
      const [rush, bulk, fran, fred, other] = [
        await addReviewer("Rush"),
        await addReviewer("Bulk"),
        await addReviewer("Fran"),
        await addReviewer("Fred"),
        await addReviewer("Other"),
      ];
      const pick = (id: string, config: Record<string, unknown>): WorkflowNode => ({
        id,
        type: "action.pick_assignee",
        config: {
          locale: "{{ trigger.body.locale }}",
          jobType: "{{ trigger.body.jobType }}",
          size: "{{ trigger.body.size }}",
          dueAt: "{{ trigger.body.dueAt }}",
          ...config,
        },
      });
      const french = rule("French desk", { locales: "fr" }, [fran, fred]);
      const run = await publishForWebhook(
        page,
        project,
        "Pick people",
        [
          pick("edit", {
            strategy: "first",
            rules: [
              rule("Rush", { jobTypes: ["proofread"], dueWithinHours: 24 }, [rush]),
              rule("Large files", { minSize: 1000 }, [bulk]),
              french,
            ],
            fallbackAssigneeIds: [idOf(other)],
          }),
          pick("review", {
            strategy: "least_busy",
            rules: [french],
            fallbackAssigneeIds: [idOf(rush), idOf(bulk), idOf(other)],
            excludeAssigneeIds: "{{ nodes.edit.assigneeId }}",
          }),
          pick("balance", {
            strategy: "least_busy",
            rules: [],
            fallbackAssigneeIds: [fran, fred].map(idOf),
          }),
        ],
        [
          ["trigger", "edit"],
          ["edit", "review"],
          ["review", "balance"],
        ],
      );
      const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
      const work = { locale: FRENCH, jobType: "proofread", size: 10, dueAt: "" };
      for (const [name, body, assignee, matchedRule] of [
        // Every rule fits this one, and the first wins.
        ["due soon", { ...work, size: 5000, dueAt: inHours(5) }, rush, "Rush"],
        ["overdue", { ...work, dueAt: inHours(-5) }, rush, "Rush"],
        [
          "due soon, but another kind of work",
          { ...work, jobType: "MTPE", dueAt: inHours(5) },
          fran,
          "French desk",
        ],
        ["large", { ...work, size: 1000, dueAt: inHours(48) }, bulk, "Large files"],
        ["just not large", { ...work, size: 999 }, fran, "French desk"],
        ["no rule", { ...work, locale: GERMAN }, other, "Fallback"],
      ] as const) {
        const { status, steps } = await run(body);
        expect(status, name).toBe("succeeded");
        expect(steps.edit!.at(-1)!.output, name).toMatchObject({
          assigneeId: idOf(assignee),
          matchedRule,
        });
      }

      // The person of the step before is left out, also when they are listed first.
      const own = await run(work);
      expect(own.steps.edit).toMatchObject([{ output: { assigneeId: idOf(fran) } }]);
      expect(own.steps.review).toMatchObject([
        { output: { assigneeId: idOf(fred), candidates: [idOf(fred)] } },
      ]);
      // With as much to do for each, the first in the list gets the work.
      expect(own.steps.balance).toMatchObject([
        { output: { assigneeId: idOf(fran), openJobs: 0 } },
      ]);

      const task = (title: string, person: Teammate) => ({ title, ownerUserId: person.userId });
      await seedPersonTasks(project, project.userId, [task("One", fran)]);
      await seedPersonTasks(project, project.userId, [task("Two", fran)]);
      await seedPersonTasks(project, project.userId, [task("Three", fred)]);
      expect((await run(work)).steps.balance).toMatchObject([
        { output: { assigneeId: idOf(fred), openJobs: 1 } },
      ]);
      // Finished work does not count.
      await updateJobs(db, {
        set: { status: "succeeded" },
        where: eq(schema.jobs.ownerUserId, fran.userId),
      });
      expect((await run(work)).steps.balance).toMatchObject([
        { output: { assigneeId: idOf(fran), openJobs: 0 } },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.waiting > flow.error
  it(
    "takes the error branch when nobody can be picked or the project is not the workspace's",
    async () => {
      const elsewhere = await setUp();
      await seedSourceFile(elsewhere.project, "locales/secret.json", [
        { key: "secret", sourceText: "Unannounced product", text: "Produit non annoncé" },
      ]);
      const { page, owner, project, addReviewer } = await setUp();
      const rita = await addReviewer("Rita");
      const leaver = await addReviewer("Lee");
      const pick = (id: string, config: Record<string, unknown>): WorkflowNode => ({
        id,
        type: "action.pick_assignee",
        config: { locale: "{{ trigger.body.locale }}", onError: "branch", ...config },
      });
      const run = await publishForWebhook(
        page,
        project,
        "Nobody to pick",
        [
          pick("pick", {
            rules: [
              rule("French desk", { locales: "fr" }, [leaver, rita]),
              rule("German desk", { locales: "de" }, [leaver]),
            ],
            strategy: "first",
          }),
          recordStep("picked", { outcome: "{{ nodes.pick.assigneeId }}" }),
          recordStep("nobody", { outcome: "ask the manager" }),
        ],
        [
          ["trigger", "pick"],
          ["pick", "picked"],
          ["pick", "nobody", "error"],
        ],
      );
      const picked = (person: Teammate) => ({
        status: "succeeded",
        steps: {
          picked: [{ status: "succeeded", output: { outcome: idOf(person) } }],
          nobody: [{ status: "skipped" }],
        },
      });
      const failed = (code: string) => ({
        status: "succeeded",
        steps: {
          pick: expect.arrayContaining([
            expect.objectContaining({
              status: "handled_error",
              error: expect.objectContaining({ code }),
            }),
          ]),
          picked: [{ status: "skipped" }],
          nobody: [{ status: "succeeded", output: { outcome: "ask the manager" } }],
        },
      });
      expect(await run({ locale: FRENCH })).toMatchObject(picked(leaver));
      expect(await run({ locale: GERMAN })).toMatchObject(picked(leaver));
      // No rule is for Japanese, and the step has no one to fall back to.
      expect(await run({ locale: "ja-JP" })).toMatchObject(failed("no_assignment_rule_matched"));

      // Lee leaves the workspace. The rules still name them.
      const removed = await requestAs({ identity: owner }, "DELETE", `/members/${idOf(leaver)}`);
      expect(removed.status, JSON.stringify(removed.body)).toBe(204);
      expect(await run({ locale: FRENCH })).toMatchObject(picked(rita));
      expect(await run({ locale: GERMAN })).toMatchObject(failed("no_available_assignee"));

      const list = await publishForWebhook(
        page,
        project,
        "Another workspace's reviews",
        [
          {
            id: "list",
            type: "action.list_review_work",
            config: { projectId: elsewhere.project.projectId, onError: "branch" },
          },
          recordStep("listed", { outcome: "{{ nodes.list.count }}" }),
          recordStep("refused", { outcome: "refused" }),
        ],
        [
          ["trigger", "list"],
          ["list", "listed"],
          ["list", "refused", "error"],
        ],
      );
      const { steps } = await list();
      expect(steps.list!.at(-1)).toMatchObject({
        status: "handled_error",
        error: { code: "project_not_found" },
      });
      expect(steps.refused).toMatchObject([{ status: "succeeded" }]);
      expect(JSON.stringify(steps)).not.toContain("secret.json");
    },
    TEST_TIMEOUT_MS,
  );
});
