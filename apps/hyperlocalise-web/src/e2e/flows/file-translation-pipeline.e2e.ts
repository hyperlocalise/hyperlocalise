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
 * File jobs on the queued pipeline: prepare plans the work, chunk translates 40 strings at a time,
 * finish saves the results, and the sweeper picks up what got lost. The real Lambdas run in Floci.
 *
 * A job runs on the pipeline only in a workspace with the rollout flag, and any other job runs in the
 * sandbox and gives the same translations. So each test here checks the job's run ID as well.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { parse as parseYaml } from "yaml";

import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";
import { jobActionsMessages } from "@/packages/jobs/completing-jobs/job-actions.messages";
import { jobFailureNoticeMessages } from "@/packages/jobs/following-jobs/job-failure-notice.messages";

import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText, openAiEngine } from "../helpers/ai-provider-fixture";
import { readBilledUsage } from "../helpers/billing";
import { waitForDone } from "../helpers/done-mark";
import {
  addGlossaryTerm,
  addProjectMemory,
  addSourceFile,
  downloadJobOutput,
  FILE_JOB_WORK,
  type JobWorkspace,
  PIPELINE_RUN,
  readFileJob,
  readRun,
  signInToNewWorkspace,
  startFileJob,
  translateByHand,
  updateSourceFile,
  waitForFileJob,
  waitForRun,
} from "../helpers/file-job-fixture";
import { openJobPage } from "../helpers/job-page-fixture";
import {
  CLAUDE_AT_GATEWAY,
  CLAUDE_MODEL,
  DEFAULT_AT_GATEWAY,
  giveLanguageModel,
  modelsAsked,
  removeLanguageModel,
} from "../helpers/language-model-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import { publicApiJson } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import {
  invokeFunction,
  loseMessages,
  sendToWorker,
  waitForIdleWorker,
  waitForWaitingMessages,
  withWorkerPaused,
} from "../helpers/worker-lambdas";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const PREPARE = "file-translation-prepare";
const CHUNK = "file-translation-chunk";
const FINISH = "file-translation-finish";
const SWEEPER = "file-translation-sweeper";

const TEST_TIMEOUT = 300_000;
/** Longer than the sweeper waits for a chunk that a worker picked up and never settled. */
const CHUNK_LOST_MS = 41 * 60_000;

type SweepResult = { closed: number; chunksResent: number };

function readChunks(jobId: string) {
  return db
    .select()
    .from(schema.fileTranslationChunks)
    .where(eq(schema.fileTranslationChunks.jobId, jobId))
    .orderBy(asc(schema.fileTranslationChunks.ordinal));
}

/** What became of each string of a one-language job, by key. */
async function readSegments(jobId: string) {
  const segments = await db
    .select({
      key: schema.fileTranslationSegments.key,
      status: schema.fileTranslationSegments.status,
      origin: schema.fileTranslationSegments.origin,
      attempts: schema.fileTranslationSegments.attempts,
    })
    .from(schema.fileTranslationSegments)
    .where(eq(schema.fileTranslationSegments.jobId, jobId));
  return Object.fromEntries(segments.map(({ key, ...segment }) => [key, segment]));
}

/** The text saved in the project for one language, by key. */
async function readTranslations(projectId: string, targetLocale: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslations.projectId, projectId),
        eq(schema.projectTranslations.targetLocale, targetLocale),
      ),
    );
  return Object.fromEntries(rows.map(({ key, text }) => [key, text]));
}

/** The saved translations of these strings, with when and by which job they were last saved. */
async function readSaved(projectId: string, keys: string[]) {
  return db
    .select({
      key: schema.projectTranslationKeys.key,
      locale: schema.projectTranslations.targetLocale,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      jobId: schema.projectTranslations.sourceJobId,
      updatedAt: schema.projectTranslations.updatedAt,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslations.projectId, projectId),
        inArray(schema.projectTranslationKeys.key, keys),
      ),
    )
    .orderBy(asc(schema.projectTranslationKeys.key), asc(schema.projectTranslations.targetLocale));
}

/** What a job was billed, one line for each usage event. */
async function readBilling(jobId: string) {
  const events = await db
    .select({ feature: schema.usageEvents.featureId, status: schema.usageEvents.status })
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.jobId, jobId));
  return events.map(({ feature, status }) => `${feature}: ${status}`).sort();
}

const BILLED_ONCE = ["ai_tokens: tracking_succeeded", "translation_jobs: tracking_succeeded"];

async function countEvents(jobId: string, type: "locale_completed" | "locale_failed") {
  return db.$count(
    schema.jobEvents,
    and(eq(schema.jobEvents.jobId, jobId), eq(schema.jobEvents.type, type)),
  );
}

/** `count` different strings, keyed `item000`, `item001` and so on. */
function numberedStrings(count: number, text: (index: number) => string) {
  return Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `item${String(index).padStart(3, "0")}`,
      text(index),
    ]),
  );
}

/** What the AI mock answers for every string. */
function mockTranslations(strings: Record<string, string>, locale: string) {
  return Object.fromEntries(
    Object.entries(strings).map(([key, text]) => [key, `[${locale}] ${text}`]),
  );
}

/**
 * One string whose translation is turned away `times` times because the AI service is busy, and one
 * that is translated at once. The texts are new, because the mock counts by text.
 */
function busyStrings(times: number) {
  const id = randomUUID().slice(0, 8);
  return { busy: `Save MOCK_AI_BUSY_${times} busy-${id}`, fine: `Sign out fine-${id}` };
}

/** How the AI mock answered each request for a string, oldest first. */
async function answersFor(sourceText: string) {
  return (await aiRequestsWithText(sourceText)).map(({ status }) => status);
}

describe("file translation pipeline", () => {
  useE2eBrowser();

  describe("in a workspace with the rollout flag", () => {
    let workspace: JobWorkspace;

    beforeAll(async () => {
      workspace = await signInToNewWorkspace();
      await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
    }, 180_000);

    // @journey translate.file
    it(
      "translates a file into two languages, in chunks of 40 strings",
      async () => {
        const strings = numberedStrings(100, (index) => `Open the file number ${index}, {name}`);
        const targetLocales = ["fr-FR", "de-DE"];
        const file = await addSourceFile(workspace, { strings, targetLocales });
        const billedBefore = await readBilledUsage(file.organizationId, "translation_jobs");

        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);

        expect(await waitForRun(jobId, "done")).toMatchObject({
          workflowRunId: job.runId,
          stringCount: 100,
          localeCount: 2,
          chunksTotal: 6,
          chunksSettled: 6,
          chunksFailed: 0,
        });
        const chunks = await readChunks(jobId);
        for (const locale of targetLocales) {
          const sizes = chunks
            .filter((chunk) => chunk.locale === locale)
            .map((chunk) => chunk.segmentCount);
          expect(sizes).toEqual([40, 40, 20]);
        }

        for (const locale of targetLocales) {
          const translated = mockTranslations(strings, locale);
          expect(await readTranslations(file.projectId, locale)).toEqual(translated);
          const output = await downloadJobOutput(file.secret, job.outcome, locale);
          expect(output.filename).toBe(`messages-${locale}.json`);
          expect(JSON.parse(output.text)).toEqual(translated);
        }

        expect(await readBilling(jobId)).toEqual(BILLED_ONCE);
        expect(await readBilledUsage(file.organizationId, "translation_jobs")).toBe(
          billedBefore + 1,
        );
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file.early
    it(
      "saves finished strings to the project while other strings still wait",
      async () => {
        // The first 40 strings are one chunk. The busy string is in the second, which waits for its
        // next delivery (see the test of a message that comes back).
        const strings = {
          ...numberedStrings(40, (index) => `Early bird ${index}`),
          ...busyStrings(16),
        };
        const file = await addSourceFile(workspace, { strings });
        const jobId = await startFileJob(file);
        const early = await vi.waitFor(
          async () => {
            const translations = await readTranslations(file.projectId, "fr-FR");
            expect(Object.keys(translations).length).toBeGreaterThan(0);
            return translations;
          },
          { timeout: 120_000, interval: 250 },
        );
        const running = await readFileJob(jobId);
        expect(running.status).toBe("running");
        expect(running.runId).toMatch(PIPELINE_RUN);
        expect(early).not.toHaveProperty("busy");

        expect(await waitForFileJob(jobId)).toMatchObject({ status: "succeeded", lastError: null });
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );
        expect(await countEvents(jobId, "locale_completed")).toBe(1);
        expect(await readBilling(jobId)).toEqual(BILLED_ONCE);
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file.structure
    it(
      "keeps the structure of a YAML file",
      async () => {
        const file = await addSourceFile(workspace, {
          filename: "messages.yaml",
          fileFormat: "yaml",
          content: "app:\n  title: Welcome back\n  menu:\n    signOut: Sign out\n",
          strings: { "app.title": "Welcome back", "app.menu.signOut": "Sign out" },
        });
        const job = await waitForFileJob(await startFileJob(file));
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);

        const output = await downloadJobOutput(file.secret, job.outcome, "fr-FR");
        expect(output.filename).toBe("messages-fr-FR.yaml");
        expect(parseYaml(output.text)).toEqual({
          app: { title: "[fr-FR] Welcome back", menu: { signOut: "[fr-FR] Sign out" } },
        });
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file.structure
    it(
      "keeps the comments and quotes of an Apple strings file",
      async () => {
        const file = await addSourceFile(workspace, {
          filename: "Localizable.strings",
          fileFormat: "strings",
          content: '/* Home screen */\n"welcome" = "Welcome, %@";\n"sign_out" = "Sign out";\n',
          strings: { welcome: "Welcome, %@", sign_out: "Sign out" },
        });
        const job = await waitForFileJob(await startFileJob(file));
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);

        const output = await downloadJobOutput(file.secret, job.outcome, "fr-FR");
        expect(output.filename).toBe("Localizable-fr-FR.strings");
        expect(output.text).toBe(
          '/* Home screen */\n"welcome" = "[fr-FR] Welcome, %@";\n"sign_out" = "[fr-FR] Sign out";\n',
        );
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file.memory
    it(
      "reuses saved translations and the memory, and sends the model only the rest",
      async () => {
        const strings = {
          saved: "Keep my saved words",
          remembered: "Found in the memory",
          fresh: "New words for the model",
        };
        const file = await addSourceFile(workspace, { strings });
        await addProjectMemory(file, { [strings.remembered]: "Trouvé dans la mémoire" });
        const [savedKey] = await db
          .select({ id: schema.projectTranslationKeys.id })
          .from(schema.projectTranslationKeys)
          .where(
            and(
              eq(schema.projectTranslationKeys.projectId, file.projectId),
              eq(schema.projectTranslationKeys.key, "saved"),
            ),
          );
        await publicApiJson(
          file.secret,
          `/v1/projects/${file.projectId}/strings/${savedKey!.id}/translations/fr-FR`,
          200,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: "Garder mes mots", status: "needs_review" }),
          },
        );

        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);

        // The job plans nothing for the string that was translated already.
        expect(await readSegments(jobId)).toEqual({
          remembered: { status: "prefilled", origin: "memory", attempts: 0 },
          fresh: { status: "accepted", origin: "model", attempts: 1 },
        });
        const expected = {
          saved: "Garder mes mots",
          remembered: "Trouvé dans la mémoire",
          fresh: "[fr-FR] New words for the model",
        };
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(expected);
        const output = await downloadJobOutput(file.secret, job.outcome, "fr-FR");
        expect(JSON.parse(output.text)).toEqual(expected);
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file.memory
    it(
      "translates only the strings a new version adds, and leaves the others as they were",
      async () => {
        const id = randomUUID().slice(0, 8);
        const targetLocales = ["fr-FR", "de-DE"];
        // More than one chunk, if the job took them on again.
        const plants = numberedStrings(45, (index) => `Water plant number ${index} ${id}`);
        const before = {
          ...plants,
          term: `Open the workspace ${id}`,
          turnedDown: `Close the greenhouse ${id}`,
        };
        const added = { addedOne: `Pick the beans ${id}`, addedTwo: `Plant the roses ${id}` };
        const first = await addSourceFile(workspace, { strings: before, targetLocales });
        const firstJobId = await startFileJob(first);
        expect(await waitForFileJob(firstJobId)).toMatchObject({ status: "succeeded" });

        // The saved French translation misses this term, which is no reason to translate it again.
        await addGlossaryTerm(first, "workspace", "espace de travail");
        await translateByHand(first, "item000", "Arroser la plante", { status: "approved" });
        await translateByHand(first, "turnedDown", "Fermer la serre", { status: "rejected" });
        const strings = { ...before, ...added };
        const file = await updateSourceFile(first, strings);
        const { turnedDown: _, ...left } = before;
        const savedBefore = await readSaved(file.projectId, Object.keys(left));
        expect(savedBefore).toHaveLength(2 * Object.keys(left).length);

        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);
        expect(await waitForRun(jobId, "done")).toMatchObject({
          stringCount: Object.keys(strings).length,
          chunksTotal: 2,
          chunksFailed: 0,
        });

        // Each language has only what it needs: the German translation was not turned down.
        const planned = await db
          .select({
            locale: schema.fileTranslationSegments.locale,
            key: schema.fileTranslationSegments.key,
          })
          .from(schema.fileTranslationSegments)
          .where(eq(schema.fileTranslationSegments.jobId, jobId));
        expect(planned.map(({ locale, key }) => `${locale} ${key}`).toSorted()).toEqual([
          "de-DE addedOne",
          "de-DE addedTwo",
          "fr-FR addedOne",
          "fr-FR addedTwo",
          "fr-FR turnedDown",
        ]);

        // One answer for each language from the first job, and none since.
        for (const text of [plants.item001!, plants.item044!, before.term]) {
          expect(await answersFor(text), text).toEqual([200, 200]);
        }
        expect(await answersFor(before.turnedDown)).toEqual([200, 200, 200]);
        for (const text of Object.values(added)) {
          expect(await answersFor(text), text).toEqual([200, 200]);
        }

        // Nothing was saved again, and the files are complete.
        expect(await readSaved(file.projectId, Object.keys(left))).toEqual(savedBefore);
        const expected = {
          "fr-FR": { ...mockTranslations(strings, "fr-FR"), item000: "Arroser la plante" },
          "de-DE": mockTranslations(strings, "de-DE"),
        };
        for (const [locale, translations] of Object.entries(expected)) {
          expect(await readTranslations(file.projectId, locale)).toEqual(translations);
          const output = await downloadJobOutput(file.secret, job.outcome, locale);
          expect(JSON.parse(output.text)).toEqual(translations);
        }
      },
      TEST_TIMEOUT,
    );

    // @journey translate.people
    it(
      "puts what people do to finished translations while the job runs in its file",
      async () => {
        const strings = {
          edited: "Save your changes",
          turnedDown: "Print the invoice",
          fresh: "Sign out",
        };
        const file = await addSourceFile(workspace, { strings });
        await translateByHand(file, "edited", "Enregistrer");
        await translateByHand(file, "turnedDown", "Imprimer");

        const jobId = await withWorkerPaused(CHUNK, async () => {
          const id = await startFileJob(file);
          await waitForRun(id, "translating");
          await waitForWaitingMessages(CHUNK, 1);
          await translateByHand(file, "edited", "Enregistrez vos modifications");
          await translateByHand(file, "turnedDown", "Imprimer", { status: "rejected" });
          return id;
        });
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);

        expect(Object.keys(await readSegments(jobId))).toEqual(["fresh"]);
        const output = await downloadJobOutput(file.secret, job.outcome, "fr-FR");
        expect(JSON.parse(output.text)).toEqual({
          edited: "Enregistrez vos modifications",
          // Nobody has translated it now, so the file has its source text.
          turnedDown: "Print the invoice",
          fresh: "[fr-FR] Sign out",
        });
        // The job says that it leaves the string to people.
        const [completed] = await db
          .select({ payload: schema.jobEvents.payload })
          .from(schema.jobEvents)
          .where(
            and(eq(schema.jobEvents.jobId, jobId), eq(schema.jobEvents.type, "locale_completed")),
          );
        expect(completed!.payload).toMatchObject({ heldCount: 1 });
      },
      TEST_TIMEOUT,
    );

    // The AI mock repeats the source, so it never uses the French term, on the second try either.
    // @journey translate.file.rules
    it.each([
      {
        rule: "saves a translation that misses a glossary term for review",
        strictTerminology: false,
        status: "review",
        output: "[fr-FR] Open the workspace",
        saved: { term: "[fr-FR] Open the workspace", other: "[fr-FR] Sign out" },
      },
      {
        rule: "leaves it for people when the project's terminology is strict",
        strictTerminology: true,
        status: "held",
        output: "Open the workspace",
        saved: { other: "[fr-FR] Sign out" },
      },
    ])(
      "$rule, after one more try",
      async ({ strictTerminology, status, output: outputText, saved }) => {
        const file = await addSourceFile(workspace, {
          strings: { term: "Open the workspace", other: "Sign out" },
        });
        await addGlossaryTerm(file, "workspace", "espace de travail");
        await db
          .update(schema.projects)
          .set({ pretranslationStrictTerminology: strictTerminology })
          .where(eq(schema.projects.id, file.projectId));

        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);

        const segments = await readSegments(jobId);
        expect(segments.term).toMatchObject({ status, attempts: 2 });
        expect(segments.other).toMatchObject({ status: "accepted", attempts: 1 });
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(saved);
        const output = await downloadJobOutput(file.secret, job.outcome, "fr-FR");
        expect(JSON.parse(output.text)).toEqual({ term: outputText, other: "[fr-FR] Sign out" });
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file.answer
    it(
      "asks again for an answer in the wrong writing system, and never saves one",
      async () => {
        const id = randomUUID().slice(0, 8);
        const once = `Good evening MOCK_AI_STRAY_ONCE once-${id}`;
        const always = `Good morning MOCK_AI_STRAY always-${id}`;
        // The other strings keep the failed one a small part of the file, so the job makes a file.
        const others = numberedStrings(23, (index) => `Close the window number ${index}`);
        const file = await addSourceFile(workspace, { strings: { ...others, once, always } });

        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job.runId).toMatch(PIPELINE_RUN);

        // Both came back with Chinese letters. The model was told, and one answer was then right.
        expect(await answersFor(once)).toEqual([200, 200]);
        expect(await answersFor(always)).toEqual([200, 200, 200]);
        const settled = await db
          .select({
            key: schema.fileTranslationSegments.key,
            status: schema.fileTranslationSegments.status,
            failureCode: schema.fileTranslationSegments.failureCode,
          })
          .from(schema.fileTranslationSegments)
          .where(
            and(
              eq(schema.fileTranslationSegments.jobId, jobId),
              inArray(schema.fileTranslationSegments.key, ["once", "always"]),
            ),
          )
          .orderBy(asc(schema.fileTranslationSegments.key));
        expect(settled).toEqual([
          { key: "always", status: "failed", failureCode: "validation_failed" },
          { key: "once", status: "accepted", failureCode: null },
        ]);
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations({ ...others, once }, "fr-FR"),
        );
      },
      TEST_TIMEOUT,
    );

    // @journey translate.incomplete
    it(
      "makes a file when a few strings fail, and tries only those again",
      async () => {
        const id = randomUUID().slice(0, 8);
        const others = numberedStrings(24, (index) => `Lock the door number ${index} ${id}`);
        const broken = `MOCK_AI_FAIL ${id}`;
        const strings = { ...others, broken };
        const file = await addSourceFile(workspace, { strings });

        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job.status).toBe("succeeded");
        expect(job.runId).toMatch(PIPELINE_RUN);
        // The language is not done, so nothing delivers its file by itself.
        expect(job.outcome.failedLocales).toEqual(["fr-FR"]);
        expect(job.outcome.outputFiles ?? []).toEqual([]);
        const filename = "messages-fr-FR.json";
        expect(job.outcome.incompleteFiles).toEqual([
          { fileId: expect.any(String), locale: "fr-FR", filename, failedCount: 1, totalCount: 25 },
        ]);

        // The job's page gives the file, with the source text where the translation is missing.
        const page = getE2ePage();
        await openJobPage(page, file.project, jobId);
        await page
          .getByText(uiText(jobFailureNoticeMessages.incompleteFilesHint))
          .waitFor({ state: "visible", timeout: 30_000 });
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page
            .getByRole("button", {
              name: uiText(jobFailureNoticeMessages.downloadIncomplete, { name: filename }),
            })
            .click(),
        ]);
        expect(download.suggestedFilename()).toBe(filename);
        const translated = mockTranslations(others, "fr-FR");
        expect(JSON.parse((await readPlaywrightDownload(download)).toString("utf8"))).toEqual({
          ...translated,
          broken,
        });

        // Someone corrects the string in the project, which the next run reads.
        await db
          .update(schema.projects)
          .set({ sourceTextEditable: true })
          .where(eq(schema.projects.id, file.projectId));
        const corrected = `Welcome home ${id}`;
        await db
          .update(schema.projectTranslationKeys)
          .set({
            sourceText: corrected,
            normalizedSourceText: corrected.toLowerCase(),
            importedSourceText: broken,
          })
          .where(
            and(
              eq(schema.projectTranslationKeys.projectId, file.projectId),
              eq(schema.projectTranslationKeys.key, "broken"),
            ),
          );
        await page
          .getByRole("button", { name: uiText(jobActionsMessages.retryLanguages, { count: 1 }) })
          .first()
          .click();
        await waitForDone(page, nativeJobDetailContentMessages.jobQueuedForRetry);

        // The same job now has a complete file.
        const retried = await vi.waitFor(async () => {
          const again = await readFileJob(jobId);
          expect(again.status).toBe("succeeded");
          expect(again.outcome.outputFiles?.map(({ locale }) => locale)).toEqual(["fr-FR"]);
          return again;
        }, FILE_JOB_WORK);
        expect(retried.outcome.failedLocales ?? []).toEqual([]);
        expect(retried.outcome.incompleteFiles ?? []).toEqual([]);
        const output = await downloadJobOutput(file.secret, retried.outcome, "fr-FR");
        expect(JSON.parse(output.text)).toEqual({ ...translated, broken: `[fr-FR] ${corrected}` });

        // The model was asked once for each text: the strings that were done stayed as they were.
        expect(await answersFor(corrected)).toEqual([200]);
        for (const text of [others.item000!, others.item012!, others.item023!]) {
          expect(await answersFor(text)).toEqual([200]);
        }
      },
      TEST_TIMEOUT,
    );

    // @journey translate.language
    it(
      "finishes the other languages when one fails, and starts no other job",
      async () => {
        const strings = { broken: "MOCK_AI_FAIL_de-DE", fine: "Sign out" };
        const file = await addSourceFile(workspace, {
          strings,
          targetLocales: ["fr-FR", "de-DE"],
        });
        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job.status).toBe("succeeded");
        expect(job.runId).toMatch(PIPELINE_RUN);
        expect(job.outcome.failedLocales).toEqual(["de-DE"]);
        expect(job.outcome.outputFiles?.map((output) => output.locale)).toEqual(["fr-FR"]);
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );

        // The job tried the language again itself.
        expect(job.outcome.followUpJobId).toBeUndefined();
        await waitForIdleWorker(PREPARE);
        expect(await db.$count(schema.jobs, eq(schema.jobs.projectId, file.projectId))).toBe(1);
      },
      TEST_TIMEOUT,
    );

    // @journey translate.busy
    it(
      "waits for a busy AI service and finishes on the first delivery",
      async () => {
        const strings = busyStrings(2);
        const file = await addSourceFile(workspace, { strings });
        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);
        expect(job.outcome.followUpJobId).toBeUndefined();

        expect(await answersFor(strings.busy)).toEqual([429, 429, 200]);
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );
      },
      TEST_TIMEOUT,
    );

    // @journey translate.busy
    it(
      "translates only what is missing when its message comes back after a busy time",
      async () => {
        // A delivery gives up on a string after 15 requests: 5 tries of the worker, and each is up to
        // 3 requests of its client. The 16th is in the second delivery.
        const strings = busyStrings(16);
        const file = await addSourceFile(workspace, { strings });
        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);
        expect(job.outcome.followUpJobId).toBeUndefined();
        expect(await waitForRun(jobId, "done")).toMatchObject({
          chunksTotal: 1,
          chunksSettled: 1,
          chunksFailed: 0,
        });

        expect(await answersFor(strings.busy)).toEqual([...Array<number>(16).fill(429), 200]);
        // The job page says what the job waited for.
        const retries = await db
          .select({ locale: schema.jobEvents.locale, payload: schema.jobEvents.payload })
          .from(schema.jobEvents)
          .where(
            and(eq(schema.jobEvents.jobId, jobId), eq(schema.jobEvents.type, "locale_retrying")),
          );
        expect(retries).toEqual([
          {
            locale: "fr-FR",
            payload: {
              cause: "model_rate_limited",
              attempt: 2,
              maxAttempts: 3,
              nextAttemptAt: expect.any(String),
            },
          },
        ]);
        // Answered in the first delivery, so it is not paid for twice.
        expect(await answersFor(strings.fine)).toEqual([200]);
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );
        expect(await readBilling(jobId)).toEqual(BILLED_ONCE);
      },
      TEST_TIMEOUT,
    );

    // @journey translate.failed
    it(
      "fails with a reason when every language fails",
      async () => {
        const file = await addSourceFile(workspace, { strings: { broken: "MOCK_AI_FAIL" } });
        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job.status).toBe("failed");
        expect(job.runId).toMatch(PIPELINE_RUN);
        expect(job.lastError).toBeTruthy();
        expect(job.outcome).toMatchObject({
          code: "file_translation_failed",
          // The mock refuses the call with 400.
          cause: "model_request_rejected",
          failureCounts: { model_request_rejected: 1 },
          failedLocales: ["fr-FR"],
        });
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual({});
        await waitForRun(jobId, "failed");
        expect(job.outcome.followUpJobId).toBeUndefined();
      },
      TEST_TIMEOUT,
    );

    // @journey translate.lost
    it(
      "finishes a job that lost its messages, once the sweeper has sent them again",
      async () => {
        const strings = numberedStrings(50, (index) => `Lost and found ${index}`);
        const file = await addSourceFile(workspace, { strings });
        const jobId = await withWorkerPaused(CHUNK, async () => {
          const id = await startFileJob(file);
          await waitForRun(id, "translating");
          await waitForWaitingMessages(CHUNK, 2);
          await loseMessages(CHUNK);
          // As if a worker had picked each chunk up and died.
          await db
            .update(schema.fileTranslationChunks)
            .set({ receivedAt: new Date(Date.now() - CHUNK_LOST_MS) })
            .where(eq(schema.fileTranslationChunks.jobId, id));
          return id;
        });
        expect((await readChunks(jobId)).map((chunk) => chunk.status)).toEqual([
          "queued",
          "queued",
        ]);

        const swept = await invokeFunction<SweepResult>(SWEEPER);
        expect(swept.chunksResent).toBe(2);

        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );
      },
      TEST_TIMEOUT,
    );

    // @journey start.api > ai.cancel
    it(
      "writes nothing for a job that was cancelled while its messages waited",
      async () => {
        const strings = numberedStrings(50, (index) => `Never mind ${index}`);
        const file = await addSourceFile(workspace, { strings });
        const jobId = await withWorkerPaused(CHUNK, async () => {
          const id = await startFileJob(file);
          expect((await waitForRun(id, "translating")).workflowRunId).toMatch(PIPELINE_RUN);
          await waitForWaitingMessages(CHUNK, 2);
          await publicApiJson(file.secret, `/v1/jobs/${id}/cancel`, 200, { method: "POST" });
          return id;
        });
        await waitForIdleWorker(CHUNK);

        expect((await readFileJob(jobId)).status).toBe("cancelled");
        for (const segment of Object.values(await readSegments(jobId))) {
          expect(segment).toMatchObject({ status: "pending", attempts: 0 });
        }
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual({});

        const swept = await invokeFunction<SweepResult>(SWEEPER);
        expect(swept.closed).toBeGreaterThanOrEqual(1);
        expect((await readRun(jobId))?.status).toBe("cancelled");
        expect((await readFileJob(jobId)).status).toBe("cancelled");
      },
      TEST_TIMEOUT,
    );

    // @journey translate.lost
    it(
      "saves and bills a job once when its finish message arrives more than once",
      async () => {
        const strings = { welcome: "Welcome back", signOut: "Sign out" };
        const file = await addSourceFile(workspace, { strings });
        const billedBefore = await readBilledUsage(file.organizationId, "translation_jobs");
        const { jobId, message } = await withWorkerPaused(FINISH, async () => {
          const id = await startFileJob(file);
          const run = await waitForRun(id, "finishing");
          const duplicate = { version: 1, jobId: id, runId: run.workflowRunId };
          await waitForWaitingMessages(FINISH, 1);
          await sendToWorker(FINISH, file.organizationId, duplicate);
          await waitForWaitingMessages(FINISH, 2);
          return { jobId: id, message: duplicate };
        });
        expect(message.runId).toMatch(PIPELINE_RUN);
        expect(await waitForFileJob(jobId)).toMatchObject({ status: "succeeded", lastError: null });
        await waitForRun(jobId, "done");
        // And once more, after the job is done.
        await sendToWorker(FINISH, file.organizationId, message);
        await waitForIdleWorker(FINISH);

        expect(await readBilling(jobId)).toEqual(BILLED_ONCE);
        expect(await readBilledUsage(file.organizationId, "translation_jobs")).toBe(
          billedBefore + 1,
        );
        expect(await countEvents(jobId, "locale_completed")).toBe(1);
        expect((await readFileJob(jobId)).outcome.outputFiles).toHaveLength(1);
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file
    it(
      "translates a Japanese source file on the pipeline",
      async () => {
        const strings = { signOut: "ログアウト" };
        const file = await addSourceFile(workspace, { strings, sourceLocale: "ja-JP" });
        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);
        await waitForRun(jobId, "done");
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );
      },
      TEST_TIMEOUT,
    );
  });

  describe("in a workspace with models by language", () => {
    // @journey translate.models
    // @journey translate.models.base
    // @journey translate.models.keep
    it(
      "mixes models in one job, which keeps them when the setting changes",
      async () => {
        const page = getE2ePage();
        const workspace = await signInToNewWorkspace();
        await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
        const id = randomUUID().slice(0, 8);
        const strings = { title: `Welcome back ${id}`, action: `Sign out ${id}` };
        const targetLocales = ["fr-FR", "fr-CA", "de-DE"];
        const file = await addSourceFile(workspace, { strings, targetLocales });
        await openAiEngine(page, file.project.organizationSlug);
        // French, wherever it is spoken.
        await giveLanguageModel(page, "fr", CLAUDE_MODEL);

        const jobId = await withWorkerPaused(CHUNK, async () => {
          const started = await startFileJob(file);
          await waitForRun(started, "translating");
          await waitForWaitingMessages(CHUNK, targetLocales.length);
          await removeLanguageModel(page, "fr");
          return started;
        });
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).toMatch(PIPELINE_RUN);
        for (const locale of targetLocales) {
          expect(await readTranslations(file.projectId, locale)).toEqual(
            mockTranslations(strings, locale),
          );
        }
        expect(await modelsAsked(id, "fr-FR")).toEqual([CLAUDE_AT_GATEWAY]);
        expect(await modelsAsked(id, "fr-CA")).toEqual([CLAUDE_AT_GATEWAY]);
        expect(await modelsAsked(id, "de-DE")).toEqual([DEFAULT_AT_GATEWAY]);

        // One job, and the tokens of each model apart.
        await waitForRun(jobId, "done");
        expect(await readBilling(jobId)).toEqual([
          "ai_tokens: tracking_succeeded",
          "ai_tokens: tracking_succeeded",
          "translation_jobs: tracking_succeeded",
        ]);
      },
      TEST_TIMEOUT,
    );
  });

  describe("in a workspace without the flag", () => {
    // @journey translate.busy
    it(
      "waits for a busy AI service in the sandbox too",
      async () => {
        const strings = busyStrings(2);
        const file = await addSourceFile(await signInToNewWorkspace(), { strings });
        const job = await waitForFileJob(await startFileJob(file));
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).not.toMatch(PIPELINE_RUN);
        expect(job.outcome.followUpJobId).toBeUndefined();

        expect(await answersFor(strings.busy)).toEqual([429, 429, 200]);
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );
      },
      TEST_TIMEOUT,
    );

    // @journey translate.file.memory
    it(
      "uses the sandbox, and compares a large file with the memory in the memory-match Lambda",
      async () => {
        const workspace = await signInToNewWorkspace();
        // The web app compares up to 100 texts itself when the function does not answer. With more,
        // only the function can have given the scores.
        const strings = numberedStrings(
          120,
          (index) => `Open the monthly report number ${index} for review`,
        );
        const file = await addSourceFile(workspace, { strings });
        await addProjectMemory(
          file,
          Object.fromEntries(
            Object.values(strings).map((text) => [`${text} today`, `Entrée : ${text}`]),
          ),
        );

        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job).toMatchObject({ status: "succeeded", lastError: null });
        expect(job.runId).not.toMatch(PIPELINE_RUN);
        expect(await readRun(jobId)).toBeUndefined();
        // Close is not exact, so the model still translates every string.
        expect(await readTranslations(file.projectId, "fr-FR")).toEqual(
          mockTranslations(strings, "fr-FR"),
        );

        const analyses = await db
          .select({ score: schema.reportingAnalyses.matchScore })
          .from(schema.reportingAnalyses)
          .where(
            and(
              eq(schema.reportingAnalyses.jobId, jobId),
              eq(schema.reportingAnalyses.targetLocale, "fr-FR"),
            ),
          );
        expect(analyses).toHaveLength(120);
        for (const { score } of analyses) {
          expect(score).toBeGreaterThan(50);
          expect(score).toBeLessThan(100);
        }
      },
      TEST_TIMEOUT,
    );
  });
});
