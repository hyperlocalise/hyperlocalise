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
 * Adding a language to a project that is already translated: it starts at 0%, is translated from
 * the strings that exist, and leaves the other languages as they are.
 *
 * The Files page has no progress per language, so 0% is checked on the overview and in the
 * editor's files panel. `project-languages.e2e.ts` covers removing a language.
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { projectLocalePickerMessages as pickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-locale-picker.messages";
import { projectOverviewFocusMessages as focusMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-focus.messages";
import { projectOverviewLanguagesMessages as languagesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-languages.messages";
import { projectOverviewPanelsMessages as panelsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-panels.messages";
import { createTranslationJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/create-translation-job-dialog.messages";
import { downloadTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectFilesTreeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-tree.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { shareProjectWithPerson } from "../helpers/access-fixture";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import { openAllFiles } from "../helpers/all-files-editor";
import {
  editorRow,
  filesPanelRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  QUEUE_PATH,
  readTranslations,
  SAVED,
  seedTranslations,
  showFilesPanel,
  signInMember,
  type SeededFile,
} from "../helpers/content-editor-fixture";
import {
  expectEditorFlags,
  scanForMisspellings,
  seedDictionary,
} from "../helpers/dictionary-fixture";
import { bulkApprove, tickAllLoaded } from "../helpers/editor-actions";
import {
  openEditorTool,
  seedEditorMemory,
  tmMatch,
  toolPanel,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  findGuideline,
  openKnowledge,
  provisionGuidelineWorld,
  translationUses,
  uploadGuideline,
  waitUntilIndexed,
} from "../helpers/guideline-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { expectToast, uploadSources } from "../helpers/job-page-fixture";
import {
  createTeam,
  readMemoryEntries,
  seedMemoryEntries,
  setProjectTeam,
} from "../helpers/library-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import {
  chooseFileAction,
  downloadApprovedTranslations,
  fileRowStatus,
  openFilesPage,
  openTranslateDialog,
  submitTranslateDialog,
} from "../helpers/project-files";
import {
  addTargetLocale,
  openLocaleSettings,
  readTargetLocales,
  saveLocalesButton,
  targetLocaleButton,
} from "../helpers/project-locales";
import {
  expectLanguageRow,
  expectNextStep,
  languageName,
  openOverview,
  overviewButton,
} from "../helpers/project-overview";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { propertyField, toggleProperties } from "../helpers/property-menu";
import { uiText } from "../helpers/ui-text";
import { downloadZip, parseJsonFiles } from "../helpers/zip-download";

/** Uploads, AI jobs and QA scans all wait for background work. */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const SOURCE = "en-US";
const FRENCH = "fr-FR";
const CANADIAN_FRENCH = "fr-CA";
const GERMAN = "de-DE";
const JAPANESE = "ja-JP";
const CART = "cart.json";
const FOOTER = "footer.json";

type Strings = Record<string, string>;

const approved = (text: string) => ({ text, status: "approved" as const });
const needsReview = (text: string) => ({ text, status: "needs_review" as const });
/** A text no other test has, because the AI mock is asked for its requests by text. */
const unique = (text: string) => `${text} ${randomUUID().slice(0, 8)} now`;
/** What the AI mock answers for a text. */
const fromAi = (locale: string, text: string) => `[${locale}] ${text}`;
const mapTexts = <T>(strings: Strings, map: (text: string) => T) =>
  Object.fromEntries(Object.entries(strings).map(([key, text]) => [key, map(text)]));

const sourceFile = (name: string, strings: Strings) => ({
  name,
  content: `${JSON.stringify(strings, null, 2)}\n`,
  keys: Object.keys(strings),
});

/** The project's AI jobs: their status and languages. */
async function readAiJobs(projectId: string) {
  const jobs = await db
    .select({ status: schema.jobs.status, inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.projectId, projectId), eq(schema.jobs.kind, "translation")));
  return jobs.map(({ status, inputPayload }) => ({
    status,
    targetLocales: (inputPayload as { targetLocales?: string[] }).targetLocales,
  }));
}

/** Waits until each file in the open editor's files panel says this below its name. */
async function expectFilesPanelStatus(page: Page, sourcePaths: string[], status: string) {
  for (const sourcePath of sourcePaths) {
    await showFilesPanel(page, sourcePath);
    await fileRowStatus(filesPanelRow(page, sourcePath))
      .filter({ hasText: status })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  }
}

/** Approves every string of the list open in the editor, and waits until all are saved. */
async function approveAll(
  page: Page,
  projectId: string,
  locale: string,
  expected: Record<string, ReturnType<typeof approved>>,
) {
  await tickAllLoaded(page);
  await bulkApprove(
    page,
    uiText(projectFileCatWorkspaceMessages.bulkApproveDone, {
      approved: Object.keys(expected).length,
    }),
  );
  await vi.waitFor(async () => {
    expect(await readTranslations(projectId, locale)).toEqual(expected);
  }, SAVED);
}

/** Types a language on the open locale settings and chooses Add. */
async function typeTargetLocale(page: Page, locale: string) {
  const input = page.getByPlaceholder(uiText(pickerMessages.otherTargetLocalePlaceholder));
  if (!(await input.isVisible())) {
    await page
      .getByRole("button", { name: uiText(pickerMessages.addOtherTargetLocale), exact: true })
      .click({ timeout: UI_TIMEOUT_MS });
  }
  await input.fill(locale);
  await page.getByRole("button", { name: uiText(pickerMessages.add), exact: true }).click();
}

/** Reads a file's strings in one language from go-svc, as the editor does. */
function readQueue(
  authorization: string,
  project: NativeProjectFixture,
  file: SeededFile,
  targetLocale: string,
) {
  const query = new URLSearchParams({ sourcePath: file.sourcePath, targetLocale });
  return orgRequest(
    authorization,
    project.organizationSlug,
    "GET",
    `/projects/${project.projectId}${QUEUE_PATH}?${query}`,
  );
}

/** Saves a translation of the file's `title` through go-svc, as the editor does. */
function saveTitle(
  authorization: string,
  project: NativeProjectFixture,
  file: SeededFile,
  targetLocale: string,
  text: string,
) {
  return orgRequest(
    authorization,
    project.organizationSlug,
    "POST",
    `/projects/${project.projectId}/files/detail/cat/translations`,
    {
      sourcePath: file.sourcePath,
      targetLocale,
      externalStringId: file.keyIds.title,
      text,
    },
  );
}

const FORBIDDEN = { status: 403, body: { error: "forbidden" } };

describe("adding a language to a translated project", () => {
  useE2eBrowser();

  let page: Page;
  let admin: EmulatorIdentity;

  beforeEach(async () => {
    page = getE2ePage();
    await page.context().clearCookies();
    admin = await loginAsAdmin(page);
  }, TEST_TIMEOUT_MS);

  /** Signs a person in instead of the admin, and returns their go-svc `Authorization` header. */
  async function signInAs(identity: EmulatorIdentity) {
    await page.context().clearCookies();
    await loginAsIdentity(page, identity);
    return openMembersPage(page, identity);
  }

  // @journey project.add
  it(
    "starts Japanese at 0%, translates only Japanese, and downloads it alone and with French",
    async () => {
      const project = await provisionNativeProjectFixture(admin, "Add language E2E", {
        targetLocales: [FRENCH],
      });
      const { projectId } = project;
      const cart = { title: unique("Your cart"), pay: unique("Pay for the order") };
      const footer = { help: unique("Ask for help"), terms: unique("Read the terms") };
      const source = { ...cart, ...footer };
      await uploadSources(page, project, [sourceFile(CART, cart), sourceFile(FOOTER, footer)]);
      const french = {
        title: approved("Votre panier"),
        pay: approved("Payer la commande"),
        help: approved("Demander de l'aide"),
        terms: approved("Lire les conditions"),
      };
      await seedTranslations(project, FRENCH, french);
      const expectLanguages = async (
        japanese: Record<string, { text: string; status: string }>,
      ) => {
        expect(await readTranslations(projectId, JAPANESE)).toEqual(japanese);
        expect(await readTranslations(projectId, FRENCH)).toEqual(french);
      };

      await addTargetLocale(page, project, JAPANESE);
      await expectLanguages({});

      // The Files page offers the new language next to French.
      await openFilesPage(page, project, CART);
      await chooseFileAction(page, CART, projectFileTreeContextMenuMessages.download);
      const downloadDialog = page.getByRole("dialog", {
        name: uiText(downloadTranslationsDialogMessages.title),
      });
      await propertyField(
        downloadDialog,
        uiText(downloadTranslationsDialogMessages.targetLocaleLabel),
      ).click({ timeout: UI_TIMEOUT_MS });
      for (const locale of [FRENCH, JAPANESE]) {
        await page
          .getByRole("option")
          .filter({ hasText: locale })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }

      await openContentEditor(page, project, CART, undefined, JAPANESE);
      await expectFilesPanelStatus(
        page,
        [CART, FOOTER],
        uiText(projectFilesTreeMessages.stringsLeft, { count: 2 }),
      );
      await openContentEditor(page, project, CART);
      await expectFilesPanelStatus(page, [CART, FOOTER], uiText(projectFilesTreeMessages.approved));

      const expectFrenchRow = () =>
        expectLanguageRow(page, FRENCH, {
          translated: 100,
          approved: 100,
          status: uiText(languagesMessages.statusApproved),
        });
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyTitle);
      await expectLanguageRow(page, JAPANESE, {
        translated: 0,
        approved: 0,
        status: uiText(languagesMessages.statusNotStarted),
      });
      await expectFrenchRow();

      // One job for each file.
      await overviewButton(page, focusMessages.translateChanges).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("dialog", {
          name: uiText(panelsMessages.translateTitleOne, { language: languageName(JAPANESE) }),
          exact: true,
        })
        .getByRole("button", { name: uiText(panelsMessages.startTranslation), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await expectToast(page, uiText(panelsMessages.translationStarted, { count: 2 }));
      const japaneseJob = { status: "succeeded", targetLocales: [JAPANESE] };
      await vi.waitFor(async () => {
        expect(await readAiJobs(projectId)).toEqual([japaneseJob, japaneseJob]);
      }, BACKGROUND_WORK);

      await expectLanguages(mapTexts(source, (text) => needsReview(fromAi(JAPANESE, text))));
      for (const text of Object.values(source)) {
        expect(await aiRequestsWithText(text, JAPANESE), text).not.toEqual([]);
        expect(await aiRequestsWithText(text, FRENCH), text).toEqual([]);
      }

      await openOverview(page, project);
      await expectLanguageRow(page, JAPANESE, {
        translated: 100,
        approved: 0,
        status: uiText(languagesMessages.statusNeedsReview),
      });
      await expectFrenchRow();

      const japanese = mapTexts(source, (text) => approved(fromAi(JAPANESE, text)));
      await openAllFiles(page, project, { locale: JAPANESE });
      await approveAll(page, projectId, JAPANESE, japanese);
      await expectLanguages(japanese);
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.allCaughtUp);

      const inJapanese = (strings: Strings) => mapTexts(strings, (text) => fromAi(JAPANESE, text));
      await openFilesPage(page, project, CART);
      const alone = await downloadApprovedTranslations(page, CART, JAPANESE);
      expect(JSON.parse(alone.content.toString("utf8"))).toEqual(inJapanese(cart));
      const { files } = await downloadZip(page, project, {
        sourcePaths: [CART, FOOTER],
        approvedOnly: true,
      });
      expect(parseJsonFiles(files)).toEqual({
        [`${FRENCH}/${CART}`]: { title: french.title.text, pay: french.pay.text },
        [`${FRENCH}/${FOOTER}`]: { help: french.help.text, terms: french.terms.text },
        [`${JAPANESE}/${CART}`]: inJapanese(cart),
        [`${JAPANESE}/${FOOTER}`]: inJapanese(footer),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.add.variant
  it(
    "gives Canadian French its own translations, downloads and memory matches beside French",
    async () => {
      const project = await provisionNativeProjectFixture(admin, "Regional variant E2E", {
        targetLocales: [FRENCH],
      });
      const { projectId } = project;
      const source = { save: "Save the cart", open: "Open the cart" };
      await uploadSources(page, project, [sourceFile(CART, source)]);
      const french = {
        save: approved("Enregistrer le panier"),
        open: approved("Ouvrir le panier"),
      };
      await seedTranslations(project, FRENCH, french);
      // The memory has both texts in French, and only one in Canadian French.
      const memory = await seedEditorMemory(project, {
        [source.save]: french.save.text,
        [source.open]: french.open.text,
      });
      const canadianSave = "Sauvegarder le panier";
      await seedMemoryEntries(memory.id, { [source.save]: canadianSave }, CANADIAN_FRENCH);
      const memoryBefore = await readMemoryEntries(memory.id);

      await addTargetLocale(page, project, CANADIAN_FRENCH);
      expect(await readTranslations(projectId, CANADIAN_FRENCH)).toEqual({});

      await openContentEditor(page, project, CART);
      await openRow(editorRow(page, source.open));
      await openEditorTool(page, "tm");
      await waitForTmMatch(page, french.open.text);

      await openContentEditor(page, project, CART, undefined, CANADIAN_FRENCH);
      await openRow(editorRow(page, source.save));
      await openEditorTool(page, "tm");
      await waitForTmMatch(page, canadianSave);
      expect(await tmMatch(page, french.save.text).count()).toBe(0);
      // A French match is not offered for Canadian French, not even as a weaker one.
      await openRow(editorRow(page, source.open));
      await toolPanel(page, "tm")
        .getByText(uiText(contentEditorSideBySidePanelMessages.noTmMatches), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await tmMatch(page, french.open.text).count()).toBe(0);

      const dialog = await openTranslateDialog(page, project, CART);
      await toggleProperties(
        dialog,
        uiText(createTranslationJobDialogMessages.targetLocalesLabel),
        [FRENCH],
      );
      await submitTranslateDialog(dialog);
      await vi.waitFor(async () => {
        expect(await readAiJobs(projectId)).toEqual([
          { status: "succeeded", targetLocales: [CANADIAN_FRENCH] },
        ]);
      }, BACKGROUND_WORK);
      const canadian = { save: canadianSave, open: fromAi(CANADIAN_FRENCH, source.open) };
      expect(await readTranslations(projectId, CANADIAN_FRENCH)).toEqual(
        mapTexts(canadian, needsReview),
      );
      expect(await readTranslations(projectId, FRENCH)).toEqual(french);

      await openContentEditor(page, project, CART, undefined, CANADIAN_FRENCH);
      await approveAll(page, projectId, CANADIAN_FRENCH, mapTexts(canadian, approved));
      expect(await readTranslations(projectId, FRENCH)).toEqual(french);
      expect(await readMemoryEntries(memory.id)).toEqual(memoryBefore);

      await openFilesPage(page, project, CART);
      const canadianFile = await downloadApprovedTranslations(page, CART, CANADIAN_FRENCH);
      expect(JSON.parse(canadianFile.content.toString("utf8"))).toEqual(canadian);
      const frenchFile = await downloadApprovedTranslations(page, CART, FRENCH);
      expect(JSON.parse(frenchFile.content.toString("utf8"))).toEqual({
        save: french.save.text,
        open: french.open.text,
      });
    },
    TEST_TIMEOUT_MS,
  );

  describe("access", () => {
    const TITLE = { key: "title", sourceText: "Your cart" };
    const FRENCH_TITLE = { title: approved("Votre panier") };

    const provisionFrenchProject = () =>
      provisionEditorFixture(admin, [{ ...TITLE, ...FRENCH_TITLE.title }], {
        targetLocales: [FRENCH],
      });

    // @journey project.add.access
    it(
      "opens Japanese to a share for every language, and not to one for French",
      async () => {
        const authorization = await openMembersPage(page, admin);
        const { project, file } = await provisionFrenchProject();
        // Owned by a team neither person is in, so the share is their only way in.
        const teamId = await createTeam(
          project.organizationId,
          `E2E Owner Team ${randomUUID().slice(0, 8)}`,
        );
        await setProjectTeam(project.projectId, teamId);
        const share = async (locales: string[]) => {
          const person = await provisionWorkspaceMember(admin, "reviewer");
          await shareProjectWithPerson(authorization, project.organizationSlug, {
            projectId: project.projectId,
            workosUserId: person.workosUserId,
            role: "reviewer",
            locales,
          });
          return person;
        };
        const frenchOnly = await share([FRENCH]);
        const everyLanguage = await share([]);

        await addTargetLocale(page, project, JAPANESE);

        const limited = await signInAs(frenchOnly);
        expect((await readQueue(limited, project, file, FRENCH)).status).toBe(200);
        expect(await readQueue(limited, project, file, JAPANESE)).toMatchObject(FORBIDDEN);
        expect(await saveTitle(limited, project, file, JAPANESE, "カート")).toMatchObject(
          FORBIDDEN,
        );
        expect(await readTranslations(project.projectId, JAPANESE)).toEqual({});

        const open = await signInAs(everyLanguage);
        await openContentEditor(page, project, file.sourcePath, undefined, JAPANESE);
        await editorRow(page, TITLE.sourceText).waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        const saved = await saveTitle(open, project, file, JAPANESE, "カート");
        expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(300);
        expect(await readTranslations(project.projectId, JAPANESE)).toMatchObject({
          title: { text: "カート" },
        });
        expect(await readTranslations(project.projectId, FRENCH)).toEqual(FRENCH_TITLE);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey project.add.access
    it(
      "keeps Japanese closed to an owning team limited to French until the team has every language",
      async () => {
        const adminAuthorization = await openMembersPage(page, admin);
        const { project, file } = await provisionFrenchProject();
        const limitTeam = async (locales: string[]) => {
          const response = await orgRequest(
            adminAuthorization,
            project.organizationSlug,
            "PUT",
            `/projects/${project.projectId}/owning-team-locales`,
            { locales },
          );
          expect(response.status, JSON.stringify(response.body)).toBe(200);
        };
        await limitTeam([FRENCH]);
        await addTargetLocale(page, project, JAPANESE);

        const { identity } = await signInMember(page, admin, "reviewer");
        const authorization = await openMembersPage(page, identity);
        expect((await readQueue(authorization, project, file, FRENCH)).status).toBe(200);
        expect(await readQueue(authorization, project, file, JAPANESE)).toMatchObject(FORBIDDEN);
        expect(await saveTitle(authorization, project, file, JAPANESE, "カート")).toMatchObject(
          FORBIDDEN,
        );
        expect(await readTranslations(project.projectId, JAPANESE)).toEqual({});

        await limitTeam([]);
        await vi.waitFor(async () => {
          expect((await readQueue(authorization, project, file, JAPANESE)).status).toBe(200);
        }, SAVED);
        const saved = await saveTitle(authorization, project, file, JAPANESE, "カート");
        expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(300);
        expect(await readTranslations(project.projectId, JAPANESE)).toMatchObject({
          title: { text: "カート" },
        });
        expect(await readTranslations(project.projectId, FRENCH)).toEqual(FRENCH_TITLE);
      },
      TEST_TIMEOUT_MS,
    );
  });

  // @journey project.add.libraries
  it(
    "does not use a French guideline for Japanese",
    async () => {
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const id = await uploadGuideline(auth, world, { isGlobal: true, locales: [FRENCH] });
      await waitUntilIndexed(id, world.content);

      await addTargetLocale(page, world.projectA, JAPANESE);

      expect(await findGuideline(world)).toMatchObject({ isGlobal: true, locales: [FRENCH] });
      expect(await translationUses(world, world.projectA, id, FRENCH)).toBe(true);
      expect(await translationUses(world, world.projectA, id, JAPANESE)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.add.libraries
  it(
    // German, because there is no spelling check for Japanese.
    "does not accept the words of a French dictionary in German",
    async () => {
      // Invented names. The dictionary never has `Vexqil`, so a check that did not run shows.
      const word = "Zorblax";
      const control = "Vexqil";
      const string = { key: "open", sourceText: "Open the product to continue." };
      const french = { open: needsReview(`Ouvrez ${word} et ${control}.`) };
      const { project, file } = await provisionEditorFixture(
        admin,
        [{ ...string, ...french.open }],
        { targetLocales: [FRENCH] },
      );
      await seedDictionary(project.organizationId, {
        words: [{ locale: FRENCH, word }],
        projects: [project],
      });

      await addTargetLocale(page, project, GERMAN);
      const german = { open: needsReview(`Öffnen Sie ${word} und ${control}.`) };
      await seedTranslations(project, GERMAN, german);

      const editor = { project, sourcePath: file.sourcePath, sourceText: string.sourceText };
      await expectEditorFlags(page, { ...editor, locale: FRENCH }, [control]);
      await expectEditorFlags(page, { ...editor, locale: GERMAN }, [word, control]);
      expect(await scanForMisspellings(page, project)).toEqual([
        `open ${GERMAN} ${control}`,
        `open ${GERMAN} ${word}`,
        `open ${FRENCH} ${control}`,
      ]);
      expect(await readTranslations(project.projectId, FRENCH)).toEqual(french);
      expect(await readTranslations(project.projectId, GERMAN)).toEqual(german);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.add.refused
  it(
    "adds neither the source language nor a language the project already has",
    async () => {
      const authorization = await openMembersPage(page, admin);
      const french = { title: approved("Votre panier") };
      const { project } = await provisionEditorFixture(
        admin,
        [{ key: "title", sourceText: "Your cart", ...french.title }],
        { targetLocales: [FRENCH] },
      );
      const { projectId } = project;

      await openLocaleSettings(page, project);
      const frenchButton = targetLocaleButton(page, FRENCH);
      await frenchButton.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await targetLocaleButton(page, SOURCE).count()).toBe(0);
      await typeTargetLocale(page, SOURCE);
      await page
        .getByRole("alert")
        .filter({ hasText: uiText(pickerMessages.targetMatchesSource) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // HL-1974: this took French out of the project's languages.
      await typeTargetLocale(page, FRENCH);
      await page
        .getByPlaceholder(uiText(pickerMessages.otherTargetLocalePlaceholder))
        .waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await frenchButton.getAttribute("aria-pressed")).toBe("true");
      expect(await saveLocalesButton(page).isDisabled()).toBe(true);

      const patchLocales = (targetLocales: string[]) =>
        orgRequest(authorization, project.organizationSlug, "PATCH", `/projects/${projectId}`, {
          targetLocales,
        });
      expect(await patchLocales([FRENCH, SOURCE])).toMatchObject({
        status: 400,
        body: { error: "source_in_targets" },
      });
      expect(await readTargetLocales(projectId)).toEqual([FRENCH]);
      const twice = await patchLocales([FRENCH, "fr-fr"]);
      expect(twice.status, JSON.stringify(twice.body)).toBe(200);
      expect(await readTargetLocales(projectId)).toEqual([FRENCH]);
      expect(await readTranslations(projectId, FRENCH)).toEqual(french);
    },
    TEST_TIMEOUT_MS,
  );
});
