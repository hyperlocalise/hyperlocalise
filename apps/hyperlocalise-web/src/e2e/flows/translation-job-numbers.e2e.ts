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
 * What a file translation job reports about itself: the strings Reports counts as its work, and how
 * many the job's page says it translated.
 *
 * A job's work is what it had to translate and the project took from it. Strings the project had
 * translated before are not its work, and neither is an answer the project did not keep because a
 * person got there first. Strings it leaves for people count as work it did not finish.
 *
 * The queued pipeline and the web app's workflow each record this on their own, so the rules run on
 * both. What people do while a job waits runs on the pipeline only, whose workers a test can pause.
 */
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { jobActivityViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-activity-view.messages";
import { jobDetailTaskViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-task-view.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { activityTabMessages } from "@/components/reports/activity-tab.messages";
import { reportsPageMessages } from "@/components/reports/reports-page.messages";
import { taskReportMessages } from "@/components/reports/task-report.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";
import type { CompletionSource, ReportUnit } from "@/lib/reporting/report-units";
import type { MatchBucket } from "@/lib/reporting/word-analysis";

import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import { lockString, readTranslations } from "../helpers/content-editor-fixture";
import {
  addGlossaryTerm,
  addProjectMemory,
  addSourceFile,
  FILE_JOB_WORK,
  type JobWorkspace,
  PIPELINE_RUN,
  type ProjectSourceFile,
  readFileJob,
  signInToNewWorkspace,
  startFileJob,
  waitForFileJob,
  waitForRun,
} from "../helpers/file-job-fixture";
import { activityRow, expectToast, jobButton, openJobPage } from "../helpers/job-page-fixture";
import { publicApiJson, publicApiRequest } from "../helpers/public-api";
import {
  captureWork,
  expectFigure,
  openReport,
  type ReportAnswer,
  skipSavesSoFar,
} from "../helpers/reporting-fixture";
import { uiText } from "../helpers/ui-text";
import {
  sendToWorker,
  waitForIdleWorker,
  waitForWaitingMessages,
  withWorkerPaused,
} from "../helpers/worker-lambdas";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

// Read from process.env rather than `@/lib/env`: importing the validated env here can cache a
// half-loaded module graph before the stack is ready.
const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const TIMEOUT = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const PREPARE = "file-translation-prepare";
const CHUNK = "file-translation-chunk";
const FINISH = "file-translation-finish";

/** Where finished text came from. Unknown would be a bug: a job always knows. */
type Source = CompletionSource | "unknown";

/**
 * A job's work in Reports: each of its strings by language and key, and where the finished text came
 * from. Null for a string it has not finished.
 */
type Work = Record<string, Record<string, Source | null>>;

type JobReportAnswer = {
  taskReport: {
    words: {
      rows: {
        targetLocale: string;
        step: string;
        bands: Partial<Record<MatchBucket, number>>;
        total: number;
        finished: number;
      }[];
    };
  };
};

/** What the AI mock answers for a text. */
const fromAi = (text: string, locale = FRENCH) => `[${locale}] ${text}`;

async function readKeyIds(projectId: string): Promise<Record<string, string>> {
  const keys = await db
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(keys.map(({ key, id }) => [key, id]));
}

/** The text saved in the project for one language, by key. */
async function readTexts(projectId: string, locale = FRENCH) {
  const translations = await readTranslations(projectId, locale);
  return Object.fromEntries(Object.entries(translations).map(([key, { text }]) => [key, text]));
}

/** Changes one of the file's strings through public-api. */
async function changeString(
  file: ProjectSourceFile,
  key: string,
  change: { method: "PUT" | "PATCH" | "DELETE"; path?: string; body?: object },
) {
  const keyId = (await readKeyIds(file.projectId))[key]!;
  const response = await publicApiRequest(
    file.secret,
    `/v1/projects/${file.projectId}/strings/${keyId}${change.path ?? ""}`,
    {
      method: change.method,
      ...(change.body
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(change.body),
          }
        : {}),
    },
  );
  expect(response.ok, `${change.method} ${key}: ${await response.text()}`).toBe(true);
}

/** Saves a person's translation of a string. */
async function translateByHand(
  file: ProjectSourceFile,
  key: string,
  text: string,
  { locale = FRENCH, status = "needs_review" }: { locale?: string; status?: string } = {},
) {
  await changeString(file, key, {
    method: "PUT",
    path: `/translations/${locale}`,
    body: { text, status },
  });
}

async function changeProject(
  file: ProjectSourceFile,
  settings: Partial<typeof schema.projects.$inferInsert>,
) {
  await db.update(schema.projects).set(settings).where(eq(schema.projects.id, file.projectId));
}

/** Reads the strings Reports holds as this job's work from the records the job wrote. */
async function readWork(jobId: string): Promise<Work> {
  const rows = await db
    .select({
      locale: schema.reportingAnalyses.targetLocale,
      key: schema.reportingAnalyses.segmentId,
      completionId: schema.reportingActivity.id,
      source: schema.reportingActivity.source,
    })
    .from(schema.reportingAnalyses)
    .leftJoin(
      schema.reportingActivity,
      and(
        eq(schema.reportingActivity.analysisId, schema.reportingAnalyses.id),
        eq(schema.reportingActivity.kind, "completion"),
      ),
    )
    .where(
      and(eq(schema.reportingAnalyses.jobId, jobId), eq(schema.reportingAnalyses.isCurrent, true)),
    );
  const work: Work = {};
  for (const { locale, key, completionId, source } of rows) {
    // A second completion of a string would show up here as a second row.
    expect(work[locale]?.[key], `${locale} ${key} is recorded once`).toBeUndefined();
    (work[locale] ??= {})[key] = completionId ? (source ?? "unknown") : null;
  }
  return work;
}

/** Reads one of the workspace's activity figures from public-api, for a job or a project. */
async function readActivity(file: ProjectSourceFile, filter: Record<string, string>) {
  const query = new URLSearchParams({ unit: "strings", ...filter });
  const { activity } = await publicApiJson<ReportAnswer<"activity">>(
    file.secret,
    `/v1/reports/activity?${query}`,
  );
  return activity.current;
}

/** A job's own report from public-api: a line for each language it has work in. */
async function readJobReport(file: ProjectSourceFile, jobId: string, unit: ReportUnit) {
  const { taskReport } = await publicApiJson<JobReportAnswer>(
    file.secret,
    `/v1/jobs/${jobId}/report?unit=${unit}`,
  );
  return Object.fromEntries(
    taskReport.words.rows
      .filter((row) => row.step === "translation")
      .map(({ targetLocale, total, finished, bands }) => [
        targetLocale,
        { total, finished, bands },
      ]),
  );
}

const countBy = (sources: (Source | null)[], source: Source) =>
  sources.filter((value) => value === source).length;

/**
 * Checks a finished job's work in what it recorded, and in the numbers people see for it: its own
 * report and the workspace's.
 */
async function expectWork(file: ProjectSourceFile, jobId: string, work: Work) {
  expect(await readWork(jobId)).toEqual(work);

  await skipSavesSoFar(file.organizationId);
  await captureWork();
  const report = await readJobReport(file, jobId, "strings");
  const totals = Object.entries(report).map(([locale, { total, finished }]) => [
    locale,
    { total, finished },
  ]);
  expect(Object.fromEntries(totals)).toEqual(
    Object.fromEntries(
      Object.entries(work).map(([locale, strings]) => {
        const sources = Object.values(strings);
        return [
          locale,
          { total: sources.length, finished: sources.filter((source) => source !== null).length },
        ];
      }),
    ),
  );

  const sources = Object.values(work).flatMap((strings) => Object.values(strings));
  const finished = sources.filter((source) => source !== null).length;
  expect(await readActivity(file, { jobId })).toMatchObject({
    arrived: sources.length,
    arrivedDone: finished,
    // The job is over, so nobody is on what it left.
    abandoned: sources.length - finished,
    finished,
    finishedBySource: {
      memory: countBy(sources, "memory"),
      ai: countBy(sources, "ai"),
      person: 0,
      import: 0,
      unknown: 0,
    },
  });
}

/** Checks what the open job page says about one language. */
async function expectLanguage(
  page: Page,
  locale: string,
  counts: { translated: number; total: number; held?: number },
) {
  const row = activityRow(page, locale).filter({
    hasText: uiText(jobActivityViewMessages.localeProgress, {
      translated: counts.translated,
      total: counts.total,
    }),
  });
  await row.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const text = await row.first().innerText();
  const leftForPeople = uiText(jobActivityViewMessages.localeHeld, { count: counts.held ?? "" });
  expect(text.includes(leftForPeople.trim()), `${locale} strings left for people: ${text}`).toBe(
    counts.held !== undefined,
  );
}

async function openReportTab(page: Page) {
  await page
    .getByRole("tab", { name: uiText(jobDetailTaskViewMessages.reportTab), exact: true })
    .click();
}

describe.skipIf(!REPORTS_ENABLED)("what a file translation job reports", () => {
  useE2eBrowser();

  describe.each([
    { engine: "the workflow", pipeline: false },
    { engine: "the queued pipeline", pipeline: true },
  ])("on $engine", ({ pipeline }) => {
    let workspace: JobWorkspace;

    beforeAll(async () => {
      workspace = await signInToNewWorkspace();
      if (pipeline) {
        await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
      }
    }, 180_000);

    /** Runs a job that is expected to end with this status, on the engine under test. */
    async function runJob(file: ProjectSourceFile, status = "succeeded") {
      const jobId = await startFileJob(file);
      const job = await waitForFileJob(jobId);
      expect(job.status, JSON.stringify(job)).toBe(status);
      expect(PIPELINE_RUN.test(job.runId ?? "")).toBe(pipeline);
      return { jobId, job };
    }

    it(
      "counts what the memory and AI translated, not what the project had, the same everywhere",
      async () => {
        const page = getE2ePage();
        const file = await addSourceFile(workspace, {
          strings: {
            saved: "Keep my saved words", // 4 words
            savedToo: "Open the front door", // 4 words, and in the memory with the same text
            remembered: "Save your changes", // 3 words
            close: "Open the monthly report for review", // 6 words
            fresh: "Invite a new teammate", // 4 words
            copy: "Invite a new teammate", // 4 words
          },
        });
        await addProjectMemory(file, {
          "Open the front door": "Ouvrez la porte",
          "Save your changes": "Enregistrez vos modifications",
          // One word more: a match of 89%.
          "Open the monthly report for review now": "Ouvrez le rapport mensuel maintenant",
        });
        await translateByHand(file, "saved", "Garder mes mots");
        await translateByHand(file, "savedToo", "Ouvrez la porte");

        const { jobId } = await runJob(file);

        await expectWork(file, jobId, {
          [FRENCH]: { remembered: "memory", close: "ai", fresh: "ai", copy: "ai" },
        });
        expect(await readJobReport(file, jobId, "words")).toEqual({
          [FRENCH]: {
            total: 17,
            finished: 17,
            bands: { "100": 3, "85-94": 6, new: 4, repetition: 4 },
          },
        });

        await openJobPage(page, file.project, jobId);
        await expectLanguage(page, FRENCH, { translated: 6, total: 6 });
        await page
          .getByText(uiText(jobActivityViewMessages.localeReused, { count: 3 }), { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await openReportTab(page);
        const words = uiText(reportsPageMessages.unitWords);
        await expectFigure(
          page,
          uiText(taskReportMessages.unitsToTranslate, { unit: words }),
          "17",
        );
        await expectFigure(page, uiText(taskReportMessages.finished), "17");
        await expectFigure(page, uiText(taskReportMessages.progress), "100%");

        await openReport(page, file.project.organizationSlug, "activity", {
          project: file.projectId,
        });
        await expectFigure(page, uiText(activityTabMessages.wordsToTranslate), "17");
        await expectFigure(page, uiText(activityTabMessages.wordsFinished), "17");
      },
      TIMEOUT,
    );

    it(
      "has no work when the project already has every translation, and leaves the first job's alone",
      async () => {
        const page = getE2ePage();
        const file = await addSourceFile(workspace, {
          strings: { welcome: "Welcome back", signOut: "Sign out" },
        });
        const work: Work = { [FRENCH]: { welcome: "ai", signOut: "ai" } };
        const first = await runJob(file);
        await expectWork(file, first.jobId, work);

        const second = await runJob(file);

        await expectWork(file, second.jobId, {});
        await expectWork(file, first.jobId, work);
        expect(await readActivity(file, { projectId: file.projectId })).toMatchObject({
          arrived: 2,
          finished: 2,
        });
        await openJobPage(page, file.project, second.jobId);
        await expectLanguage(page, FRENCH, { translated: 2, total: 2 });
        await openReportTab(page);
        await page
          .getByText(uiText(taskReportMessages.noWords), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      },
      TIMEOUT,
    );

    it(
      "shows strings left for people with AI off as not translated, some or all of a language",
      async () => {
        const page = getE2ePage();
        const file = await addSourceFile(workspace, {
          strings: {
            remembered: "Save your changes",
            left: "Invite a new teammate",
            leftToo: "Print the invoice",
          },
          targetLocales: [FRENCH, GERMAN],
        });
        // In French only, so nothing is translated into German.
        await addProjectMemory(file, { "Save your changes": "Enregistrez vos modifications" });
        await changeProject(file, { pretranslationAiFill: false });

        const { jobId } = await runJob(file);

        await expectWork(file, jobId, {
          [FRENCH]: { remembered: "memory", left: null, leftToo: null },
          [GERMAN]: { remembered: null, left: null, leftToo: null },
        });
        await openJobPage(page, file.project, jobId);
        await expectLanguage(page, FRENCH, { translated: 1, total: 3, held: 2 });
        await expectLanguage(page, GERMAN, { translated: 0, total: 3, held: 3 });
      },
      TIMEOUT,
    );

    it(
      "leaves for people what breaks a strict glossary, the project's own translations too",
      async () => {
        const page = getE2ePage();
        const file = await addSourceFile(workspace, {
          strings: {
            fresh: "Open the workspace",
            broken: "Close the workspace",
            right: "Rename the workspace",
            other: "Sign out",
          },
        });
        // The AI mock repeats the source, so it never uses the French term.
        await addGlossaryTerm(file, "workspace", "espace de travail");
        await changeProject(file, { pretranslationStrictTerminology: true });
        await translateByHand(file, "broken", "Fermer le workspace");
        await translateByHand(file, "right", "Renommer cet espace de travail");

        const { jobId } = await runJob(file);

        await expectWork(file, jobId, { [FRENCH]: { fresh: null, broken: null, other: "ai" } });
        expect(await readTexts(file.projectId)).toEqual({
          broken: "Fermer le workspace",
          right: "Renommer cet espace de travail",
          other: fromAi("Sign out"),
        });
        await openJobPage(page, file.project, jobId);
        await expectLanguage(page, FRENCH, { translated: 2, total: 4, held: 2 });
      },
      TIMEOUT,
    );

    it(
      "counts the strings a failed language did finish, and gives its next job only the rest",
      async () => {
        const page = getE2ePage();
        const file = await addSourceFile(workspace, {
          strings: { broken: `MOCK_AI_FAIL_${GERMAN}`, fine: "Sign out" },
          targetLocales: [FRENCH, GERMAN],
        });

        const { jobId, job } = await runJob(file);
        expect(job.outcome.failedLocales).toEqual([GERMAN]);
        const followUpId = job.outcome.followUpJobId!;
        expect((await waitForFileJob(followUpId)).status).toBe("failed");

        await expectWork(file, jobId, {
          [FRENCH]: { broken: "ai", fine: "ai" },
          [GERMAN]: { broken: null, fine: "ai" },
        });
        // The first job saved the other string, so it is not the second one's work.
        await expectWork(file, followUpId, { [GERMAN]: { broken: null } });
        // The project had four strings to translate, however many jobs tried.
        expect(await readActivity(file, { projectId: file.projectId })).toMatchObject({
          arrived: 4,
          arrivedDone: 3,
          abandoned: 1,
          finished: 3,
        });
        await openJobPage(page, file.project, jobId);
        await expectLanguage(page, FRENCH, { translated: 2, total: 2 });
        await expectLanguage(page, GERMAN, { translated: 1, total: 2 });
      },
      TIMEOUT,
    );

    it(
      "gives up a string that a person translated before the job was retried",
      async () => {
        const page = getE2ePage();
        const file = await addSourceFile(workspace, {
          strings: { broken: "MOCK_AI_FAIL", fine: "Sign out" },
        });
        const { jobId, job } = await runJob(file, "failed");
        // Its one automatic retry, so that nothing else runs on the file.
        expect((await waitForFileJob(job.outcome.followUpJobId!)).status).toBe("failed");
        await expectWork(file, jobId, { [FRENCH]: { broken: null, fine: "ai" } });

        await translateByHand(file, "broken", "Réparé");
        await openJobPage(page, file.project, jobId);
        await jobButton(page, nativeJobDetailContentMessages.retryJob).first().click();
        await expectToast(page, uiText(nativeJobDetailContentMessages.jobQueuedForRetry));
        await vi.waitFor(async () => {
          expect((await readFileJob(jobId)).status).toBe("succeeded");
        }, FILE_JOB_WORK);

        await expectWork(file, jobId, { [FRENCH]: { fine: "ai" } });
        expect(await readTexts(file.projectId)).toEqual({
          broken: "Réparé",
          fine: fromAi("Sign out"),
        });
        await openJobPage(page, file.project, jobId);
        await expectLanguage(page, FRENCH, { translated: 2, total: 2 });
      },
      TIMEOUT,
    );
  });

  describe("on the queued pipeline, while it runs", () => {
    let workspace: JobWorkspace;

    beforeAll(async () => {
      workspace = await signInToNewWorkspace();
      await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
    }, 180_000);

    /** Starts a job and stops it before this worker, runs `meanwhile`, and lets the job go on. */
    async function pauseJobAt(
      worker: typeof PREPARE | typeof CHUNK | typeof FINISH,
      file: ProjectSourceFile,
      meanwhile: (jobId: string) => Promise<void>,
    ) {
      return withWorkerPaused(worker, async () => {
        const jobId = await startFileJob(file);
        if (worker !== PREPARE) {
          await waitForRun(jobId, worker === CHUNK ? "translating" : "finishing");
        }
        await waitForWaitingMessages(worker, 1);
        await meanwhile(jobId);
        return jobId;
      });
    }

    async function expectSucceeded(jobId: string) {
      const job = await waitForFileJob(jobId);
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      expect(job.runId).toMatch(PIPELINE_RUN);
      await waitForRun(jobId, "done");
    }

    it.each([
      { moment: "before AI translates them", worker: CHUNK },
      { moment: "before the job saves them", worker: FINISH },
    ] as const)(
      "does not count strings that people change, lock, hide or delete $moment",
      async ({ worker }) => {
        const file = await addSourceFile(workspace, {
          strings: {
            untouched: "Sign out",
            rewritten: "Save your changes",
            sameText: "Print the invoice",
            approved: "Share this folder",
            locked: "Rename this project",
            hidden: "Archive this project",
            deleted: "Invite a new teammate",
          },
        });
        const jobId = await pauseJobAt(worker, file, async () => {
          await translateByHand(file, "rewritten", "Enregistrez tout");
          // The words the AI answers with, but typed by a person.
          await translateByHand(file, "sameText", fromAi("Print the invoice"));
          await translateByHand(file, "approved", "Partagez ce dossier", { status: "approved" });
          await lockString(file, (await readKeyIds(file.projectId)).locked!);
          await changeString(file, "hidden", { method: "PATCH", body: { hidden: true } });
          await changeString(file, "deleted", { method: "DELETE" });
        });
        await expectSucceeded(jobId);

        expect(await readTexts(file.projectId)).toEqual({
          untouched: fromAi("Sign out"),
          rewritten: "Enregistrez tout",
          sameText: fromAi("Print the invoice"),
          approved: "Partagez ce dossier",
        });
        await expectWork(file, jobId, {
          [FRENCH]: {
            untouched: "ai",
            rewritten: null,
            sameText: null,
            approved: null,
            locked: null,
            hidden: null,
            deleted: null,
          },
        });
      },
      TIMEOUT,
    );

    it(
      "does not take on a string that a person translates before the job looks at the project",
      async () => {
        const file = await addSourceFile(workspace, {
          strings: { theirs: "Save your changes", open: "Sign out" },
          targetLocales: [FRENCH, GERMAN],
        });
        const jobId = await pauseJobAt(PREPARE, file, async () => {
          await translateByHand(file, "theirs", "Enregistrez tout");
        });
        await expectSucceeded(jobId);

        // Theirs is the French one only.
        await expectWork(file, jobId, {
          [FRENCH]: { open: "ai" },
          [GERMAN]: { theirs: "ai", open: "ai" },
        });
        expect(await readTexts(file.projectId)).toEqual({
          theirs: "Enregistrez tout",
          open: fromAi("Sign out"),
        });
      },
      TIMEOUT,
    );

    it(
      "keeps the count when the finish message comes again after people have edited the results",
      async () => {
        const file = await addSourceFile(workspace, {
          strings: { rewritten: "Save your changes", approved: "Sign out" },
        });
        const jobId = await pauseJobAt(FINISH, file, async (id) => {
          const { workflowRunId } = await waitForRun(id, "finishing");
          await sendToWorker(FINISH, file.organizationId, {
            version: 1,
            jobId: id,
            runId: workflowRunId,
          });
          await waitForWaitingMessages(FINISH, 2);
        });
        await expectSucceeded(jobId);
        await waitForIdleWorker(FINISH);
        const work: Work = { [FRENCH]: { rewritten: "ai", approved: "ai" } };
        await expectWork(file, jobId, work);

        await translateByHand(file, "rewritten", "Enregistrez tout");
        await translateByHand(file, "approved", fromAi("Sign out"), { status: "approved" });
        const { runId } = await readFileJob(jobId);
        await sendToWorker(FINISH, file.organizationId, { version: 1, jobId, runId });
        await waitForIdleWorker(FINISH);

        await expectWork(file, jobId, work);
        expect(await readTexts(file.projectId)).toEqual({
          rewritten: "Enregistrez tout",
          approved: fromAi("Sign out"),
        });
      },
      TIMEOUT,
    );

    it(
      "finishes nothing in Reports for a job cancelled while its strings waited",
      async () => {
        const file = await addSourceFile(workspace, {
          strings: { welcome: "Welcome back", signOut: "Sign out" },
        });
        const jobId = await pauseJobAt(CHUNK, file, async (id) => {
          await publicApiJson(file.secret, `/v1/jobs/${id}/cancel`, 200, { method: "POST" });
        });
        await waitForIdleWorker(CHUNK);

        expect((await readFileJob(jobId)).status).toBe("cancelled");
        await expectWork(file, jobId, { [FRENCH]: { welcome: null, signOut: null } });
      },
      TIMEOUT,
    );

    it(
      "adds up the strings of every chunk in every language",
      async () => {
        const page = getE2ePage();
        const keys = Array.from({ length: 100 }, (_, index) => `item${index}`);
        const file = await addSourceFile(workspace, {
          strings: Object.fromEntries(keys.map((key, index) => [key, `Open file number ${index}`])),
          targetLocales: [FRENCH, GERMAN],
        });
        const jobId = await startFileJob(file);
        await expectSucceeded(jobId);

        const all = Object.fromEntries(keys.map((key) => [key, "ai" as const]));
        await expectWork(file, jobId, { [FRENCH]: all, [GERMAN]: all });

        const events = await db
          .select({ locale: schema.jobEvents.locale, payload: schema.jobEvents.payload })
          .from(schema.jobEvents)
          .where(
            and(eq(schema.jobEvents.jobId, jobId), eq(schema.jobEvents.type, "locale_progress")),
          );
        const progress = events.map(({ payload }) => payload as Record<string, number>);
        expect(progress.length).toBeGreaterThan(0);
        for (const payload of progress) {
          expect(payload.totalCount).toBe(100);
          expect(payload.translatedCount).toBeLessThanOrEqual(100);
          expect(payload).not.toHaveProperty("heldCount");
        }
        await openJobPage(page, file.project, jobId);
        await expectLanguage(page, FRENCH, { translated: 100, total: 100 });
        await expectLanguage(page, GERMAN, { translated: 100, total: 100 });
      },
      TIMEOUT,
    );
  });
});
