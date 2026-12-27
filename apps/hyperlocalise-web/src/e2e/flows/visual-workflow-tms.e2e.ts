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
 * The steps that work with Smartling, Phrase and Lokalise, through the two templates that use them:
 * a new file goes to the TMS as a job and comes back translated, and late jobs are reported. Waiting
 * runs and schedules go on through a scheduled job that works for every workspace, so this flow is in
 * SERIAL_FLOWS.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { changingStepSettingsMessages as visualWorkflowEditorMessages } from "@/packages/workflows/changing-step-settings/changing-step-settings.messages";
import { settingUpStepsMessages as messages } from "@/packages/workflows/setting-up-steps/setting-up-steps.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { db, schema } from "@/lib/database/client";
import { workflowTemplateCardsMessages } from "@/packages/automations/starting-automations/workflow-template-cards.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { readTranslations } from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import { waitForDone } from "../helpers/done-mark";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { SMARTLING, setSmartlingJobStatus } from "../helpers/smartling-fixture";
import {
  lokaliseForWork,
  phraseForWork,
  smartlingForWork,
  type TmsForWork,
} from "../helpers/tms-work-fixture";
import { uiText } from "../helpers/ui-text";
import {
  readStepRuns,
  readWorkflowRuns,
  stepCard,
  waitForWorkflowRuns,
} from "../helpers/visual-workflow-fixture";
import { chooseSetting, fillSetting, saveWorkflow, stepPanel } from "../helpers/workflow-editor";
import {
  finishTemplate,
  readMessages,
  startFromTemplate,
} from "../helpers/workflow-template-fixture";

const TEST_TIMEOUT_MS = 600_000;
/** Goes on with waiting runs, and starts scheduled workflows that are due. */
const WORKFLOW_CRON = "github-repository-automation-dispatch";
/** Each step asks the TMS every two seconds, and an import runs in the background. */
const TMS_WORK = { timeout: 240_000, interval: 3_000 };
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const SOURCE_PATH = "locales/en/app.json";
const STRINGS = { title: "Welcome aboard", cta: "Book a berth", footer: "See you at the harbour" };
const DAY_MS = 86_400_000;
const TMS_STEPS = ["tms_create_job", "tms_check_progress", "tms_get_translations"];
/** The template looks twice an hour, which a test can't wait for. */
const WAIT_SHORTLY = { wait: { pollingIntervalMs: 1_000 } };

/** An admin with an API key and a French and German project here. */
async function setUp() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Workflow TMS E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  const { secret } = await createApiKey(page, owner);
  const upload = () =>
    uploadSourceFile(secret, project.projectId, SOURCE_PATH, JSON.stringify(STRINGS), "app.json");
  return { page, owner, project, upload };
}

type Setup = Awaited<ReturnType<typeof setUp>>;

const tmsSettings = ({ provider, tmsProjectId }: TmsForWork, steps = TMS_STEPS) =>
  Object.fromEntries(steps.map((id) => [id, { provider, tmsProjectId }]));

/** Publishes the template that translates new files in a TMS. */
async function publishTranslateInTms({ page, project }: Setup, tms: TmsForWork) {
  const id = await startFromTemplate(
    page,
    project,
    workflowTemplateCardsMessages.workflowTemplateTranslateInTmsTitle,
  );
  await finishTemplate(page, project, id, { ...tmsSettings(tms), ...WAIT_SHORTLY });
  return id;
}

/** Waits until the run has opened its jobs and looked at them, and returns their IDs. */
async function waitForOpenJobs(workflowId: string) {
  return vi.waitFor(async () => {
    const [run] = await readWorkflowRuns(workflowId);
    const steps = await readStepRuns(run!.id);
    expect(steps.tms_check_progress?.at(-1)?.output).toMatchObject({ jobsEnded: false });
    return { runId: run!.id, jobIds: steps.tms_create_job!.at(-1)!.output!.jobIds as string[] };
  }, TMS_WORK);
}

/** Goes on with waiting runs until the workflow's run is over. */
async function finishRun(workflowId: string) {
  return vi.waitFor(async () => {
    await runCron(WORKFLOW_CRON);
    const [run] = await readWorkflowRuns(workflowId);
    expect(["succeeded", "failed"]).toContain(run!.status);
    return { run: run!, steps: await readStepRuns(run!.id) };
  }, TMS_WORK);
}

async function expectTranslatedInTms(setup: Setup, tms: TmsForWork, workflowId: string) {
  const { project, upload } = setup;
  await upload();
  const { runId, jobIds } = await waitForOpenJobs(workflowId);

  const [job, ...others] = await tms.readRequestedJobs();
  expect(others).toEqual([]);
  expect(job!.languages).toEqual([tms.french, tms.german]);
  expect(job!.fileName).toContain("app.json");
  expect(JSON.parse(job!.file)).toEqual(STRINGS);
  if (job!.title !== null) expect(job!.title).toBe("app.json");
  const dueIn = job!.dueAt.getTime() - Date.now();
  expect(Math.abs(dueIn - 5 * DAY_MS)).toBeLessThan(DAY_MS / 24);

  // Nobody has finished, so the run goes on waiting and nothing comes back.
  await runCron(WORKFLOW_CRON);
  expect((await readStepRuns(runId)).tms_get_translations).toBeUndefined();
  expect(await readTranslations(project.projectId, FRENCH)).toEqual({});

  // The German footer is not translated.
  await tms.finish(
    jobIds,
    { title: "Bienvenue à bord", cta: "Réserver une place", footer: "Rendez-vous au port" },
    { title: "Willkommen an Bord", cta: "Liegeplatz buchen" },
  );
  const { run, steps } = await finishRun(workflowId);
  expect(run.status, JSON.stringify(steps)).toBe("succeeded");
  expect(steps.tms_get_translations?.at(-1)?.output).toMatchObject({
    targetLocales: [FRENCH, GERMAN],
    importedCount: 5,
    importsFinished: true,
    unmatchedLanguages: [],
    notReadyLanguages: [],
  });
  expect(await readTranslations(project.projectId, FRENCH)).toEqual({
    title: { text: "Bienvenue à bord", status: "needs_review" },
    cta: { text: "Réserver une place", status: "needs_review" },
    footer: { text: "Rendez-vous au port", status: "needs_review" },
  });
  expect(await readTranslations(project.projectId, GERMAN)).toEqual({
    title: { text: "Willkommen an Bord", status: "needs_review" },
    cta: { text: "Liegeplatz buchen", status: "needs_review" },
  });
  expect(steps.run_qa?.at(-1)?.status).toBe("succeeded");
  // One message, about this file. The others are for a cancelled job and one that takes too long.
  expect(await readMessages(workflowId)).toMatchObject([
    { step: "notify_slack", text: expect.stringContaining("5 translations were imported") },
  ]);
}

describe("workflow steps for Smartling, Phrase and Lokalise", () => {
  useE2eBrowser();

  // @journey flow.build.template > flow.tms.job > flow.tms.progress > flow.tms.translations
  // @journey connect.tms.workflow
  it(
    "sends a new file to Smartling, and brings the translations back when the job is done",
    async () => {
      const setup = await setUp();
      const { page, owner, project } = setup;
      const tms = smartlingForWork();
      await tms.connect(page, owner);

      // A person picks the TMS and its project on each step.
      const id = await startFromTemplate(
        page,
        project,
        workflowTemplateCardsMessages.workflowTemplateTranslateInTmsTitle,
      );
      for (const step of TMS_STEPS) {
        // The template is wider than the canvas, so a click can miss a step at its edge.
        await stepCard(page, step).focus();
        await page.keyboard.press("Enter");
        await chooseSetting(page, messages.tmsProvider, SMARTLING);
        await fillSetting(page, messages.tmsProjectId, tms.tmsProjectId);
        await stepPanel(page)
          .getByText(uiText(visualWorkflowEditorMessages.tmsProviderHint))
          .waitFor({ state: "visible" });
      }
      await saveWorkflow(page);
      await waitForDone(page, doneMarkMessages.saved);
      await finishTemplate(page, project, id, WAIT_SHORTLY);

      await expectTranslatedInTms(setup, tms, id);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.tms.job > flow.tms.progress > flow.tms.translations
  // @journey connect.tms.workflow
  it.each([
    ["Phrase", phraseForWork],
    ["Lokalise", lokaliseForWork],
  ])(
    "sends a new file to %s, and brings the translations back when the work is done",
    async (_name, build) => {
      const setup = await setUp();
      const tms = build();
      await tms.connect(setup.page, setup.owner);

      await expectTranslatedInTms(setup, tms, await publishTranslateInTms(setup, tms));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.tms.progress > flow.error
  it(
    "imports nothing when the job is cancelled, and says so",
    async () => {
      const setup = await setUp();
      const { page, owner, project, upload } = setup;
      const tms = smartlingForWork();
      await tms.connect(page, owner);
      const id = await publishTranslateInTms(setup, tms);
      await upload();
      const { jobIds } = await waitForOpenJobs(id);

      await setSmartlingJobStatus(tms.account, jobIds[0]!, "CANCELLED");

      const { run, steps } = await finishRun(id);
      expect(run.status).toBe("succeeded");
      expect(steps.tms_get_translations).toMatchObject([{ status: "skipped" }]);
      expect(await readTranslations(project.projectId, FRENCH)).toEqual({});
      expect(await readMessages(id)).toMatchObject([
        { step: "notify_slack_2", text: expect.stringContaining(SOURCE_PATH) },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.tms.job > flow.error > flow.history
  it(
    "says why no job was made when the TMS refuses or is not connected, and tries once",
    async () => {
      const setup = await setUp();
      const { page, owner, upload } = setup;
      const smartling = smartlingForWork();
      await smartling.connect(page, owner);
      const refusal = async (tms: TmsForWork) => {
        const id = await publishTranslateInTms(setup, tms);
        await upload();
        expect(await waitForWorkflowRuns(id, 1)).toMatchObject({ status: "failed" });
        const [run] = await readWorkflowRuns(id);
        const steps = await readStepRuns(run!.id);
        // A second try could make the same job twice.
        expect(steps.tms_create_job).toHaveLength(1);
        await db
          .update(schema.visualWorkflows)
          .set({ status: "paused" })
          .where(eq(schema.visualWorkflows.id, id));
        return steps.tms_create_job![0]!.error;
      };

      // This person has Smartling, and the workflow asks for Phrase.
      expect(await refusal(phraseForWork())).toMatchObject({ code: "phrase_not_connected" });
      expect(await refusal({ ...smartling, tmsProjectId: "unknown" })).toMatchObject({
        code: "smartling_not_found",
      });
      await smartling.setMode("fail");
      expect(await refusal(smartling)).toMatchObject({
        code: "smartling_request_failed",
        message: expect.stringContaining("Smartling is down for maintenance"),
      });
      await smartling.setMode("normal");
      expect(await smartling.readRequestedJobs()).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.template > flow.time > flow.tms.late
  it(
    "lists late jobs in Slack each morning, and stays silent once none is late",
    async () => {
      const setup = await setUp();
      const { page, owner, project } = setup;
      const tms = smartlingForWork();
      const job = (jobName: string, jobStatus: string, dueInDays: number | null) => ({
        translationJobUid: randomUUID().slice(0, 12),
        jobName,
        jobStatus,
        targetLocaleIds: [tms.french],
        dueDate:
          dueInDays === null ? null : new Date(Date.now() + dueInDays * DAY_MS).toISOString(),
      });
      const late = [job("Harbour guide", "IN_PROGRESS", -2.5), job("Menu", "IN_PROGRESS", -1.5)];
      tms.project.jobs = [
        late[1]!,
        late[0]!,
        job("Next month", "IN_PROGRESS", 20),
        job("No date", "IN_PROGRESS", null),
        job("Finished late", "COMPLETED", -9),
      ];
      await tms.connect(page, owner);
      const id = await startFromTemplate(
        page,
        project,
        workflowTemplateCardsMessages.workflowTemplateLateTmsJobsTitle,
      );
      await finishTemplate(page, project, id, tmsSettings(tms, ["tms_check_progress"]));

      /** The next morning, `count` mornings after the workflow was turned on. */
      const nextMorning = async (count: number) => {
        await db
          .update(schema.visualWorkflows)
          .set({ nextRunAt: new Date(Date.now() - (10 - count) * 60_000) })
          .where(eq(schema.visualWorkflows.id, id));
        await vi.waitFor(async () => {
          await runCron(WORKFLOW_CRON);
          expect(await readWorkflowRuns(id)).toHaveLength(count);
        }, BACKGROUND_WORK);
        const run = await waitForWorkflowRuns(id, count);
        expect(run).toMatchObject({ status: "succeeded", triggerSource: "scheduled" });
        return (await readStepRuns(run.id)).tms_check_progress!.at(-1)!.output;
      };

      expect(await nextMorning(1)).toMatchObject({ openCount: 4, lateCount: 2 });
      const report = [
        {
          step: "notify_slack",
          // The one that is late the longest comes first.
          text: [
            "Late jobs in the TMS: 2",
            `• Harbour guide (${tms.french}), days late: 2`,
            `• Menu (${tms.french}), days late: 1`,
          ].join("\n"),
        },
      ];
      expect(await readMessages(id)).toMatchObject(report);

      for (const { translationJobUid } of late) {
        await setSmartlingJobStatus(tms.account, translationJobUid, "COMPLETED");
      }
      expect(await nextMorning(2)).toMatchObject({ openCount: 2, lateCount: 0, lateJobs: [] });
      // Still only the first morning's message.
      expect(await readMessages(id)).toMatchObject(report);
    },
    TEST_TIMEOUT_MS,
  );
});
