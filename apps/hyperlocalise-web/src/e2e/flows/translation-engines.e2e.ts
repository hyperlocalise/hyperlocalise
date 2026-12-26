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
 * Translating with DeepL and Google Translate on the workspace's own key, against
 * docker/deepl-google-mock-e2e. The mock is written from their documentation, so these tests show what
 * the app sends and keeps, not that the real APIs accept it.
 *
 * Every text carries a word of its own, so a test finds its requests in both mocks. Work given to an
 * engine must never reach the AI mock: no model takes over.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { defaultModelsMessages } from "@/packages/ai/setting-default-models/default-models.messages";
import { jobFailureCodeMessages } from "@/packages/jobs/following-jobs/job-failure-code.messages";
import { formatModelName } from "@/lib/models/format-model-name";
import { providerKeyRejectedMessage } from "@/lib/projects/jobs/job-failure-details";
import { choiceProviderLabel } from "@/lib/providers/shared/model-preferences";
import { sandboxCliKeepsEngineVariants } from "@/lib/translation/sandbox-cli-version";
import { providerDialogMessages } from "@/packages/ai/choosing-models/provider-dialog.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  aiRequestsWithText,
  chooseTranslationModel,
  connectProviderKey,
  disconnectProvider,
  MANAGED_MODEL,
  openAiEngine,
  openProviderKey,
  providerRow,
  submitProviderKey,
  translationPicker,
} from "../helpers/ai-provider-fixture";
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
  waitForReplies,
} from "../helpers/email-agent-fixture";
import {
  addProjectMemory,
  addSourceFile,
  downloadJobOutput,
  FILE_JOB_WORK,
  signInToNewWorkspace,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { expectLanguageFailure, openJobPage } from "../helpers/job-page-fixture";
import { jobModelPicker, readRecordedUsage, waitForJobs } from "../helpers/lara-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { createJob } from "../helpers/public-jobs-fixture";
import {
  changeKeyAtEngine,
  DEEPL_MODEL,
  deeplTranslation,
  engineRequestsWithText,
  GOOGLE_MODEL,
  googleTranslation,
  inventEngineKey,
  readEngineKeys,
} from "../helpers/translation-engine-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const PORTUGUESE = "pt-PT";
/** Not in the lists of docker/deepl-google-mock-e2e. */
const UNKNOWN = "xh-ZA";

/** A word that no other test's texts hold. */
const uniqueWord = () => `kite${randomUUID().slice(0, 8)}`;

/** Has AI translate a text without a file, and returns how the job ended. */
async function translateString(
  secret: string,
  projectId: string,
  sourceText: string,
  targetLocales: string[],
) {
  const { id } = await createJob(secret, {
    type: "string",
    projectId,
    stringInput: { sourceText, sourceLocale: "en-US", targetLocales },
  });
  return { id, ...(await waitForFileJob(id)) };
}

async function waitForConnected(page: Page, provider: "deepl" | "google_translate", is: boolean) {
  await providerRow(page, provider)
    .getByText(uiText(is ? defaultModelsMessages.connected : defaultModelsMessages.notConnected), {
      exact: true,
    })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

describe("translating with DeepL and Google Translate", () => {
  useE2eBrowser();

  // @journey translate.engine
  it(
    "translates strings and files with DeepL as the workspace's default, and records no AI credit",
    async () => {
      const page = getE2ePage();
      const workspace = await signInToNewWorkspace();
      const word = uniqueWord();
      const strings = {
        title: `Fly the ${word}`,
        greeting: `Hello {name}, your ${word} & its line are ready \u{1FA81}`,
        remembered: `Fold the ${word}`,
      };
      const file = await addSourceFile(workspace, { strings, targetLocales: [FRENCH, GERMAN] });
      const { organizationId, projectId } = file;
      await addProjectMemory(
        { ...file, targetLocales: [FRENCH] },
        { [strings.remembered]: `Plier le ${word}` },
      );
      const key = inventEngineKey("deepl");
      await openAiEngine(page, file.project.organizationSlug);
      await waitForConnected(page, "deepl", false);
      await connectProviderKey(page, DEEPL_MODEL, key);
      await openAiEngine(page, file.project.organizationSlug);
      await translationPicker(page, DEEPL_MODEL).waitFor({ state: "visible" });
      await waitForConnected(page, "deepl", true);

      const [saved, ...others] = await readEngineKeys(organizationId);
      expect(others).toEqual([]);
      expect(JSON.stringify(saved)).not.toContain(key);
      await providerRow(page, "deepl").getByText(saved!.maskedApiKeySuffix).waitFor();
      expect(await page.content()).not.toContain(key);

      // DeepL turns this one away once in each language.
      const busy = `Wind up the ${word} MOCK_MT_BUSY_1`;
      const stringJob = await translateString(workspace.secret, projectId, busy, [FRENCH, GERMAN]);
      expect(stringJob).toMatchObject({ status: "succeeded", lastError: null });
      expect(stringJob.outcome).toMatchObject({
        translations: expect.arrayContaining([
          { locale: FRENCH, text: deeplTranslation("FR-FR", busy) },
          { locale: GERMAN, text: deeplTranslation("DE-DE", busy) },
        ]),
      });
      expect((await engineRequestsWithText(busy)).map(({ status }) => status).sort()).toEqual([
        200, 200, 429, 429,
      ]);

      const jobId = await startFileJob(file);
      const fileJob = await waitForFileJob(jobId);
      expect(fileJob).toMatchObject({ status: "succeeded", lastError: null });
      for (const [locale, language] of [
        [FRENCH, "FR-FR"],
        [GERMAN, "DE-DE"],
      ] as const) {
        const output = await downloadJobOutput(workspace.secret, fileJob.outcome, locale);
        expect(JSON.parse(output.text)).toEqual({
          title: deeplTranslation(language, strings.title),
          greeting: deeplTranslation(language, strings.greeting),
          remembered:
            locale === FRENCH ? `Plier le ${word}` : deeplTranslation(language, strings.remembered),
        });
      }

      // DeepL has a host of its own for free keys. The web app sends strings, and `hl` files.
      const requests = await engineRequestsWithText(word);
      for (const request of requests) {
        expect(request).toMatchObject({
          engine: "deepl",
          host: "api-free.deepl.com",
          key,
          source: "EN",
        });
      }
      expect(new Set(requests.map(({ client }) => client))).toEqual(new Set(["web", "hl"]));
      expect(await aiRequestsWithText(word)).toEqual([]);
      for (const id of [stringJob.id, jobId]) {
        expect(await readRecordedUsage(organizationId, id)).toEqual([]);
      }
    },
    TEST_TIMEOUT_MS + FILE_JOB_WORK.timeout,
  );

  // @journey translate.engine
  it(
    "uses Google Translate for one job and for suggestions, and disconnects it once nothing uses it",
    async () => {
      const page = getE2ePage();
      const { identity } = await signInToNewWorkspace();
      const word = uniqueWord();
      const sourceText = `Fly the ${word}, it's {count} m long`;
      const suggested = `Mend the ${word}`;
      const { project, file } = await provisionEditorFixture(
        identity,
        [
          { key: "title", sourceText },
          { key: "mend", sourceText: suggested },
        ],
        { targetLocales: [FRENCH, PORTUGUESE] },
      );
      const key = inventEngineKey("google_translate");
      await openAiEngine(page, project.organizationSlug);
      const connected = await submitProviderKey(page, "google_translate", key);
      await page
        .getByRole("dialog", {
          name: uiText(providerDialogMessages.connectedTitle, { provider: "Google Translate" }),
        })
        .getByRole("button", { name: uiText(providerDialogMessages.done), exact: true })
        .click();
      await connected.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      // Connecting a key changes no default.
      await translationPicker(page, MANAGED_MODEL).waitFor({ state: "visible" });

      await openContentEditor(page, project, file.sourcePath);
      await tickRows(page, [sourceText]);
      const languages = [FRENCH, PORTUGUESE];
      const dialog = await openAiTranslationDialog(page, { all: languages, wanted: languages });
      await jobModelPicker(dialog).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("option", { name: formatModelName(GOOGLE_MODEL.id), exact: true })
        .click();
      await submitAiTranslation(dialog);
      const jobs = await waitForJobs(project.projectId, BACKGROUND_WORK);
      expect(jobs).toMatchObject([{ status: "succeeded", lastError: null }]);
      expect(await readTranslations(project.projectId, FRENCH)).toMatchObject({
        title: { text: googleTranslation("fr", sourceText) },
      });
      // Google's plain `pt` is Brazilian.
      expect(await readTranslations(project.projectId, PORTUGUESE)).toMatchObject({
        title: { text: googleTranslation("pt-PT", sourceText) },
      });
      expect(await readRecordedUsage(project.organizationId, jobs[0]!.id)).toEqual([]);

      await openAiEngine(page, project.organizationSlug);
      await chooseTranslationModel(page, GOOGLE_MODEL);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, suggested);
      await openRow(row);
      await takeAiSuggestion(page, row, googleTranslation("fr", suggested));
      expect(await aiRequestsWithText(word)).toEqual([]);

      await openAiEngine(page, project.organizationSlug);
      const blocked = await openProviderKey(page, "google_translate");
      await blocked
        .getByText(
          uiText(providerDialogMessages.blocked, { tasks: uiText(modelMessages.translation) }),
        )
        .waitFor({ state: "visible" });
      expect(
        await blocked
          .getByRole("button", { name: uiText(providerDialogMessages.remove), exact: true })
          .count(),
      ).toBe(0);
      await openAiEngine(page, project.organizationSlug);
      await chooseTranslationModel(page, MANAGED_MODEL);
      await disconnectProvider(page, "google_translate");
      await waitForConnected(page, "google_translate", false);
      expect(await readEngineKeys(project.organizationId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.engine.email
  it.each([
    { model: DEEPL_MODEL, provider: "deepl", translated: deeplTranslation, french: "FR-FR" },
    {
      model: GOOGLE_MODEL,
      provider: "google_translate",
      translated: googleTranslation,
      french: "fr",
    },
  ] as const)(
    "translates a file sent by email with $provider, which finds out its language",
    async ({ model, provider, translated, french }) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const address = await turnOnEmailAgent(page, identity);
      await openAiEngine(page, identity.organizationSlug);
      await connectProviderKey(page, model, inventEngineKey(provider));

      const title = `Fly the ${uniqueWord()}`;
      const subject = `Strings about the ${uniqueWord()}`;
      await sendEmail({
        from: identity.email,
        to: address,
        subject,
        text: "Please translate to French",
        attachments: [jsonAttachment("kites.json", { title })],
      });
      const answer = (await waitForReplies(identity.email, subject, 2)).at(-1)!;

      expect(answer.attachments).toHaveLength(1);
      const content = Buffer.from(answer.attachments[0]!.content!, "base64");
      expect(JSON.parse(content.toString("utf8"))).toEqual({ title: translated(french, title) });
      const requests = await engineRequestsWithText(title);
      expect(requests.at(-1)).toMatchObject({
        client: "hl",
        source: expect.stringMatching(/^en$/i),
      });
      expect(await aiRequestsWithText(title)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.engine.rejected
  it.each([
    { model: DEEPL_MODEL, provider: "deepl" },
    { model: GOOGLE_MODEL, provider: "google_translate" },
  ] as const)(
    "saves no key that $provider refuses, and fails jobs once the key stops working",
    async ({ model, provider }) => {
      const page = getE2ePage();
      const workspace = await signInToNewWorkspace();
      const word = uniqueWord();
      const file = await addSourceFile(workspace, { strings: { title: `Fly the ${word}` } });
      const { organizationId, projectId, project } = file;

      const wrong = inventEngineKey(provider);
      await changeKeyAtEngine(wrong, "refused");
      await openAiEngine(page, project.organizationSlug);
      const dialog = await submitProviderKey(page, provider, wrong);
      await dialog
        .getByRole("alert")
        .filter({ hasText: uiText(providerDialogMessages.keyErrorNoModel) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readEngineKeys(organizationId)).toEqual([]);

      const key = inventEngineKey(provider);
      await openAiEngine(page, project.organizationSlug);
      await connectProviderKey(page, model, key);

      await changeKeyAtEngine(key, "used-up");
      const usedUp = `Wind up the ${word}`;
      const quotaJob = await translateString(workspace.secret, projectId, usedUp, [FRENCH]);
      expect(quotaJob.status).toBe("failed");
      expect(quotaJob.lastError).toMatch(/limit|quota/i);

      await changeKeyAtEngine(key, "refused");
      const refused = `Mend the ${word}`;
      const stringJob = await translateString(workspace.secret, projectId, refused, [FRENCH]);
      const fileJobId = await startFileJob(file);
      const fileJob = await waitForFileJob(fileJobId);
      const reason = providerKeyRejectedMessage(choiceProviderLabel(provider));
      expect(fileJob).toMatchObject({ status: "failed", lastError: reason });
      expect(stringJob.status).toBe("failed");
      expect(stringJob.lastError).toMatch(/refused.*key/i);
      await openJobPage(page, project, fileJobId);
      await page.getByText(reason).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Trying again would not help, so a refused string is sent once. No model takes over.
      expect(await engineRequestsWithText(refused)).toHaveLength(1);
      expect(await aiRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS + FILE_JOB_WORK.timeout,
  );

  // @journey translate.engine.language
  it(
    "leaves out a language the engine does not have, and says why",
    async () => {
      const page = getE2ePage();
      const workspace = await signInToNewWorkspace();
      const word = uniqueWord();
      const title = `Fly the ${word}`;
      const targetLocales = [FRENCH, PORTUGUESE, UNKNOWN];
      const file = await addSourceFile(workspace, { strings: { title }, targetLocales });
      await openAiEngine(page, file.project.organizationSlug);
      await connectProviderKey(page, GOOGLE_MODEL, inventEngineKey("google_translate"));

      const sourceText = `Mend the ${word}`;
      const stringJob = await translateString(
        workspace.secret,
        file.projectId,
        sourceText,
        targetLocales,
      );
      expect(stringJob).toMatchObject({
        status: "succeeded",
        outcome: {
          translations: [
            { locale: FRENCH, text: googleTranslation("fr", sourceText) },
            { locale: PORTUGUESE, text: googleTranslation("pt-PT", sourceText) },
          ],
        },
      });

      // Until the pinned CLI asks for the right variant, a file leaves European Portuguese out too.
      const inFiles = sandboxCliKeepsEngineVariants() ? [FRENCH, PORTUGUESE] : [FRENCH];
      const jobId = await startFileJob(file);
      const fileJob = await waitForFileJob(jobId);
      expect(fileJob.outcome.outputFiles?.map(({ locale }) => locale).sort()).toEqual(inFiles);
      const output = await downloadJobOutput(workspace.secret, fileJob.outcome, FRENCH);
      expect(JSON.parse(output.text)).toEqual({ title: googleTranslation("fr", title) });
      expect((await engineRequestsWithText(title)).map(({ target }) => target).sort()).toEqual(
        sandboxCliKeepsEngineVariants() ? ["fr", "pt-PT"] : ["fr"],
      );
      expect(await aiRequestsWithText(word)).toEqual([]);

      await openJobPage(page, file.project, jobId);
      await expectLanguageFailure(page, jobFailureCodeMessages.modelLanguageUnsupported);
    },
    TEST_TIMEOUT_MS + FILE_JOB_WORK.timeout,
  );
});
