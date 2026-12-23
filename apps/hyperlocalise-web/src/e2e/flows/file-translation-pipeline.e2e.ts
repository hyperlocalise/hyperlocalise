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

import { and, asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { parse as parseYaml } from "yaml";

import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import { readBilledUsage } from "../helpers/billing";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  addProjectMemory,
  downloadJobOutput,
  FILE_JOB_WORK,
  type JobSourceFile,
  PIPELINE_RUN,
  readFileJob,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  uploadSourceFile,
} from "../helpers/public-api";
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

type Workspace = { identity: EmulatorIdentity; secret: string };
type SourceFile = Workspace & JobSourceFile;
type SweepResult = { closed: number; chunksResent: number };

async function signInToNewWorkspace(): Promise<Workspace> {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  return { identity, secret };
}

/** Adds a project that holds one source file, once the file's strings are imported. */
async function addSourceFile(
  workspace: Workspace,
  input: {
    strings: Record<string, string>;
    /** The file as uploaded. The strings as JSON by default. */
    content?: string;
    filename?: string;
    fileFormat?: string;
    sourceLocale?: string;
    targetLocales?: string[];
  },
): Promise<SourceFile> {
  const {
    content = JSON.stringify(input.strings),
    filename = "messages.json",
    fileFormat = "json",
    sourceLocale = "en-US",
    targetLocales = ["fr-FR"],
  } = input;
  const { organizationId, projectId } = await provisionNativeProjectFixture(
    workspace.identity,
    "Pipeline E2E",
    { sourceLocale, targetLocales },
  );
  const sourcePath = `locales/${randomUUID().slice(0, 8)}/${filename}`;
  const file = await uploadSourceFile(workspace.secret, projectId, sourcePath, content, filename);
  // Read from the database, because public-api lists strings a page at a time.
  await vi.waitFor(async () => {
    const keys = await db
      .select({
        key: schema.projectTranslationKeys.key,
        sourceText: schema.projectTranslationKeys.sourceText,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, projectId));
    expect(Object.fromEntries(keys.map(({ key, sourceText }) => [key, sourceText]))).toEqual(
      input.strings,
    );
  }, BACKGROUND_WORK);
  return {
    ...workspace,
    organizationId,
    projectId,
    fileId: file.id,
    fileFormat,
    sourceLocale,
    targetLocales,
  };
}

async function readRun(jobId: string) {
  const [run] = await db
    .select()
    .from(schema.fileTranslationRuns)
    .where(eq(schema.fileTranslationRuns.jobId, jobId));
  return run;
}

async function waitForRun(
  jobId: string,
  status: (typeof schema.fileTranslationRuns.$inferSelect)["status"],
) {
  return vi.waitFor(async () => {
    const run = await readRun(jobId);
    expect(run?.status).toBe(status);
    return run!;
  }, FILE_JOB_WORK);
}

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

async function addGlossaryTerm(file: SourceFile, source: string, target: string) {
  const [glossary] = await db
    .insert(schema.glossaries)
    .values({
      organizationId: file.organizationId,
      name: `Pipeline glossary ${randomUUID().slice(0, 8)}`,
      sourceLocale: file.sourceLocale,
    })
    .returning();
  const [concept] = await db
    .insert(schema.glossaryConcepts)
    .values({ glossaryId: glossary!.id, primaryTerm: source })
    .returning();
  await db.insert(schema.glossaryTerms).values(
    [
      { locale: file.sourceLocale, term: source },
      { locale: file.targetLocales[0]!, term: target },
    ].map((term) => ({
      ...term,
      glossaryId: glossary!.id,
      conceptId: concept!.id,
      sourceTerm: source,
      targetTerm: target,
    })),
  );
  await db.insert(schema.projectGlossaries).values({
    organizationId: file.organizationId,
    projectId: file.projectId,
    glossaryId: glossary!.id,
  });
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
    let workspace: Workspace;

    beforeAll(async () => {
      workspace = await signInToNewWorkspace();
      await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
    }, 180_000);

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

        expect(await readSegments(jobId)).toEqual({
          saved: { status: "prefilled", origin: "project", attempts: 0 },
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

    // The AI mock repeats the source, so it never uses the French term, on the second try either.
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

    it(
      "finishes the other languages when one fails, and tries that one again once",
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

        const followUpId = job.outcome.followUpJobId;
        expect(followUpId).toBeTruthy();
        const followUp = await waitForFileJob(followUpId!);
        expect(followUp.runId).toMatch(PIPELINE_RUN);
        expect(followUp).toMatchObject({
          status: "failed",
          outcome: { failedLocales: ["de-DE"] },
        });
        // It fails the same way, and no third job follows.
        expect(followUp.outcome.followUpJobId).toBeUndefined();
        await waitForIdleWorker(PREPARE);
        expect(await db.$count(schema.jobs, eq(schema.jobs.projectId, file.projectId))).toBe(2);
      },
      TEST_TIMEOUT,
    );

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

    it(
      "translates only what is missing when its message comes back after a busy time",
      async () => {
        // A delivery gives up on a string after 9 requests: 3 tries of the worker, and each is up to
        // 3 requests of its client. The 10th is in the second delivery.
        const strings = busyStrings(10);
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

        expect(await answersFor(strings.busy)).toEqual([...Array<number>(10).fill(429), 200]);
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
        // Its one automatic retry, so it does not run on into the next test.
        expect((await waitForFileJob(job.outcome.followUpJobId!)).status).toBe("failed");
      },
      TEST_TIMEOUT,
    );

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

  describe("in a workspace without the flag", () => {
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
