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
 * HL-1605: translating with managed Lara, against docker/lara-mock-e2e. The mock is written from
 * Lara's documentation, so these tests show what the app sends and keeps, not that the real API
 * accepts it.
 *
 * Every text carries a word of its own, so a test finds its requests in both mocks. Work given to
 * Lara must never reach the AI mock: Lara has no model to fall back on.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { formatModelName } from "@/lib/models/format-model-name";
import { AI_CREDIT_TOO_LOW_MESSAGE } from "@/lib/billing/lara-credit-hold";
import {
  WORKSPACE_LARA_THINK_FLAG,
  WORKSPACE_LARA_TRANSLATION_FLAG,
} from "@/lib/flags/workos-flag-entities";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import { MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE } from "@/lib/translation/translation-model-choice";
import { jobFailureCodeMessages } from "@/packages/jobs/following-jobs/job-failure-code.messages";
import { sandboxCliRunsLara } from "@/lib/translation/sandbox-cli-version";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  aiRequestsWithText,
  chooseTranslationModel,
  MANAGED_MODEL,
  openAiEngine,
  providerKeyRequest,
} from "../helpers/ai-provider-fixture";
import { spendAllowanceDownTo } from "../helpers/billing";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  tickRows,
} from "../helpers/content-editor-fixture";
import {
  openAiTranslationDialog,
  submitAiTranslation,
  takeAiSuggestion,
} from "../helpers/editor-actions";
import {
  jsonAttachment,
  sendEmail,
  turnOnEmailAgent,
  waitForEmailJobs,
  waitForReplies,
} from "../helpers/email-agent-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { addProjectMemory, FILE_JOB_WORK, waitForFileJob } from "../helpers/file-job-fixture";
import { readFileStrings, readVisibleSourceTexts } from "../helpers/file-settings";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { expectLanguageFailure, openJobPage } from "../helpers/job-page-fixture";
import {
  characterCount,
  chooseLaraForJob,
  expectEstimatedCharacters,
  jobModelPicker,
  LARA_MODEL,
  LARA_NAME,
  LARA_THINK_NAME,
  laraRequestsWithText,
  laraTranslation,
  readLaraCharacters,
  readRecordedUsage,
  waitForJobs,
  waitForOnlyJob,
} from "../helpers/lara-fixture";
import { localIds } from "../helpers/library-fixture";
import {
  downloadTranslations,
  openFilesPage,
  openTranslateDialog,
  submitTranslateDialog,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK, createApiKey } from "../helpers/public-api";
import { createJob } from "../helpers/public-jobs-fixture";
import {
  readWebhookUrl,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const LANGUAGES = [FRENCH, GERMAN];
/** Not in the list of docker/lara-mock-e2e. */
const UNKNOWN_TO_LARA = "xh-ZA";

/** A word that no other test's texts hold. */
const uniqueWord = () => `tent${randomUUID().slice(0, 8)}`;

/** Texts that Lara must get as they are: with a placeholder, plural forms and an emoji. */
const translatedTexts = (word: string) => ({
  title: `Pitch the ${word}`,
  greeting: `Hello {name}, your ${word} is ready \u{1F392}`,
  // French needs the form `many`, and the mock adds no forms.
  bags: `{count, plural, one {# ${word} bag} many {# ${word} bags} other {# ${word} bags}}`,
});

/** Signs in as the admin of a new workspace that may use Lara. */
async function signInWithLara(page: Page): Promise<EmulatorIdentity> {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  await enableWorkspaceFlag(identity, WORKSPACE_LARA_TRANSLATION_FLAG);
  return identity;
}

/** Has an AI job translate these strings from the editor, and returns the open job dialog. */
async function openAiDialogForStrings(
  page: Page,
  { project, file }: Awaited<ReturnType<typeof provisionEditorFixture>>,
  sourceTexts: string[],
  locales: string[],
) {
  await openContentEditor(page, project, file.sourcePath);
  await tickRows(page, sourceTexts);
  return openAiTranslationDialog(page, { all: locales, wanted: locales });
}

/**
 * Checks what our account's terms ask of every request: Lara keeps no text, and uses no memory or
 * glossary of the account. The web app names an empty list of each. Lara's Go SDK leaves an empty
 * list out, so for `hl` this relies on an account without memories and glossaries.
 */
async function expectPrivateRequests(
  word: string,
  sender: "web" | "hl",
  source: string | null = "en-US",
) {
  const requests = await laraRequestsWithText(word);
  expect(requests).not.toEqual([]);
  const unused = sender === "web" ? [] : null;
  for (const request of requests) {
    expect(request).toMatchObject({
      source,
      noTrace: true,
      reasoning: false,
      adaptTo: unused,
      glossaries: unused,
      sdk: sender === "web" ? null : "lara-go",
    });
  }
  return requests;
}

/** Has AI translate a text without a file, and returns how the job ended. */
async function translateString(secret: string, projectId: string, sourceText: string) {
  const { id } = await createJob(secret, {
    type: "string",
    projectId,
    stringInput: { sourceText, sourceLocale: "en-US", targetLocales: LANGUAGES },
  });
  return { id, ...(await waitForFileJob(id)) };
}

/** Uploads a file in the browser, once its import has left this many strings. */
async function uploadFile(
  page: Page,
  project: NativeProjectFixture,
  file: { name: string; mimeType: string; content: string },
  stringCount: number,
) {
  await uploadFileInBrowser(page, project, file);
  await vi.waitFor(async () => {
    expect(await readVisibleSourceTexts(project.projectId, file.name)).toHaveLength(stringCount);
  }, BACKGROUND_WORK);
}

/** Has Lara translate a file from the Files page. Returns before the job, which runs in the background. */
async function translateFileWithLara(page: Page, project: NativeProjectFixture, path: string) {
  const dialog = await openTranslateDialog(page, project, path);
  await chooseLaraForJob(page, dialog);
  await submitTranslateDialog(dialog);
}

describe("translating with Lara", () => {
  useE2eBrowser();

  // @journey translate.lara
  // @journey translate.cost
  it(
    "translates chosen strings, and records the characters of each language",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const word = uniqueWord();
      const texts = {
        ...translatedTexts(word),
        // Lara turns this one away once in each language.
        busy: `Fold the ${word} MOCK_LARA_BUSY_1`,
      };
      const remembered = `Air the ${word}`;
      const sources = { ...texts, remembered };
      const { project, file } = await provisionEditorFixture(
        identity,
        Object.entries(sources).map(([key, sourceText]) => ({ key, sourceText })),
        { targetLocales: LANGUAGES },
      );
      await addProjectMemory(
        { ...project, sourceLocale: "en-US", targetLocales: [FRENCH] },
        { [remembered]: `Aérer la ${word}` },
      );
      const characters = {
        [FRENCH]: characterCount(...Object.values(texts)),
        [GERMAN]: characterCount(...Object.values(sources)),
      };

      await openContentEditor(page, project, file.sourcePath);
      await tickRows(page, Object.values(sources));
      const dialog = await openAiTranslationDialog(page, { all: LANGUAGES, wanted: LANGUAGES });
      await chooseLaraForJob(page, dialog);
      await expectEstimatedCharacters(dialog, characters[FRENCH]! + characters[GERMAN]!);
      await submitAiTranslation(dialog);
      const job = await waitForOnlyJob(project.projectId, BACKGROUND_WORK);

      for (const locale of LANGUAGES) {
        const saved = await readTranslations(project.projectId, locale);
        expect(
          Object.fromEntries(Object.entries(saved).map(([key, { text }]) => [key, text])),
        ).toEqual({
          ...Object.fromEntries(
            Object.entries(sources).map(([key, text]) => [key, laraTranslation(locale, text)]),
          ),
          ...(locale === FRENCH ? { remembered: `Aérer la ${word}` } : {}),
        });
      }

      const requests = await expectPrivateRequests(word, "web");
      const sent = (locale: string, text: string) =>
        requests
          .filter(({ target, texts }) => target === locale && texts.includes(text))
          .map(({ status }) => status);
      for (const locale of LANGUAGES) {
        expect(sent(locale, texts.title)).toEqual([200]);
        expect(sent(locale, texts.busy)).toEqual([429, 200]);
      }
      expect(sent(FRENCH, remembered)).toEqual([]);

      // Neither the retry nor the memory match is charged, and no model is.
      expect(await readLaraCharacters(project.organizationId, job.id)).toEqual(characters);
      expect(await readRecordedUsage(project.organizationId, job.id)).toHaveLength(2);
      expect(await aiRequestsWithText(word)).toEqual([]);

      await openJobPage(page, project, job.id);
      await page
        .getByText(LARA_NAME, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.default
  // @journey translate.lara.failed
  it(
    "translates new jobs as the workspace's default, and charges nothing for what it gets wrong",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const project = await provisionNativeProjectFixture(identity, "Lara default E2E", {
        targetLocales: LANGUAGES,
      });
      const { organizationId, projectId } = project;
      const { secret } = await createApiKey(page, identity);
      await openAiEngine(page, project.organizationSlug);
      await chooseTranslationModel(page, LARA_MODEL);

      const word = uniqueWord();
      const refused = `Dry the ${word} MOCK_LARA_FAIL_${GERMAN}`;
      const partial = await translateString(secret, projectId, refused);
      expect(partial).toMatchObject({
        status: "succeeded",
        outcome: { translations: [{ locale: FRENCH, text: laraTranslation(FRENCH, refused) }] },
      });
      expect(await readLaraCharacters(organizationId, partial.id)).toEqual({
        [FRENCH]: characterCount(refused),
      });

      // Lara takes no feedback, so an answer that lost its placeholder is not asked for again.
      const broken = `Hello {name}, pack the ${word} MOCK_LARA_DROP_PLACEHOLDERS`;
      const failed = await translateString(secret, projectId, broken);
      expect(failed.status).toBe("failed");
      expect(await readRecordedUsage(organizationId, failed.id)).toEqual([]);
      expect((await laraRequestsWithText(broken)).map(({ target }) => target).sort()).toEqual([
        GERMAN,
        FRENCH,
      ]);

      await expectPrivateRequests(word, "web");
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.language
  it(
    "leaves a language Lara does not have alone, and says why",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const word = uniqueWord();
      const sourceText = `Pitch the ${word}`;
      const fixture = await provisionEditorFixture(identity, [{ key: "title", sourceText }], {
        targetLocales: [FRENCH, UNKNOWN_TO_LARA],
      });
      const { project } = fixture;

      const dialog = await openAiDialogForStrings(
        page,
        fixture,
        [sourceText],
        [FRENCH, UNKNOWN_TO_LARA],
      );
      await chooseLaraForJob(page, dialog);
      await submitAiTranslation(dialog);
      const [job] = await waitForJobs(project.projectId, BACKGROUND_WORK);

      expect(await readTranslations(project.projectId, FRENCH)).toMatchObject({
        title: { text: laraTranslation(FRENCH, sourceText) },
      });
      expect((await readTranslations(project.projectId, UNKNOWN_TO_LARA)).title?.text ?? "").toBe(
        "",
      );
      expect((await laraRequestsWithText(word)).map(({ target }) => target)).toEqual([FRENCH]);
      expect(await readLaraCharacters(project.organizationId, job!.id)).toEqual({
        [FRENCH]: characterCount(sourceText),
      });
      expect(await aiRequestsWithText(word)).toEqual([]);

      await openJobPage(page, project, job!.id);
      await expectLanguageFailure(page, jobFailureCodeMessages.modelLanguageUnsupported);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.failed
  it(
    "fails a job that Lara refuses in every language, without a charge or another model",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const word = uniqueWord();
      const sourceText = `Dry the ${word} MOCK_LARA_FAIL`;
      const fixture = await provisionEditorFixture(identity, [{ key: "title", sourceText }], {
        targetLocales: LANGUAGES,
      });
      const { project } = fixture;

      const dialog = await openAiDialogForStrings(page, fixture, [sourceText], LANGUAGES);
      await chooseLaraForJob(page, dialog);
      await submitAiTranslation(dialog);
      const jobs = await waitForJobs(project.projectId, BACKGROUND_WORK);

      for (const job of jobs) {
        expect(job).toMatchObject({ status: "failed", lastError: expect.stringMatching(/./) });
        expect(await readRecordedUsage(project.organizationId, job.id)).toEqual([]);
      }
      for (const locale of LANGUAGES) {
        expect((await readTranslations(project.projectId, locale)).title?.text ?? "").toBe("");
      }
      expect(await laraRequestsWithText(word)).not.toEqual([]);
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.suggest
  it(
    "suggests Lara's translation in the editor when Lara is the default",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const word = uniqueWord();
      const sourceText = `Pitch the ${word}`;
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "title", sourceText },
      ]);
      await openAiEngine(page, project.organizationSlug);
      await chooseTranslationModel(page, LARA_MODEL);

      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, sourceText);
      await openRow(row);
      await takeAiSuggestion(page, row, laraTranslation(FRENCH, sourceText));

      await expectPrivateRequests(word, "web");
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.workflow
  it(
    "translates in a workflow step that has Lara, and not in one that has the default",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const word = uniqueWord();
      const texts = { title: `Pitch the ${word}`, greeting: `Hello {name}, fold the ${word}` };
      const { project } = await provisionEditorFixture(
        identity,
        Object.entries(texts).map(([key, sourceText]) => ({ key, sourceText })),
        { targetLocales: LANGUAGES },
      );
      const translate = (id: string, locale: string, model?: ModelChoice): WorkflowNode => ({
        id,
        type: "action.machine_translate",
        config: {
          projectId: project.projectId,
          scope: {
            files: { mode: "project" },
            languages: { mode: "only", locales: [locale] },
            strings: { state: "untranslated" },
          },
          ...(model ? { model } : {}),
        },
      });
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Translate with Lara",
          [
            { id: "trigger", type: "trigger.webhook" },
            translate("lara", FRENCH, LARA_MODEL),
            translate("default", GERMAN),
          ],
          [
            ["trigger", "lara"],
            ["lara", "default"],
          ],
        ),
      );
      expect(await sendWebhook(await readWebhookUrl(page, project, id), "{}")).toMatchObject({
        status: 202,
      });
      const run = await waitForWorkflowRuns(id, 1);
      expect(run.status).toBe("succeeded");
      const jobs = await waitForJobs(project.projectId, BACKGROUND_WORK);
      expect(jobs).toMatchObject([{ status: "succeeded" }, { status: "succeeded" }]);

      expect(await readTranslations(project.projectId, FRENCH)).toMatchObject({
        title: { text: laraTranslation(FRENCH, texts.title) },
        greeting: { text: laraTranslation(FRENCH, texts.greeting) },
      });
      expect(await readTranslations(project.projectId, GERMAN)).toMatchObject({
        title: { text: `[${GERMAN}] ${texts.title}` },
        greeting: { text: `[${GERMAN}] ${texts.greeting}` },
      });
      const requests = await expectPrivateRequests(word, "web");
      expect(new Set(requests.map(({ target }) => target))).toEqual(new Set([FRENCH]));
      expect(await readLaraCharacters(project.organizationId, jobs[0]!.id)).toEqual({
        [FRENCH]: characterCount(...Object.values(texts)),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.email
  it(
    "answers a file sent by email when Lara is the default, and gives it to no other model",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const address = await turnOnEmailAgent(page, identity);
      const { organizationId } = await localIds(identity);
      await openAiEngine(page, identity.organizationSlug);
      await chooseTranslationModel(page, LARA_MODEL);

      const word = uniqueWord();
      const title = `Pitch the ${word}`;
      const subject = `Strings about the ${uniqueWord()}`;
      await sendEmail({
        from: identity.email,
        to: address,
        subject,
        text: "Please translate to French",
        attachments: [jsonAttachment("camp.json", { title })],
      });
      const answer = (await waitForReplies(identity.email, subject, 2)).at(-1)!;

      if (sandboxCliRunsLara()) {
        await waitForEmailJobs(organizationId, { "camp.json": "succeeded" });
        const content = Buffer.from(answer.attachments[0]!.content!, "base64");
        expect(JSON.parse(content.toString("utf8"))).toEqual({
          title: laraTranslation(FRENCH, title),
        });
        // The email names no source language, so Lara finds it out.
        await expectPrivateRequests(word, "hl", null);
      } else {
        await waitForEmailJobs(organizationId, { "camp.json": "failed" });
        expect(answer.attachments).toEqual([]);
        expect(answer.text).toContain(MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE);
        expect(await laraRequestsWithText(word)).toEqual([]);
      }
      expect(await aiRequestsWithText(title)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.think
  // @journey translate.lara.think.credit
  it(
    "translates with Lara Think at its own price, and refuses work the credit does not cover",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      await enableWorkspaceFlag(identity, WORKSPACE_LARA_THINK_FLAG);
      const word = uniqueWord();
      const short = `Pitch the ${word}`;
      const long = `Fold the ${word} ${"slowly and carefully ".repeat(50)}`.trim();
      const fixture = await provisionEditorFixture(identity, [
        { key: "short", sourceText: short },
        { key: "long", sourceText: long },
      ]);
      const { project } = fixture;
      const translateWithThink = async (sourceText: string) => {
        const dialog = await openAiDialogForStrings(page, fixture, [sourceText], [FRENCH]);
        await chooseLaraForJob(page, dialog, LARA_THINK_NAME);
        await submitAiTranslation(dialog);
      };

      await translateWithThink(short);
      const job = await waitForOnlyJob(project.projectId, BACKGROUND_WORK);
      expect(await readTranslations(project.projectId, FRENCH)).toMatchObject({
        short: { text: laraTranslation(FRENCH, short) },
      });
      expect(await laraRequestsWithText(short)).toMatchObject([{ reasoning: true, noTrace: true }]);
      expect(await readLaraCharacters(project.organizationId, job.id, "think")).toEqual({
        [FRENCH]: characterCount(short),
      });
      expect(await readRecordedUsage(project.organizationId, job.id)).toHaveLength(1);

      // Enough for the usual check, which asks for a cent. The long text costs about five.
      await spendAllowanceDownTo(project.organizationId, "ai_tokens", 0.02);
      await translateWithThink(long);
      const refused = await vi.waitFor(async () => {
        const jobs = await waitForJobs(project.projectId, BACKGROUND_WORK);
        expect(jobs.length).toBeGreaterThan(1);
        return jobs.at(-1)!;
      }, BACKGROUND_WORK);
      expect(refused).toMatchObject({ status: "failed", lastError: AI_CREDIT_TOO_LOW_MESSAGE });
      expect(await laraRequestsWithText(long)).toEqual([]);
      expect(await readRecordedUsage(project.organizationId, refused.id)).toEqual([]);
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.refused
  it(
    "does not offer or accept Lara in a workspace without the flag",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const word = uniqueWord();
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "title", sourceText: `Pitch the ${word}` },
      ]);

      await openContentEditor(page, project, file.sourcePath);
      await tickRows(page, [`Pitch the ${word}`]);
      const dialog = await openAiTranslationDialog(page, { all: [FRENCH], wanted: [FRENCH] });
      await jobModelPicker(dialog).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("option", { name: formatModelName(MANAGED_MODEL.id), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await page.getByRole("option", { name: LARA_NAME, exact: true }).count()).toBe(0);

      expect(
        await providerKeyRequest(page, project.organizationSlug, "PUT", "/models", {
          capability: "translation",
          choice: LARA_MODEL,
        }),
      ).toMatchObject({
        status: 403,
        text: expect.stringContaining("machine_translation_unavailable"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.file
  it.runIf(sandboxCliRunsLara())(
    "translates a JSON file, and records the characters of each language",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const project = await provisionNativeProjectFixture(identity, "Lara file E2E", {
        targetLocales: LANGUAGES,
      });
      const word = uniqueWord();
      const texts = translatedTexts(word);
      const remembered = `Air the ${word}`;
      const sources = { ...texts, remembered };
      await uploadFile(
        page,
        project,
        {
          name: "camp.json",
          mimeType: "application/json",
          content: `${JSON.stringify(sources, null, 2)}\n`,
        },
        Object.keys(sources).length,
      );
      await addProjectMemory(
        { ...project, sourceLocale: "en-US", targetLocales: [FRENCH] },
        { [remembered]: `Aérer la ${word}` },
      );

      await translateFileWithLara(page, project, "camp.json");
      const job = await waitForOnlyJob(project.projectId, FILE_JOB_WORK);

      await openFilesPage(page, project, "camp.json");
      for (const locale of LANGUAGES) {
        const expected = {
          ...Object.fromEntries(
            Object.entries(sources).map(([key, text]) => [key, laraTranslation(locale, text)]),
          ),
          ...(locale === FRENCH ? { remembered: `Aérer la ${word}` } : {}),
        };
        const saved = await readFileStrings(project.projectId, "camp.json", locale);
        expect(
          Object.fromEntries(Object.entries(saved).map(([key, { text }]) => [key, text])),
        ).toEqual(expected);
        const { content } = await downloadTranslations(page, "camp.json", locale);
        expect(JSON.parse(content.toString("utf8"))).toEqual(expected);
      }

      await expectPrivateRequests(word, "hl");
      expect(await readLaraCharacters(project.organizationId, job.id)).toEqual({
        [FRENCH]: characterCount(...Object.values(texts)),
        [GERMAN]: characterCount(...Object.values(sources)),
      });
      expect(await readRecordedUsage(project.organizationId, job.id)).toHaveLength(2);
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.lara.file
  it.runIf(sandboxCliRunsLara())(
    "keeps the tags of an HTML file, and records them as they were sent",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const project = await provisionNativeProjectFixture(identity, "Lara HTML E2E");
      const word = uniqueWord();
      const html = (lang: string, title: string, body: string) =>
        `<!DOCTYPE html>\n<html lang="${lang}">\n<head><title>${title}</title></head>\n<body><p>${body}</p></body>\n</html>\n`;
      const title = `The ${word} guide`;
      const body = `Your ${word} ships <b>today</b>`;
      await uploadFile(
        page,
        project,
        { name: "camp.html", mimeType: "text/html", content: html("en-US", title, body) },
        2,
      );

      await translateFileWithLara(page, project, "camp.html");
      const job = await waitForOnlyJob(project.projectId, FILE_JOB_WORK);

      await openFilesPage(page, project, "camp.html");
      const { content } = await downloadTranslations(page, "camp.html", FRENCH);
      expect(content.toString("utf8")).toBe(
        html(FRENCH, laraTranslation(FRENCH, title), laraTranslation(FRENCH, body)),
      );

      const sent = (await expectPrivateRequests(word, "hl")).flatMap(({ texts }) => texts);
      expect(sent).toHaveLength(2);
      expect(await readLaraCharacters(project.organizationId, job.id)).toEqual({
        [FRENCH]: characterCount(...sent),
      });
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // Until the pinned CLI can run Lara. Raising the pin turns this test off and the two above on.
  // @journey translate.lara.refused
  it.skipIf(sandboxCliRunsLara())(
    "refuses a file, without sending it to Lara or a model",
    async () => {
      const page = getE2ePage();
      const identity = await signInWithLara(page);
      const project = await provisionNativeProjectFixture(identity, "Lara file E2E");
      const word = uniqueWord();
      await uploadFile(
        page,
        project,
        {
          name: "camp.json",
          mimeType: "application/json",
          content: JSON.stringify({ title: `Pitch the ${word}` }),
        },
        1,
      );

      await translateFileWithLara(page, project, "camp.json");
      const jobs = await waitForJobs(project.projectId, FILE_JOB_WORK);

      for (const job of jobs) {
        expect(job).toMatchObject({
          status: "failed",
          lastError: MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE,
        });
        expect(await readRecordedUsage(project.organizationId, job.id)).toEqual([]);
      }
      expect(await laraRequestsWithText(word)).toEqual([]);
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
