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
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectOverviewFocusMessages as focusMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-focus.messages";
import { projectOverviewHeaderMessages as headerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-header.messages";
import { projectOverviewLanguagesMessages as languagesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-languages.messages";
import { projectOverviewPanelsMessages as panelsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-panels.messages";
import { filesToFinishMessages } from "@/packages/files/browsing-files/files-to-finish.messages";
import { projectFilesTreeMessages } from "@/packages/files/browsing-files/project-files-tree.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  readTranslations,
  SAVED,
  seedSourceFile,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import { expectQueueRows } from "../helpers/editor-actions";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { jobPath, seedJobChain, uploadSources } from "../helpers/job-page-fixture";
import { createBranch } from "../helpers/project-branches";
import { toggleTargetLocale, waitForLocalesSaved } from "../helpers/project-locales";
import {
  expectLanguageRow,
  expectNextStep,
  expectNoOverviewButtons,
  languageName,
  languageRow,
  languagesTable,
  openOverview,
  overviewButton,
  readLanguageOrder,
  readProgressFromDatabase,
} from "../helpers/project-overview";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiPrefix, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
/** An AI job runs in the background. */
const AI_TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 60_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const JAPANESE = "ja-JP";
const SOURCE_PATH = "locales/checkout.json";

const approved = (text: string) => ({ text, status: "approved" as const });
const needsReview = (text: string) => ({ text, status: "needs_review" as const });

async function signInWithProject(targetLocales = [FRENCH]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Overview E2E", { targetLocales });
  return { page, identity, project };
}

/** Opens the overview of a project without files, which has no branch to switch from. */
async function openEmptyOverview(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}`),
    "page-project-overview",
  );
}

/** Waits until a language's row shows what the database says about it, and returns that. */
async function expectRowMatchesDatabase(
  page: Page,
  { projectId }: NativeProjectFixture,
  locale: string,
  branch?: string,
) {
  await languageRow(page, locale).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const progress = await readProgressFromDatabase(projectId, locale, branch);
  await expectLanguageRow(page, locale, progress);
  return progress;
}

async function approveAll({ projectId }: NativeProjectFixture) {
  await db
    .update(schema.projectTranslations)
    .set({ status: "approved" })
    .where(eq(schema.projectTranslations.projectId, projectId));
}

/** The project's AI jobs, with the languages each was made for. */
async function readAiJobs(projectId: string) {
  const jobs = await db
    .select({
      status: schema.jobs.status,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.projectId, projectId), eq(schema.jobs.kind, "translation")));
  return jobs.map(({ status, inputPayload }) => ({
    status,
    targetLocales: (inputPayload as { targetLocales?: string[] }).targetLocales?.toSorted(),
  }));
}

describe("project overview", () => {
  useE2eBrowser();

  // @journey project.overview
  it(
    "suggests the next step for each state of a project",
    async () => {
      const { page, project } = await signInWithProject();

      await openEmptyOverview(page, project);
      await expectNextStep(page, focusMessages.addSourceFiles);

      await seedSourceFile(project, SOURCE_PATH, [
        { key: "title", sourceText: "Your basket" },
        { key: "pay", sourceText: "Pay now" },
      ]);
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyTitle);
      await overviewButton(page, focusMessages.translateChanges).waitFor({ state: "visible" });
      await expectLanguageRow(page, FRENCH, {
        translated: 0,
        approved: 0,
        status: uiText(languagesMessages.statusNotStarted),
      });

      await seedTranslations(project, FRENCH, {
        title: needsReview("Votre panier"),
        pay: needsReview("Payer maintenant"),
      });
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyForReviewTitle);
      await overviewButton(page, focusMessages.reviewInEditor).waitFor({ state: "visible" });
      await expectLanguageRow(page, FRENCH, {
        translated: 100,
        approved: 0,
        status: uiText(languagesMessages.statusNeedsReview),
      });

      await approveAll(project);
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.allCaughtUp);
      await expectLanguageRow(page, FRENCH, {
        translated: 100,
        approved: 100,
        status: uiText(languagesMessages.statusApproved),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.overview.files
  it(
    "lists what is left in each file of a language, and opens a file on that work",
    async () => {
      const { page, project } = await signInWithProject();
      const strings = (name: string, count: number) =>
        Array.from({ length: count }, (_, index) => ({
          key: `${name}.${index + 1}`,
          sourceText: `Text ${index + 1} of ${name}`,
        }));
      for (const [name, count] of [
        ["pricing", 4],
        ["partners", 2],
        ["done", 1],
      ] as const) {
        await seedSourceFile(project, `marketing/${name}.json`, strings(name, count));
      }
      await seedTranslations(project, FRENCH, {
        "pricing.1": approved("Texte 1"),
        "partners.1": needsReview("Texte 1"),
        "partners.2": needsReview("Texte 2"),
        "done.1": approved("Texte 1"),
      });
      const link = (name: string) => page.getByRole("link", { name: `${name}.json`, exact: true });
      const filesLeft = page.getByRole("heading", {
        name: uiText(filesToFinishMessages.headingCount, { count: 2 }),
        exact: true,
      });
      /** Opens a file from the list, and checks that the editor shows only these strings of it. */
      const openOnWork = async (name: string, sourceTexts: string[]) => {
        await link(name).click();
        await editorRow(page, sourceTexts[0]!).waitFor({
          state: "visible",
          timeout: PAGE_TIMEOUT_MS,
        });
        await expectQueueRows(page, sourceTexts);
      };

      await openOverview(page, project);
      await languageRow(page, FRENCH).getByRole("rowheader").click();
      await filesLeft.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      for (const [name, message, count] of [
        ["pricing", projectFilesTreeMessages.stringsLeft, 3],
        ["partners", projectFilesTreeMessages.stringsToReview, 2],
      ] as const) {
        await page
          .getByRole("listitem")
          .filter({ has: link(name) })
          .getByText(uiText(message, { count }), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      // A finished file has nothing to do.
      expect(await link("done").count()).toBe(0);

      const texts = (name: string, count: number) =>
        strings(name, count).map(({ sourceText }) => sourceText);
      await openOnWork("pricing", texts("pricing", 4).slice(1));
      // Going back finds the language still open.
      await page.goBack();
      await filesLeft.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      await openOnWork("partners", texts("partners", 2));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.overview.share
  it(
    "shows each language's share of the words in the database, without hidden strings",
    async () => {
      const { page, project } = await signInWithProject([FRENCH, GERMAN]);
      const file = await seedSourceFile(project, SOURCE_PATH, [
        { key: "title", sourceText: "Your basket" },
        { key: "pay", sourceText: "Pay now with your saved card" },
        { key: "help", sourceText: "Need a hand?" },
        { key: "old", sourceText: "This long text is hidden and nobody has to translate it" },
      ]);
      await db
        .update(schema.projectTranslationKeys)
        .set({ isHidden: true })
        .where(eq(schema.projectTranslationKeys.id, file.keyIds.old!));
      await seedTranslations(project, FRENCH, {
        title: approved("Votre panier"),
        pay: needsReview("Payer maintenant avec votre carte enregistrée"),
      });
      // A hidden string does not count when it is translated either.
      await seedTranslations(project, GERMAN, {
        help: approved("Brauchen Sie Hilfe?"),
        old: approved("Dieser lange Text ist ausgeblendet"),
      });

      await openOverview(page, project);
      // 2, 6 and 3 words. Fixed numbers too, so the database reader cannot hide a mistake.
      expect(await expectRowMatchesDatabase(page, project, FRENCH)).toEqual({
        words: 11,
        translated: 72,
        approved: 18,
      });
      expect(await expectRowMatchesDatabase(page, project, GERMAN)).toEqual({
        words: 11,
        translated: 27,
        approved: 27,
      });

      await toggleTargetLocale(page, project, JAPANESE);
      await waitForLocalesSaved(page);
      await openOverview(page, project);
      await expectLanguageRow(page, JAPANESE, {
        translated: 0,
        approved: 0,
        status: uiText(languagesMessages.statusNotStarted),
      });
      await expectRowMatchesDatabase(page, project, FRENCH);
      await expectRowMatchesDatabase(page, project, GERMAN);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.overview.share
  it(
    "does not show 100% while one short string of a large file is left",
    async () => {
      const { page, project } = await signInWithProject();
      // The last word is under 0.005% of the file, so plain rounding would make this 100%.
      const longText = Array.from({ length: 201 }, () => "word").join(" ");
      await seedSourceFile(project, SOURCE_PATH, [
        ...Array.from({ length: 100 }, (_, index) => ({
          key: `long.${index + 1}`,
          sourceText: longText,
          text: "mot",
          status: "approved" as const,
        })),
        { key: "save", sourceText: "Save" },
        // No words to count, but still a string to translate.
        { key: "total", sourceText: "{total}" },
      ]);

      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyTitle);
      expect(await expectRowMatchesDatabase(page, project, FRENCH)).toEqual({
        words: 20_101,
        translated: 99,
        approved: 99,
      });
      await expectLanguageRow(page, FRENCH, {
        translated: 99,
        approved: 99,
        status: uiText(languagesMessages.statusWordsLeft, { count: 1 }),
      });

      await seedTranslations(project, FRENCH, { save: approved("Enregistrer") });
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyTitle);
      await expectLanguageRow(page, FRENCH, {
        translated: 99,
        approved: 99,
        status: uiText(languagesMessages.statusStringsLeft, { count: 1 }),
      });

      await seedTranslations(project, FRENCH, { total: approved("{total}") });
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.allCaughtUp);
      await expectLanguageRow(page, FRENCH, { translated: 100, approved: 100 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.overview.start
  it(
    "translates only the selected languages and shows their progress when the job ends",
    async () => {
      const { page, project } = await signInWithProject([FRENCH, GERMAN, JAPANESE]);
      const { projectId } = project;
      const source = { title: "Your basket", pay: "Pay now" };
      await uploadSources(page, project, [
        {
          name: "checkout.json",
          content: `${JSON.stringify(source, null, 2)}\n`,
          keys: Object.keys(source),
        },
      ]);

      await openOverview(page, project);
      await overviewButton(page, focusMessages.chooseLanguages).click({ timeout: UI_TIMEOUT_MS });
      const translateSelected = overviewButton(page, languagesMessages.translateSelected);
      expect(await translateSelected.isDisabled()).toBe(true);
      for (const locale of [FRENCH, GERMAN]) {
        await page
          .getByRole("checkbox", {
            name: uiText(languagesMessages.selectLanguage, { language: languageName(locale) }),
            exact: true,
          })
          .click();
      }
      await translateSelected.click();
      const dialog = page.getByRole("dialog", {
        name: uiText(panelsMessages.translateTitleMany, { count: 2 }),
      });
      await dialog
        .getByRole("button", { name: uiText(panelsMessages.startTranslation), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, panelsMessages.translationStarted, { count: 1 });

      await vi.waitFor(async () => {
        expect(await readAiJobs(projectId)).toEqual([
          { status: "succeeded", targetLocales: [GERMAN, FRENCH] },
        ]);
      }, BACKGROUND_WORK);
      for (const locale of [FRENCH, GERMAN]) {
        expect(await readTranslations(projectId, locale)).toEqual({
          title: needsReview(`[${locale}] ${source.title}`),
          pay: needsReview(`[${locale}] ${source.pay}`),
        });
      }
      expect(await readTranslations(projectId, JAPANESE)).toEqual({});

      // Without a reload: the open page follows the job.
      for (const locale of [FRENCH, GERMAN]) {
        await expectLanguageRow(
          page,
          locale,
          {
            translated: 100,
            approved: 0,
            status: uiText(languagesMessages.statusNeedsReview),
          },
          BACKGROUND_WORK,
        );
        await expectRowMatchesDatabase(page, project, locale);
      }
      await expectLanguageRow(page, JAPANESE, {
        translated: 0,
        approved: 0,
        status: uiText(languagesMessages.statusNotStarted),
      });
    },
    AI_TEST_TIMEOUT_MS,
  );

  // @journey project.overview.find
  it(
    "filters languages by status, searches for one and sorts by progress",
    async () => {
      const SPANISH = "es-ES";
      const untouched = ["it-IT", JAPANESE, "ko-KR", "pt-BR"];
      // The search field shows from seven languages, and a page of the table has eight.
      const { page, project } = await signInWithProject([FRENCH, GERMAN, SPANISH, ...untouched]);
      await seedSourceFile(project, SOURCE_PATH, [
        { key: "title", sourceText: "Your basket" },
        { key: "pay", sourceText: "Pay now" },
      ]);
      await seedTranslations(project, FRENCH, {
        title: approved("Votre panier"),
        pay: approved("Payer maintenant"),
      });
      await seedTranslations(project, GERMAN, {
        title: needsReview("Ihr Warenkorb"),
        pay: needsReview("Jetzt bezahlen"),
      });
      await seedTranslations(project, SPANISH, { title: approved("Tu cesta") });
      const names = (locales: readonly string[]) => locales.map(languageName);
      const expectOrder = (locales: readonly string[]) =>
        vi.waitFor(async () => {
          expect(await readLanguageOrder(page)).toEqual(names(locales));
        }, SAVED);
      const byName = (locales: readonly string[]) =>
        locales.toSorted((a, b) => languageName(a).localeCompare(languageName(b)));

      await openOverview(page, project);
      const all = byName([FRENCH, GERMAN, SPANISH, ...untouched]);
      await expectOrder(all);

      const chooseFrom = async (current: MessageDescriptor, option: MessageDescriptor) => {
        await overviewButton(page, current).click({ timeout: UI_TIMEOUT_MS });
        // A filter's name ends with how many languages it has.
        await page.getByRole("menuitemradio", { name: uiPattern(option) }).click();
      };
      await chooseFrom(languagesMessages.filter, languagesMessages.statusNeedsReview);
      await expectOrder([GERMAN]);
      await chooseFrom(languagesMessages.statusNeedsReview, languagesMessages.statusApproved);
      await expectOrder([FRENCH]);
      await chooseFrom(languagesMessages.statusApproved, languagesMessages.statusNotStarted);
      await expectOrder(byName(untouched));
      await overviewButton(page, languagesMessages.removeStatusFilter).click();
      await expectOrder(all);

      const search = page.getByRole("searchbox", {
        name: uiText(languagesMessages.searchPlaceholder),
        exact: true,
      });
      await search.fill(languageName(SPANISH));
      await expectOrder([SPANISH]);
      await search.fill(JAPANESE);
      await expectOrder([JAPANESE]);
      await search.fill("");
      await expectOrder(all);

      // Languages that are equally far stay in order of their names.
      const translated = languagesTable(page)
        .getByRole("columnheader", { name: uiPrefix(uiText(languagesMessages.columnTranslated)) })
        .getByRole("button")
        .first();
      await translated.click();
      await expectOrder([...byName([FRENCH, GERMAN]), SPANISH, ...byName(untouched)]);
      await translated.click();
      await expectOrder([...byName(untouched), SPANISH, ...byName([FRENCH, GERMAN])]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.overview
  it(
    "shows a failed job under what needs attention and opens that job",
    async () => {
      const { page, project } = await signInWithProject();
      const file = await seedSourceFile(project, SOURCE_PATH, [
        { key: "title", sourceText: "Your basket" },
      ]);
      const title = "Translate the checkout";
      const [failedJobId] = await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds: Object.values(file.keyIds),
        steps: [{ kind: "agent", status: "failed", title }],
      });

      await openOverview(page, project);
      await expectNextStep(page, focusMessages.needsAttention);
      await expectLanguageRow(page, FRENCH, {
        translated: 0,
        approved: 0,
        status: uiText(languagesMessages.statusFailed),
      });
      await page
        .getByRole("region", { name: uiText(focusMessages.needsAttention), exact: true })
        .getByRole("listitem")
        .filter({ hasText: uiText(focusMessages.jobFailedTitle, { name: title }) })
        .getByRole("button", { name: uiText(focusMessages.inspectJob), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await overviewButton(page, panelsMessages.viewFullJob).click({ timeout: UI_TIMEOUT_MS });
      await page.getByTestId("page-job-detail").waitFor({
        state: "visible",
        timeout: PAGE_TIMEOUT_MS,
      });
      expect(new URL(page.url()).pathname.endsWith(jobPath(project, failedJobId!))).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.overview.branch
  it(
    "shows the numbers of the selected branch",
    async () => {
      const branch = "release-checkout";
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      await seedSourceFile(project, SOURCE_PATH, [
        { key: "title", sourceText: "Your basket", text: "Votre panier", status: "approved" },
        { key: "pay", sourceText: "Pay now with your saved card" },
      ]);
      await createBranch(page, project, branch);
      const keys = schema.projectTranslationKeys;
      const [branchKey] = await db
        .select({ id: keys.id })
        .from(keys)
        .where(
          and(eq(keys.projectId, projectId), eq(keys.branchName, branch), eq(keys.key, "pay")),
        );
      await db.insert(schema.projectTranslations).values({
        organizationId: project.organizationId,
        projectId,
        translationKeyId: branchKey!.id,
        targetLocale: FRENCH,
        ...needsReview("Payer maintenant avec votre carte enregistrée"),
      });

      await openOverview(page, project);
      expect(await expectRowMatchesDatabase(page, project, FRENCH)).toEqual({
        words: 8,
        translated: 25,
        approved: 25,
      });

      await openOverview(page, project, branch);
      // The branch's words are counted when the page first asks for them.
      await expectLanguageRow(page, FRENCH, { translated: 100, approved: 25 });
      expect(await expectRowMatchesDatabase(page, project, FRENCH, branch)).toEqual({
        words: 8,
        translated: 100,
        approved: 25,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.overview.translator
  it(
    "does not offer a translator actions they cannot use",
    async () => {
      const { page, identity, project } = await signInWithProject([FRENCH, GERMAN]);
      await signInMember(page, identity, "translator");
      await openEmptyOverview(page, project);
      await expectNextStep(page, focusMessages.notSetUpTitle);
      await expectNoOverviewButtons(
        page,
        focusMessages.uploadFiles,
        focusMessages.connectRepository,
        focusMessages.addLanguages,
      );

      await seedSourceFile(project, SOURCE_PATH, [{ key: "title", sourceText: "Your basket" }]);
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyTitle);
      await expectLanguageRow(page, FRENCH, { translated: 0, approved: 0 });
      await expectNoOverviewButtons(
        page,
        headerMessages.createJob,
        focusMessages.translateChanges,
        focusMessages.chooseLanguages,
        languagesMessages.translate,
      );
      // They can still read the strings of a language.
      await languageRow(page, FRENCH)
        .getByRole("button", { name: uiText(languagesMessages.viewStrings), exact: true })
        .waitFor({ state: "visible" });

      await seedTranslations(project, FRENCH, { title: needsReview("Votre panier") });
      await seedTranslations(project, GERMAN, { title: needsReview("Ihr Warenkorb") });
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyForReviewTitle);
      await expectNoOverviewButtons(
        page,
        headerMessages.createJob,
        focusMessages.reviewInEditor,
        languagesMessages.review,
      );
    },
    TEST_TIMEOUT_MS,
  );
});
