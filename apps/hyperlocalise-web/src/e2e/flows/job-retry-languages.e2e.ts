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
 * Retrying only the languages of a failed job that did not finish: the project overview offers it,
 * the finished languages keep their files and people's edits, and AI is not asked for them again.
 *
 * The pages are tested on image jobs. They translate one language after the other and fail at the
 * first that AI refuses, so some languages are done and the rest are left. A job on a text file that
 * finishes any language succeeds instead. In the workflow a follow-up job then takes the others.
 *
 * Retrying a whole job from its page is covered in job-page.e2e.ts.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { projectOverviewFocusMessages as focusMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-focus.messages";
import { projectOverviewPanelsMessages as panelsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-panels.messages";
import { jobActivityViewMessages } from "@/packages/jobs/following-jobs/job-activity-view.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";
import { updateJobs } from "@/lib/job-change-events/job-writes";

import { E2E_DEFAULT_LOCALE } from "../constants";
import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import { readTranslations } from "../helpers/content-editor-fixture";
import { waitForDone } from "../helpers/done-mark";
import {
  addSourceFile,
  downloadJobOutput,
  type JobSourceFile,
  type JobWorkspace,
  PIPELINE_RUN,
  readFileJob,
  signInToNewWorkspace,
  startFileJob,
  translateByHand,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { pngWithText, textInPng } from "../helpers/image-file";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  displayNameOf,
  expectActivity,
  expectLanguageCounts,
  openJobPage,
  openJobPageWithAuthorization,
  readActionEvents,
} from "../helpers/job-page-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { orgRequest } from "../helpers/members";
import { languageName, openOverview } from "../helpers/project-overview";
import { publicApiRequest, uploadSourceFile } from "../helpers/public-api";
import { readJobWork } from "../helpers/reporting-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const TEST_TIMEOUT_MS = 480_000;
const UI_TIMEOUT_MS = 30_000;
const SOURCE_LOCALE = "en-US";
const FRENCH = "fr-FR";
const SPANISH = "es-ES";
const GERMAN = "de-DE";
const ITALIAN = "it-IT";
const JAPANESE = "ja-JP";

/** An image that a job translates, in a project of its own. */
type SourceImage = JobWorkspace & JobSourceFile & { project: NativeProjectFixture; text: string };

/** Has the AI mock refuse the project's images from now on: one language, all, or none (null). */
async function refuseImages(projectId: string, refused: string | null) {
  // Only an image's prompt is searched for this marker, and the project's context is part of it.
  const marker = refused === "all" ? "MOCK_AI_FAIL" : `MOCK_AI_FAIL_${refused}`;
  await db
    .update(schema.projects)
    .set({ translationContext: refused === null ? "" : marker })
    .where(eq(schema.projects.id, projectId));
}

/** Runs a job on a new image that the AI mock refuses in one language, or in all. */
async function runFailingImageJob(
  workspace: JobWorkspace,
  targetLocales: string[],
  refused: string,
) {
  const project = await provisionNativeProjectFixture(workspace.identity, "Retry languages E2E", {
    sourceLocale: SOURCE_LOCALE,
    targetLocales,
  });
  const { organizationId, projectId } = project;
  await refuseImages(projectId, refused);
  // The AI mock finds an image's requests by its text, so no other image has the same.
  const id = randomUUID().slice(0, 8);
  const text = `Summer sale ${id}`;
  const sourcePath = `images/${id}/banner.png`;
  const { secret } = workspace;
  const file = await uploadSourceFile(
    secret,
    projectId,
    sourcePath,
    pngWithText(text),
    "banner.png",
  );
  const image: SourceImage = {
    ...workspace,
    project,
    organizationId,
    projectId,
    fileId: file.id,
    fileFormat: "png",
    sourceLocale: SOURCE_LOCALE,
    targetLocales,
    text,
  };
  const jobId = await startFileJob(image);
  expect((await waitForFileJob(jobId)).status).toBe("failed");
  return { image, jobId };
}

/** The file saved for each language of an image, or null for one without a translation. */
async function readImageFiles(projectId: string): Promise<Record<string, string | null>> {
  const { projectImageVariants: variants } = schema;
  const rows = await db
    .select({ locale: variants.targetLocale, fileId: variants.storedFileId })
    .from(variants)
    .where(eq(variants.projectId, projectId))
    .orderBy(asc(variants.targetLocale));
  return Object.fromEntries(rows.map(({ locale, fileId }) => [locale, fileId]));
}

/** Checks that these languages have a file, and that it downloads with the translated text. */
async function expectImagesDownload(image: SourceImage, locales: readonly string[]) {
  const files = await readImageFiles(image.projectId);
  for (const locale of locales) {
    const response = await publicApiRequest(image.secret, `/v1/files/${files[locale]}/download`);
    expect(response.status, locale).toBe(200);
    expect(textInPng(Buffer.from(await response.arrayBuffer()))).toBe(`[${locale}] ${image.text}`);
  }
}

/** How the AI mock answered each request to translate the image, by language. */
async function readImageRequests(image: SourceImage) {
  const answers: Record<string, (number | null)[]> = {};
  for (const locale of image.targetLocales) {
    const requests = await aiRequestsWithText(image.text, `Target locale: ${locale}`);
    answers[locale] = requests.map(({ status }) => status);
  }
  return answers;
}

/** Only these languages of a record. */
function pick<Value>(record: Record<string, Value>, locales: readonly string[]) {
  return Object.fromEntries(locales.map((locale) => [locale, record[locale]]));
}

const languageList = (locales: readonly string[]) =>
  new Intl.ListFormat(E2E_DEFAULT_LOCALE).format(locales.map(languageName));

const retryLanguagesLabel = (count: number) => uiText(panelsMessages.retryLanguages, { count });

/**
 * Opens the failed job from the project's overview, where it is the only one. A translator gets the
 * same list with other labels.
 */
async function openFailedJob(page: Page, project: NativeProjectFixture, viewOnly = false) {
  const heading = viewOnly ? focusMessages.projectStatus : focusMessages.needsAttention;
  const button = viewOnly ? focusMessages.viewJob : focusMessages.inspectJob;
  await openOverview(page, project);
  await page
    .getByRole("region", { name: uiText(heading), exact: true })
    .getByRole("listitem")
    .getByRole("button", { name: uiText(button), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  const panel = page.getByRole("dialog");
  await panel.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return panel;
}

/** Waits until the open panel names these languages as the ones left. */
async function expectLanguagesLeft(panel: Locator, locales: readonly string[]) {
  const label = uiText(panelsMessages.fieldLanguagesLeft);
  const value = panel.locator("dl > div").filter({ hasText: label }).locator("dd");
  await value.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect((await value.innerText()).trim()).toBe(languageList(locales));
}

/** The labels of the panel's buttons that retry something. */
async function readRetryButtons(panel: Locator, image: SourceImage) {
  const labels = [
    uiText(panelsMessages.retryJob),
    ...image.targetLocales.map((_, index) => retryLanguagesLabel(index + 1)),
  ];
  const shown: string[] = [];
  for (const name of labels) {
    if ((await panel.getByRole("button", { name, exact: true }).count()) > 0) {
      shown.push(name);
    }
  }
  return shown;
}

/** Clicks one of the panel's retry buttons, and waits for the job to end again. */
async function retryFromPanel(page: Page, panel: Locator, name: string, jobId: string) {
  await panel.getByRole("button", { name, exact: true }).click({ timeout: UI_TIMEOUT_MS });
  // The job is queued by the time the page says so.
  await waitForDone(page, panelsMessages.retryQueued);
  await panel.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  return waitForFileJob(jobId);
}

function retryRequest(
  authorization: string,
  project: NativeProjectFixture,
  jobId: string,
  query = "",
) {
  return orgRequest(
    authorization,
    project.organizationSlug,
    "POST",
    `/jobs/${jobId}/retry${query}`,
  );
}

describe("retrying the languages of a job that did not finish", () => {
  useE2eBrowser();

  describe("on an image", () => {
    // @journey ai.failed.languages
    it.each([
      {
        name: "the one of three languages that failed",
        finished: [FRENCH, SPANISH],
        left: [GERMAN],
        locales: [FRENCH, SPANISH, GERMAN],
      },
      {
        name: "two of five languages, one that failed and one the job never came to",
        finished: [FRENCH, SPANISH, ITALIAN],
        left: [GERMAN, JAPANESE],
        locales: [FRENCH, SPANISH, ITALIAN, GERMAN, JAPANESE],
      },
    ])(
      "retries $name, and asks AI for nothing twice",
      async ({ finished, left, locales }) => {
        const page = getE2ePage();
        const workspace = await signInToNewWorkspace();
        const { image, jobId } = await runFailingImageJob(workspace, locales, GERMAN);
        const { project, projectId } = image;
        const filesBefore = await readImageFiles(projectId);
        const requestsBefore = await readImageRequests(image);
        await expectImagesDownload(image, finished);
        expect(pick(requestsBefore, finished)).toEqual(
          Object.fromEntries(finished.map((locale) => [locale, [200]])),
        );
        for (const locale of left) {
          expect(filesBefore[locale] ?? null, locale).toBeNull();
          expect(requestsBefore[locale], locale).not.toContain(200);
        }

        await refuseImages(projectId, null);
        const panel = await openFailedJob(page, project);
        await expectLanguagesLeft(panel, left);
        const retryLeft = retryLanguagesLabel(left.length);
        expect(await readRetryButtons(panel, image)).toEqual([
          uiText(panelsMessages.retryJob),
          retryLeft,
        ]);
        const job = await retryFromPanel(page, panel, retryLeft, jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });

        // The finished languages have the files they had, and all of them are the job's output.
        const files = await readImageFiles(projectId);
        expect(pick(files, finished)).toEqual(pick(filesBefore, finished));
        await expectImagesDownload(image, locales);
        const outputs = job.outcome.outputFiles ?? [];
        expect(outputs).toHaveLength(locales.length);
        expect(Object.fromEntries(outputs.map(({ locale, fileId }) => [locale, fileId]))).toEqual(
          files,
        );

        // AI heard nothing about the finished languages, and was asked once for each one left.
        const requests = await readImageRequests(image);
        expect(requests).toEqual({
          ...pick(requestsBefore, finished),
          ...Object.fromEntries(left.map((locale) => [locale, [...requestsBefore[locale]!, 200]])),
        });

        expect(await readActionEvents(jobId)).toEqual([
          { type: "job_retried", actorUserId: project.userId, payload: { targetLocales: left } },
        ]);
        await openJobPage(page, project, jobId);
        await expectActivity(
          page,
          uiText(jobActivityViewMessages.jobRetriedLanguages, {
            name: await displayNameOf(project.userId),
            languages: languageList(left),
          }),
        );
      },
      TEST_TIMEOUT_MS,
    );

    // @journey ai.failed.languages
    it(
      "keeps the finished languages when the retry fails too, and offers the same retry again",
      async () => {
        const page = getE2ePage();
        const workspace = await signInToNewWorkspace();
        const { image, jobId } = await runFailingImageJob(workspace, [FRENCH, GERMAN], GERMAN);
        const filesBefore = await readImageFiles(image.projectId);
        const requestsBefore = await readImageRequests(image);

        const panel = await openFailedJob(page, image.project);
        await expectLanguagesLeft(panel, [GERMAN]);
        const job = await retryFromPanel(page, panel, retryLanguagesLabel(1), jobId);
        expect(job.status).toBe("failed");
        expect(job.outcome.code).toBe("image_translation_failed");

        expect(await readImageFiles(image.projectId)).toEqual(filesBefore);
        await expectImagesDownload(image, [FRENCH]);
        const requests = await readImageRequests(image);
        expect(requests[FRENCH]).toEqual(requestsBefore[FRENCH]);
        // The retry did ask for German, and was refused again.
        expect(requests[GERMAN]!.length).toBeGreaterThan(requestsBefore[GERMAN]!.length);
        expect(requests[GERMAN]).not.toContain(200);

        const again = await openFailedJob(page, image.project);
        await expectLanguagesLeft(again, [GERMAN]);
        expect(await readRetryButtons(again, image)).toEqual([
          uiText(panelsMessages.retryJob),
          retryLanguagesLabel(1),
        ]);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey ai.failed.retry
    it(
      "offers only Retry job when no language finished",
      async () => {
        const page = getE2ePage();
        const workspace = await signInToNewWorkspace();
        const locales = [FRENCH, GERMAN];
        const { image, jobId } = await runFailingImageJob(workspace, locales, "all");
        const requestsBefore = await readImageRequests(image);
        expect(Object.values(requestsBefore).flat()).not.toContain(200);

        await refuseImages(image.projectId, null);
        const panel = await openFailedJob(page, image.project);
        const retryJob = uiText(panelsMessages.retryJob);
        // The button is off until the panel knows which languages finished.
        await panel
          .getByRole("button", { name: retryJob, exact: true })
          .click({ trial: true, timeout: UI_TIMEOUT_MS });
        expect(await readRetryButtons(panel, image)).toEqual([retryJob]);
        expect(await panel.getByText(uiText(panelsMessages.fieldLanguagesLeft)).count()).toBe(0);

        const job = await retryFromPanel(page, panel, retryJob, jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        await expectImagesDownload(image, locales);
        expect(job.outcome.outputFiles?.map(({ locale }) => locale)).toEqual(locales);
        expect(await readImageRequests(image)).toEqual(
          Object.fromEntries(locales.map((locale) => [locale, [...requestsBefore[locale]!, 200]])),
        );
        expect(await readActionEvents(jobId)).toEqual([
          { type: "job_retried", actorUserId: image.project.userId, payload: {} },
        ]);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey manage.refused
    it(
      "refuses an unknown scope, and any retry by a translator, who is offered none",
      async () => {
        const page = getE2ePage();
        const workspace = await signInToNewWorkspace();
        const { image, jobId } = await runFailingImageJob(workspace, [FRENCH, GERMAN], GERMAN);
        const { project } = image;
        const jobBefore = await readFileJob(jobId);
        const filesBefore = await readImageFiles(image.projectId);
        const requestsBefore = await readImageRequests(image);
        // Any retry that slips through would now succeed, and so would show.
        await refuseImages(image.projectId, null);

        const manager = await openJobPageWithAuthorization(page, project, jobId);
        for (const scope of ["finished", "Remaining"]) {
          const refused = await retryRequest(manager, project, jobId, `?scope=${scope}`);
          expect([refused.status, refused.body.error], scope).toEqual([400, "invalid_retry_scope"]);
        }

        const translator = await addTeammate(
          workspace.identity,
          project.organizationId,
          "translator",
          { firstName: "Team", lastName: "Translator" },
        );
        await switchTo(page, translator);
        const authorization = await openJobPageWithAuthorization(page, project, jobId);
        for (const query of ["?scope=remaining", ""]) {
          const refused = await retryRequest(authorization, project, jobId, query);
          expect([refused.status, refused.body.error], query).toEqual([403, "forbidden"]);
        }
        const panel = await openFailedJob(page, project, true);
        // The panel tells them what is left, so it has loaded and knows what could be retried.
        await expectLanguagesLeft(panel, [GERMAN]);
        expect(await readRetryButtons(panel, image)).toEqual([]);

        expect(await readFileJob(jobId)).toEqual(jobBefore);
        expect(await readActionEvents(jobId)).toEqual([]);
        expect(await readImageFiles(image.projectId)).toEqual(filesBefore);
        expect(await readImageRequests(image)).toEqual(requestsBefore);
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe.each([
    { engine: "the workflow", pipeline: false },
    { engine: "the queued pipeline", pipeline: true },
  ])("on a text file, on $engine", ({ pipeline }) => {
    let workspace: JobWorkspace;

    beforeAll(async () => {
      workspace = await signInToNewWorkspace();
      if (pipeline) {
        await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
      }
    }, 180_000);

    // @journey ai.failed.languages
    it(
      "keeps a person's edit in a finished language, and counts each string once",
      async () => {
        const page = getE2ePage();
        const id = randomUUID().slice(0, 8);
        const welcome = `Welcome back, guest ${id}`;
        const refused = `Pay MOCK_AI_FAIL_${GERMAN} ${id}`;
        const corrected = `Pay now, guest ${id}`;
        const finished = [FRENCH, SPANISH];
        const file = await addSourceFile(workspace, {
          strings: { welcome, pay: refused },
          targetLocales: [FRENCH, SPANISH, GERMAN],
        });
        const jobId = await startFileJob(file);
        const first = await waitForFileJob(jobId);
        expect(PIPELINE_RUN.test(first.runId ?? "")).toBe(pipeline);
        expect(first.outcome.failedLocales).toEqual([GERMAN]);
        // The workflow's automatic follow-up fails as well. After that, nothing else runs on the file.
        const followUpId = first.outcome.followUpJobId;
        expect(Boolean(followUpId)).toBe(!pipeline);
        if (followUpId) {
          expect((await waitForFileJob(followUpId)).status).toBe("failed");
        }
        // The job had saved two languages, and so succeeded. It fails with languages saved only when
        // its run breaks off at the end, which a test cannot time.
        await updateJobs(db, {
          set: { status: "failed", lastError: "The run broke off", outcomePayload: null },
          where: eq(schema.jobs.id, jobId),
        });

        await translateByHand(file, "welcome", "Ravi de vous revoir");
        // Someone corrects the string in the project. It keeps the text the file had, which is how
        // a run tells an edit from the file's own text.
        await db
          .update(schema.projects)
          .set({ sourceTextEditable: true })
          .where(eq(schema.projects.id, file.projectId));
        const { projectTranslationKeys: keys } = schema;
        await db
          .update(keys)
          .set({
            sourceText: corrected,
            normalizedSourceText: corrected.toLowerCase(),
            importedSourceText: refused,
          })
          .where(and(eq(keys.projectId, file.projectId), eq(keys.key, "pay")));
        const savedBefore = await readFinished();
        const answersBefore = await readAnswers();
        expect(savedBefore[FRENCH]!.welcome!.text).toBe("Ravi de vous revoir");
        expect(answersBefore).toEqual([200, 200, 200, 200, 200]);

        const authorization = await openJobPageWithAuthorization(page, file.project, jobId);
        const answer = await retryRequest(authorization, file.project, jobId, "?scope=remaining");
        expect(answer.status, JSON.stringify(answer.body)).toBe(200);
        expect(answer.body.retriedLocales).toEqual([GERMAN]);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(PIPELINE_RUN.test(job.runId ?? "")).toBe(pipeline);
        expect(job.runId).not.toBe(first.runId);

        // The finished languages are as people left them, and German is complete.
        expect(await readFinished()).toEqual(savedBefore);
        const german = await readTranslations(file.projectId, GERMAN);
        expect(german.welcome?.text).toBe(`[${GERMAN}] ${welcome}`);
        expect(german.pay?.text).toBe(`[${GERMAN}] ${corrected}`);

        // The job has a file for every language: the same ones as before, and one for German.
        expect(job.outcome.failedLocales ?? []).toEqual([]);
        const outputs = job.outcome.outputFiles ?? [];
        expect(outputs.map(({ locale }) => locale).toSorted()).toEqual(
          file.targetLocales.toSorted(),
        );
        for (const locale of finished) {
          const fileId = (candidate: typeof first) =>
            candidate.outcome.outputFiles?.find((output) => output.locale === locale)?.fileId;
          expect(fileId(job), locale).toBe(fileId(first));
        }
        const { text } = await downloadJobOutput(file.secret, job.outcome, GERMAN);
        expect(JSON.parse(text)).toEqual({
          welcome: `[${GERMAN}] ${welcome}`,
          pay: `[${GERMAN}] ${corrected}`,
        });

        // AI was asked for the corrected string once, in German, and for no other string again.
        expect(await readAnswers()).toEqual(answersBefore);
        expect(await readAnswersTo(corrected, GERMAN)).toEqual([200]);
        for (const locale of finished) {
          expect(await readAnswersTo(corrected, locale), locale).toEqual([]);
        }

        expect(await readActionEvents(jobId)).toEqual([
          {
            type: "job_retried",
            actorUserId: file.project.userId,
            payload: { targetLocales: [GERMAN] },
          },
        ]);
        await openJobPage(page, file.project, jobId);
        await expectActivity(
          page,
          uiText(jobActivityViewMessages.jobRetriedLanguages, {
            name: await displayNameOf(file.project.userId),
            languages: languageList([GERMAN]),
          }),
        );
        await expectLanguageCounts(page, GERMAN, { translated: 2, total: 2 });
        if (REPORTS_ENABLED) {
          // Two strings in each of three languages, however many runs it took.
          expect(await readJobWork(jobId)).toEqual({
            [FRENCH]: { welcome: "ai", pay: "ai" },
            [SPANISH]: { welcome: "ai", pay: "ai" },
            [GERMAN]: { welcome: "ai", pay: "ai" },
          });
        }

        async function readFinished() {
          return {
            [FRENCH]: await readTranslations(file.projectId, FRENCH),
            [SPANISH]: await readTranslations(file.projectId, SPANISH),
          };
        }

        /** How the AI mock answered each request to translate a string into a language. */
        async function readAnswersTo(source: string, locale: string) {
          const requests = await aiRequestsWithText(source, `to ${locale}.`);
          return requests.map(({ status }) => status);
        }

        /** The same for what the first run got done, which is all but one string in German. */
        async function readAnswers() {
          const answers = [await readAnswersTo(welcome, GERMAN)];
          for (const locale of finished) {
            answers.push(await readAnswersTo(welcome, locale));
            answers.push(await readAnswersTo(refused, locale));
          }
          return answers.flat();
        }
      },
      TEST_TIMEOUT_MS,
    );
  });
});
