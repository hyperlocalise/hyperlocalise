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
 * Languages that translate on a model of their own, and jobs that use several models at once.
 *
 * Both mocks record what they were asked, so a test sees which model or engine got each language.
 * File jobs whose languages all use managed models run in the Lambdas: see
 * file-translation-pipeline.e2e.ts.
 */
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { formatModelName } from "@/lib/models/format-model-name";
import { providerDialogMessages } from "@/packages/ai/choosing-models/provider-dialog.messages";

import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import {
  aiRequestsWithText,
  chooseTranslationModel,
  connectProviderKey,
  disconnectProvider,
  MANAGED_MODEL,
  openAiEngine,
  openProviderKey,
  providerKeyRequest,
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
  addSourceFile,
  downloadJobOutput,
  FILE_JOB_WORK,
  signInToNewWorkspace,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { openJobPage } from "../helpers/job-page-fixture";
import { jobModelPicker, waitForJobs } from "../helpers/lara-fixture";
import {
  CLAUDE_AT_GATEWAY,
  CLAUDE_MODEL,
  DEFAULT_AT_GATEWAY,
  giveLanguageModel,
  languageModelPicker,
  modelsAsked,
  removeLanguageModel,
} from "../helpers/language-model-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  changeKeyAtEngine,
  DEEPL_MODEL,
  deeplTranslation,
  engineRequestsWithText,
  inventEngineKey,
  readEngineKeys,
} from "../helpers/translation-engine-fixture";
import { languageNameText, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";

/** What the AI mock makes of a text. */
const aiTranslation = (locale: string, text: string) => `[${locale}] ${text}`;

/** A word that no other test's texts hold. */
const uniqueWord = () => `heron${randomUUID().slice(0, 8)}`;

describe("models by language", () => {
  useE2eBrowser();

  // @journey translate.models
  // @journey translate.models.picked
  // @journey translate.models.suggest
  // @journey translate.models.page
  it(
    "translates each language of a job with its own model, unless the job names one",
    async () => {
      const page = getE2ePage();
      const { identity } = await signInToNewWorkspace();
      const word = uniqueWord();
      const [mixed, picked, suggested] = [`Feed the ${word}`, `Ring the ${word}`, `Spot a ${word}`];
      const languages = [FRENCH, GERMAN];
      const { project, file } = await provisionEditorFixture(
        identity,
        [
          { key: "mixed", sourceText: mixed },
          { key: "picked", sourceText: picked },
          { key: "suggested", sourceText: suggested },
        ],
        { targetLocales: languages },
      );
      await openAiEngine(page, project.organizationSlug);
      await giveLanguageModel(page, GERMAN, CLAUDE_MODEL);
      // Still there after a reload, and the other languages keep the default.
      await openAiEngine(page, project.organizationSlug);
      await languageModelPicker(page, GERMAN, CLAUDE_MODEL).waitFor({ state: "visible" });
      await translationPicker(page, MANAGED_MODEL).waitFor({ state: "visible" });

      await openContentEditor(page, project, file.sourcePath);
      await tickRows(page, [mixed]);
      const mixedDialog = await openAiTranslationDialog(page, {
        all: languages,
        wanted: languages,
      });
      await mixedDialog
        .getByRole("group", { name: uiText(modelMessages.modelsByLanguage), exact: true })
        .getByText(formatModelName(CLAUDE_MODEL.id), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await submitAiTranslation(mixedDialog);
      const [mixedJob] = await waitForJobs(project.projectId, BACKGROUND_WORK);
      expect(mixedJob).toMatchObject({ status: "succeeded", lastError: null });
      for (const locale of languages) {
        expect(await readTranslations(project.projectId, locale)).toMatchObject({
          mixed: { text: aiTranslation(locale, mixed) },
        });
      }
      expect(await modelsAsked(mixed, FRENCH)).toEqual([DEFAULT_AT_GATEWAY]);
      expect(await modelsAsked(mixed, GERMAN)).toEqual([CLAUDE_AT_GATEWAY]);

      await openJobPage(page, project, mixedJob!.id);
      for (const { id } of [MANAGED_MODEL, CLAUDE_MODEL]) {
        await page
          .getByText(formatModelName(id), { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }

      await openContentEditor(page, project, file.sourcePath);
      await tickRows(page, [picked]);
      const dialog = await openAiTranslationDialog(page, { all: languages, wanted: languages });
      const ownModels = dialog.getByRole("group", {
        name: uiText(modelMessages.modelsByLanguage),
        exact: true,
      });
      await ownModels.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await jobModelPicker(dialog).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("option", { name: formatModelName(MANAGED_MODEL.id), exact: true })
        .click();
      await ownModels.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await submitAiTranslation(dialog);
      const jobs = await waitForJobs(project.projectId, BACKGROUND_WORK);
      expect(jobs).toHaveLength(2);
      expect(jobs[1]).toMatchObject({ status: "succeeded", lastError: null });
      for (const locale of languages) {
        expect(await modelsAsked(picked, locale)).toEqual([DEFAULT_AT_GATEWAY]);
      }

      await openContentEditor(page, project, file.sourcePath, undefined, GERMAN);
      const row = editorRow(page, suggested);
      await openRow(row);
      await takeAiSuggestion(page, row, aiTranslation(GERMAN, suggested));
      expect(await modelsAsked(suggested, GERMAN)).toEqual([CLAUDE_AT_GATEWAY]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.models.engine
  // @journey translate.models.rejected
  it(
    "translates one language of a file with DeepL, and delivers the others when it refuses the key",
    async () => {
      const page = getE2ePage();
      const workspace = await signInToNewWorkspace();
      const word = uniqueWord();
      const strings = { title: `Follow the ${word}` };
      const file = await addSourceFile(workspace, { strings, targetLocales: [FRENCH, GERMAN] });
      const key = inventEngineKey("deepl");
      await openAiEngine(page, file.project.organizationSlug);
      await connectProviderKey(page, DEEPL_MODEL, key);
      await chooseTranslationModel(page, MANAGED_MODEL);
      await giveLanguageModel(page, GERMAN, DEEPL_MODEL);

      const jobId = await startFileJob(file);
      const job = await waitForFileJob(jobId);
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      for (const [locale, title] of [
        [FRENCH, aiTranslation(FRENCH, strings.title)],
        [GERMAN, deeplTranslation("DE-DE", strings.title)],
      ] as const) {
        const output = await downloadJobOutput(workspace.secret, job.outcome, locale);
        expect(JSON.parse(output.text)).toEqual({ title });
      }
      expect((await engineRequestsWithText(word)).map(({ target }) => target)).toEqual(["DE-DE"]);
      expect(await modelsAsked(word, FRENCH)).toEqual([DEFAULT_AT_GATEWAY]);
      expect(await aiRequestsWithText(word, GERMAN)).toEqual([]);

      await changeKeyAtEngine(key, "refused");
      const later = uniqueWord();
      const laterFile = await addSourceFile(workspace, {
        strings: { title: `Follow the ${later}` },
        targetLocales: [FRENCH, GERMAN],
      });
      const refused = await waitForFileJob(await startFileJob(laterFile));
      expect(refused.outcome).toMatchObject({
        code: "provider_key_rejected",
        failedLocales: [GERMAN],
        outputFiles: [expect.objectContaining({ locale: FRENCH })],
      });
      const output = await downloadJobOutput(workspace.secret, refused.outcome, FRENCH);
      expect(JSON.parse(output.text)).toEqual({
        title: aiTranslation(FRENCH, `Follow the ${later}`),
      });
      // No model takes over the language.
      expect(await aiRequestsWithText(later, GERMAN)).toEqual([]);
    },
    TEST_TIMEOUT_MS + FILE_JOB_WORK.timeout,
  );

  // @journey translate.models.remove
  // @journey translate.models.key
  it(
    "keeps a key that a language uses, until the language goes back to the default model",
    async () => {
      const page = getE2ePage();
      const workspace = await signInToNewWorkspace();
      const word = uniqueWord();
      const file = await addSourceFile(workspace, {
        strings: { title: `Draw the ${word}` },
        targetLocales: [GERMAN],
      });
      const { organizationSlug } = file.project;
      await openAiEngine(page, organizationSlug);
      await connectProviderKey(page, DEEPL_MODEL, inventEngineKey("deepl"));
      await chooseTranslationModel(page, MANAGED_MODEL);
      await giveLanguageModel(page, GERMAN, DEEPL_MODEL);

      const blocked = await openProviderKey(page, "deepl");
      await blocked
        .getByText(uiText(providerDialogMessages.blocked, { tasks: languageNameText(GERMAN) }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(
        await blocked
          .getByRole("button", { name: uiText(providerDialogMessages.remove), exact: true })
          .count(),
      ).toBe(0);
      expect(
        await providerKeyRequest(page, organizationSlug, "DELETE", "/engines?provider=deepl"),
      ).toMatchObject({ status: 400, text: expect.stringContaining("provider_in_use") });

      await openAiEngine(page, organizationSlug);
      await removeLanguageModel(page, GERMAN);
      await disconnectProvider(page, "deepl");
      expect(await readEngineKeys(file.organizationId)).toEqual([]);

      const job = await waitForFileJob(await startFileJob(file));
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      expect(await modelsAsked(word, GERMAN)).toEqual([DEFAULT_AT_GATEWAY]);
      expect(await engineRequestsWithText(word)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
