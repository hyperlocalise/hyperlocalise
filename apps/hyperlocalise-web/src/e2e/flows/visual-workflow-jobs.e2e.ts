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
 * Steps of a visual workflow that depend on a job: a run that makes an AI translation job and waits
 * for it, and a run that starts when a person's task is done and sends the file on to another
 * project. The runs go on through scheduled jobs that work for every workspace.
 */
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import { seedPostEditTask, seedTranslations } from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import {
  addSourceFile,
  FILE_JOB_WORK,
  signInToNewWorkspace,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { announceChanges, requestAs } from "../helpers/person-task-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  readWorkflowRuns,
  recordStep,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
} from "../helpers/visual-workflow-fixture";

const TEST_TIMEOUT_MS = 300_000;
/** The scheduled job that goes on with waiting runs. */
const RESUME_CRON = "github-repository-automation-dispatch";
const CHINESE = "zh-CN";
const FRENCH = "fr-FR";

/** The strings of a project's files, by key. */
async function readSourceStrings(projectId: string) {
  const keys = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(keys.map(({ key, sourceText }) => [key, sourceText]));
}

describe("a visual workflow that depends on a job", () => {
  useE2eBrowser();

  // @journey start.workflow > ai.done
  it(
    "makes a translation job, waits until it is finished, and then goes on",
    async () => {
      const workspace = await signInToNewWorkspace();
      const page = getE2ePage();
      const { project, fileId, projectId } = await addSourceFile(workspace, {
        strings: { pay: "Pay now" },
      });
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Translate and report",
          [
            { id: "trigger", type: "trigger.webhook" },
            {
              id: "translate",
              type: "action.create_translation_job",
              config: {
                sourceKind: "file",
                projectId,
                sourceFileId: fileId,
                sourceLocale: "en-US",
                targetLocales: FRENCH,
              },
            },
            {
              id: "progress",
              type: "action.check_progress",
              config: {
                projectId,
                sourceFileId: fileId,
                jobId: "{{ nodes.translate.jobId }}",
              },
            },
            {
              id: "wait",
              type: "flow.wait",
              config: {
                mode: "condition",
                condition: "{{ nodes.progress.jobFinished }}",
                timeoutMs: 3_600_000,
                pollingIntervalMs: 1_000,
              },
            },
            recordStep("report", {
              status: "{{ nodes.progress.jobStatus }}",
              translated: "{{ nodes.progress.translatedPercent }}",
            }),
            recordStep("late", { status: "late" }),
          ],
          [
            ["trigger", "translate"],
            ["translate", "progress"],
            ["progress", "wait"],
            ["wait", "report", "completed"],
            ["wait", "late", "timed_out"],
          ],
        ),
      );
      const url = await readWebhookUrl(page, project, id);
      expect(await sendWebhook(url, "{}")).toMatchObject({ status: 202 });

      const [job] = await vi.waitFor(async () => {
        const jobs = await db
          .select({ id: schema.jobs.id, input: schema.jobs.inputPayload })
          .from(schema.jobs)
          .where(eq(schema.jobs.projectId, projectId));
        expect(jobs).toHaveLength(1);
        return jobs;
      }, BACKGROUND_WORK);
      expect(job!.input).toMatchObject({ sourceFileId: fileId, targetLocales: [FRENCH] });
      expect(await waitForFileJob(job!.id)).toMatchObject({ status: "succeeded" });

      await vi.waitFor(
        async () => {
          await runCron(RESUME_CRON);
          expect(await readWorkflowRuns(id)).toMatchObject([{ status: "succeeded" }]);
        },
        { ...BACKGROUND_WORK, interval: 2_000 },
      );
      const run = await waitForWorkflowRuns(id, 1);
      const steps = await readStepRuns(run.id);
      // The step after the wait has the job as it is now, not as it was before the wait.
      expect(steps.report).toMatchObject([{ output: { status: "succeeded", translated: "100" } }]);
      expect(await readStepStatuses(run.id)).toMatchObject({ wait: "succeeded", late: "skipped" });
      const translations = await db
        .select({ text: schema.projectTranslations.text })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.projectId, projectId));
      expect(translations).toEqual([{ text: `[${FRENCH}] Pay now` }]);
    },
    TEST_TIMEOUT_MS + FILE_JOB_WORK.timeout,
  );

  // @journey edit.done > after.next-project
  // @journey files.source.auto
  it(
    "sends the approved translation of a finished task to a second project as its source file",
    async () => {
      const workspace = await signInToNewWorkspace();
      const page = getE2ePage();
      const file = await addSourceFile(workspace, {
        strings: { pay: "付款", title: "欢迎" },
        filename: `${CHINESE}.json`,
        sourceLocale: CHINESE,
        targetLocales: [FRENCH],
      });
      const { project } = file;
      const second = await provisionNativeProjectFixture(workspace.identity, "From French E2E", {
        sourceLocale: FRENCH,
        targetLocales: ["de-DE"],
      });
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Send French on",
          [
            {
              id: "trigger",
              type: "trigger.job_changed",
              config: {
                projectId: project.projectId,
                eventTypes: ["job.status_changed"],
                jobKinds: ["post_edit"],
                toStatuses: ["succeeded"],
              },
            },
            {
              id: "send",
              type: "action.translation_as_source",
              config: { destinationProjectId: second.projectId },
            },
          ],
          [["trigger", "send"]],
        ),
      );
      const [version] = await db
        .select({
          id: schema.repositorySourceFileVersions.id,
          sourcePath: schema.repositorySourceFileVersions.sourcePath,
        })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.projectId, project.projectId));
      const finishTask = async (title: string) => {
        const taskId = await seedPostEditTask(project, {
          ownerUserId: project.userId,
          title,
          file: {
            sourcePath: version!.sourcePath,
            storedFileId: file.fileId,
            versionId: version!.id,
            keyIds: {},
          },
        });
        const response = await requestAs(workspace, "POST", `/jobs/${taskId}/mark-done`);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        await announceChanges([{ id: taskId, title }]);
      };

      // One string still waits for approval, so nothing is sent.
      await seedTranslations(project, FRENCH, {
        pay: { text: "Payer", status: "approved" },
        title: { text: "Bienvenue", status: "needs_review" },
      });
      await finishTask("Post-edit the first draft");
      const refused = await waitForWorkflowRuns(id, 1);
      expect(refused.status).toBe("failed");
      expect((await readStepRuns(refused.id)).send!.at(-1)).toMatchObject({
        status: "failed",
        error: { code: "translations_not_approved" },
      });
      expect(await readSourceStrings(second.projectId)).toEqual({});

      await db
        .update(schema.projectTranslations)
        .set({ status: "approved" })
        .where(eq(schema.projectTranslations.projectId, project.projectId));
      await finishTask("Post-edit the last string");
      const sent = await waitForWorkflowRuns(id, 2);
      const steps = await readStepRuns(sent.id);
      expect(sent.status, JSON.stringify(steps)).toBe("succeeded");
      expect(steps.send).toMatchObject([
        {
          output: {
            sent: true,
            destinationProjectId: second.projectId,
            // The path names the language that was sent.
            path: version!.sourcePath.replace(CHINESE, FRENCH),
          },
        },
      ]);
      await vi.waitFor(async () => {
        expect(await readSourceStrings(second.projectId)).toEqual({
          pay: "Payer",
          title: "Bienvenue",
        });
      }, BACKGROUND_WORK);
    },
    TEST_TIMEOUT_MS,
  );
});
