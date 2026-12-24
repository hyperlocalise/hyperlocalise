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
 * Visual workflows that a scheduled job starts or goes on with. Nothing wakes a waiting run on this
 * stack but `runCron`, which goes on with every workspace's runs, so this flow is in SERIAL_FLOWS.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsCreatePageViewMessages as createPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-create-page-view.messages";
import { visualWorkflowEditorMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/visual-workflow-editor.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import { FILE_JOB_WORK, waitForFileJob } from "../helpers/file-job-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { announceChanges, requestAs, seedPersonTasks } from "../helpers/person-task-fixture";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import {
  openWorkflowEditor,
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  readWorkflow,
  readWorkflowRuns,
  recordStep,
  requestPublish,
  seedPublishedWorkflow,
  sendWebhook,
  statusSwitch,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowDefinition,
} from "../helpers/visual-workflow-fixture";

const TEST_TIMEOUT_MS = 600_000;
/** Goes on with waiting runs, among other work. */
const RESUME_CRON = "github-repository-automation-dispatch";
/** The template looks at its job once a minute, and the step after it runs a QA scan. */
const RESUMED = { timeout: 240_000, interval: 5_000 };

async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Workflow events E2E");
  return { page, owner, project };
}

/**
 * Replaces the template's Slack messages, which need a Slack workspace, with steps that record
 * which of them was reached: `passed`, `failed` or `timed_out`.
 */
async function replaceSlackSteps(workflowId: string) {
  const definition = (await readWorkflow(workflowId)).definition as WorkflowDefinition;
  const outcomes: Record<string, string> = {
    notify_slack: "passed",
    notify_slack_2: "failed",
    notify_slack_3: "timed_out",
  };
  const slackSteps = definition.nodes.filter(({ type }) => type === "action.notify_slack");
  expect(slackSteps.map(({ id }) => id).sort()).toEqual(Object.keys(outcomes).sort());
  // The step keeps its id, so the edges and positions stay as the template has them.
  const recordSteps = workflowDefinition(
    "",
    Object.entries(outcomes).map(([id, outcome]) => recordStep(id, { outcome })),
    [],
  ).nodes;
  await db
    .update(schema.visualWorkflows)
    .set({
      definition: {
        ...definition,
        nodes: definition.nodes.map(
          (node) => recordSteps.find((replacement) => replacement.id === node.id) ?? node,
        ),
      },
    })
    .where(eq(schema.visualWorkflows.id, workflowId));
}

/** Uploads a file with one string, and returns its path. */
async function uploadText(secret: string, project: NativeProjectFixture, text: string) {
  const path = `locales/${randomUUID().slice(0, 8)}.json`;
  await uploadSourceFile(secret, project.projectId, path, JSON.stringify({ title: text }));
  return path;
}

describe("visual workflows that wait for something", () => {
  useE2eBrowser();

  // @journey flow.upload > flow.qa
  it(
    "translates an upload with the template, waits for the job and branches on QA",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { secret } = await createApiKey(page, owner);
      // A translation that is the same as its source fails QA here.
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            same_as_source: { enabled: true, severity: "error" },
          },
        })
        .where(eq(schema.projects.id, project.projectId));

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/create"),
        "page-automations-create",
      );
      await waitForSettledPage(page);
      await page
        .getByRole("button", {
          name: uiText(createPageMessages.workflowTemplateAiTranslateTitle),
          exact: true,
        })
        .click();
      await page.waitForURL(/\/visual-workflows\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const id = new URL(page.url()).pathname.split("/").at(-1)!;

      // The Slack steps have no channel, so the workflow cannot be published, here or by the API.
      await openWorkflowEditor(page, project.organizationSlug, id);
      await page
        .getByTestId("visual-workflow-validation-issues")
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await statusSwitch(page, "draft").isDisabled()).toBe(true);
      const refused = await requestPublish(page, project, id);
      expect(refused).toMatchObject({ status: 400, body: { error: "invalid_graph" } });
      expect(await readWorkflow(id)).toMatchObject({ status: "draft", publishedVersion: null });

      await replaceSlackSteps(id);
      await openWorkflowEditor(page, project.organizationSlug, id);
      await statusSwitch(page, "draft").click();
      await statusSwitch(page, "active").waitFor({ state: "visible", timeout: 30_000 });
      expect(await readWorkflow(id)).toMatchObject({ status: "active", publishedVersion: 1 });

      const good = await uploadText(secret, project, "Welcome back");
      const bad = await uploadText(secret, project, "MOCK_AI_KEEP the source text");

      // Each file starts one run, which makes its job and waits for it.
      const waiting = await vi.waitFor(async () => {
        const runs = await readWorkflowRuns(id);
        expect(runs).toHaveLength(2);
        for (const run of runs) {
          expect((await readStepRuns(run.id)).machine_translate).toMatchObject([
            { status: "succeeded", output: { jobId: expect.any(String) } },
          ]);
        }
        return runs;
      }, BACKGROUND_WORK);
      expect(waiting.map(({ input }) => input.sourcePath).sort()).toEqual([good, bad].sort());
      const jobs = await db
        .select({ id: schema.jobs.id })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, project.projectId));
      expect(jobs).toHaveLength(2);
      for (const job of jobs) {
        expect(await waitForFileJob(job.id)).toMatchObject({ status: "succeeded" });
      }

      const finished = await vi.waitFor(async () => {
        await runCron(RESUME_CRON);
        const runs = await readWorkflowRuns(id);
        expect(runs.map(({ status }) => status)).toEqual(["succeeded", "succeeded"]);
        return runs;
      }, RESUMED);
      expect(finished.map((run) => run.id)).toEqual(waiting.map((run) => run.id));

      const expectBranch = async (path: string, passed: boolean) => {
        const run = finished.find(({ input }) => input.sourcePath === path)!;
        const steps = await readStepRuns(run.id);
        const jobId = steps.machine_translate?.[0]?.output.jobId;
        expect(jobs.map((job) => job.id)).toContain(jobId);
        expect(steps.run_qa).toMatchObject([
          { status: "succeeded", output: { passed, errorCount: passed ? 0 : 1 } },
        ]);
        expect(await readStepStatuses(run.id)).toMatchObject({
          wait: "succeeded",
          if: "succeeded",
          notify_slack: passed ? "succeeded" : "skipped",
          notify_slack_2: passed ? "skipped" : "succeeded",
          notify_slack_3: "skipped",
        });
        return jobId;
      };
      const goodJob = await expectBranch(good, true);
      expect(await expectBranch(bad, false)).not.toBe(goodJob);
    },
    TEST_TIMEOUT_MS + FILE_JOB_WORK.timeout,
  );

  // @journey flow.review
  it(
    "starts once when a proofread is done, and not for the work before it",
    async () => {
      const { page, owner, project } = await provisionProject();
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "After a proofread",
          [
            {
              id: "trigger",
              type: "trigger.job_changed",
              config: {
                projectId: project.projectId,
                eventTypes: ["job.status_changed"],
                jobKinds: ["proofread"],
                toStatuses: ["succeeded"],
              },
            },
            recordStep("record", { job: "{{ trigger.jobId }}", status: "{{ trigger.status }}" }),
          ],
          [["trigger", "record"]],
        ),
      );
      const [postEdit, proofread] = await seedPersonTasks(project, project.userId, [
        { title: "Post-edit the menu", ownerUserId: project.userId },
        { title: "Proofread the menu", ownerUserId: project.userId },
      ]);
      const tasks = [postEdit!, proofread!];
      const markDone = async (taskId: string) => {
        const response = await requestAs({ identity: owner }, "POST", `/jobs/${taskId}/mark-done`);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        await announceChanges(tasks);
      };

      // The post-edit is done, and the proofread opens.
      await markDone(postEdit!.id);
      expect(await readWorkflowRuns(id)).toEqual([]);

      await markDone(proofread!.id);
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({
        status: "succeeded",
        triggerSource: "job_changed",
        input: { jobId: proofread!.id, projectId: project.projectId, status: "succeeded" },
      });
      expect((await readStepRuns(run.id)).record).toMatchObject([
        { status: "succeeded", output: { job: proofread!.id, status: "succeeded" } },
      ]);

      // The next run of the scheduled job has nothing new to tell.
      await runCron("job-change-events");
      expect(await readWorkflowRuns(id)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.wait
  it(
    "stops a waiting run when a person cancels it",
    async () => {
      const { page, project } = await provisionProject();
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Wait an hour",
          [
            { id: "trigger", type: "trigger.webhook" },
            { id: "wait", type: "flow.wait", config: { mode: "duration", durationMs: 3_600_000 } },
            recordStep("after", { outcome: "waited" }),
          ],
          [
            ["trigger", "wait"],
            ["wait", "after", "completed"],
          ],
        ),
      );
      const url = await readWebhookUrl(page, project, id);
      expect(await sendWebhook(url, "{}")).toMatchObject({ status: 202 });
      // Before its time, the scheduled job leaves the run waiting.
      await runCron(RESUME_CRON);
      const [waiting] = await readWorkflowRuns(id);
      expect(waiting).toMatchObject({ status: "running", cancelRequestedAt: null });

      await openWorkflowEditor(page, project.organizationSlug, id);
      await page.getByRole("tab", { name: uiText(messages.executionsTab) }).click();
      await page.getByRole("button").filter({ hasText: "webhook" }).click();
      // This button's message is not exported.
      await page.getByRole("button", { name: "Cancel run", exact: true }).click();
      await vi.waitFor(async () => {
        const [run] = await readWorkflowRuns(id);
        expect(run?.cancelRequestedAt).not.toBeNull();
      }, BACKGROUND_WORK);

      await vi.waitFor(async () => {
        await runCron(RESUME_CRON);
        expect(await readWorkflowRuns(id)).toMatchObject([
          { id: waiting!.id, status: "cancelled" },
        ]);
      }, BACKGROUND_WORK);
      expect((await readStepStatuses(waiting!.id)).after).not.toBe("succeeded");
    },
    TEST_TIMEOUT_MS,
  );
});
