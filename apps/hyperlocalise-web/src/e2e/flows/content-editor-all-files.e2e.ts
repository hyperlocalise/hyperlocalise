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
import { randomUUID } from "node:crypto";

import { inArray } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorAdvancedFilterMessages } from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { contentEditorHeaderPickersMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/content-editor-header-pickers.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { contentEditorQueueFilterCategoryMessages as categoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { selectionResult } from "../helpers/done-mark";
import { contentEditorImportDialogMessages } from "../../packages/content-editor/importing-and-exporting/import-dialog.messages";
import { contentEditorQueuePanelMessages as queueMessages } from "@/components/content-editor/shared/content-editor.messages";
import { sideBySideMessages } from "../../packages/content-editor/editing-side-by-side/side-by-side.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { contentEditorOutsideTaskMessages } from "../../packages/strings/describing-strings/outside-task-badge.messages";
import { projectFileTreeContextMenuMessages } from "@/packages/files/browsing-files/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  openAllFiles,
  readAllFilesPage,
  readTranslationsByFile,
  type AllFilesPage,
  type FileTranslations,
} from "../helpers/all-files-editor";
import { editTargets, exportXliff, importXliff } from "../helpers/bilingual-files";
import {
  approveButton,
  approveTranslation,
  chooseFilesPanelAction,
  editorRow,
  filterQueue,
  mergeIdenticalStrings,
  openContentEditor,
  openRow,
  rowTextBox,
  saveDraft,
  SAVE_PATH,
  SAVED,
  scrollGridToBottom,
  scrollUntilNextPage,
  seedSourceFile,
  seedStringsTask,
  showFilesPanel,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { markdownDocument } from "../helpers/document-fixture";
import {
  bulkApprove,
  expectQueueRows,
  filterByTag,
  leaveSelection,
  tickAllLoaded,
} from "../helpers/editor-actions";
import { provisionMultiFileFixture, type MultiFileSpec } from "../helpers/find-replace-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createBranch } from "../helpers/project-branches";
import { readFileHidden, uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
/** The editor's page of strings. */
const PAGE_SIZE = 50;

// In the order the list shows them. Seeded files are JSON.
const APP = "copy/app.json";
const MAIL = "copy/mail.json";
const SITE = "copy/site.json";
const GUIDE = "guide.md";

/** Signs in as a manager with a new French and German project of these files. */
async function provisionProject(files: readonly [MultiFileSpec, ...MultiFileSpec[]]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const manager = await loginWithRole(page, "localization_manager");
  const { project, files: seeded } = await provisionMultiFileFixture(manager, files);
  const keyIds = Object.fromEntries(seeded.map((file) => [file.sourcePath, file.keyIds]));
  return { page, manager, project, keyIds };
}

/** What the list holds, as `file: source text`, in order. */
function listed(queue: AllFilesPage) {
  return queue.segments.map(({ sourcePath, sourceText }) => `${sourcePath}: ${sourceText}`);
}

/** The translations of every file, with those named here changed. */
function withChanges(before: FileTranslations, changes: FileTranslations): FileTranslations {
  const after = { ...before };
  for (const [sourcePath, strings] of Object.entries(changes)) {
    after[sourcePath] = { ...after[sourcePath], ...strings };
  }
  return after;
}

/** Waits until the files hold exactly these translations. */
async function expectTranslations(
  project: NativeProjectFixture,
  expected: FileTranslations,
  options: { branch?: string; locale?: string } = {},
) {
  await vi.waitFor(async () => {
    expect(await readTranslationsByFile(project.projectId, Object.keys(expected), options)).toEqual(
      expected,
    );
  }, SAVED);
}

async function filterNeedsReview(page: Page) {
  await filterQueue(page, categoryMessages.status, uiText(filterNameMessages.filterNeedsReview));
}

/** Types in the list's search box, in place of what it holds. */
async function searchStrings(page: Page, text: string) {
  await page.getByLabel(uiText(queueMessages.searchAria)).fill(text);
}

async function switchLanguage(page: Page, locale: string) {
  await page.getByLabel(uiText(contentEditorHeaderPickersMessages.targetLocaleAriaLabel)).click();
  await page
    .getByRole("option")
    .filter({ hasText: formatLocaleDisplayName({ formatMessage: (m) => uiText(m) }, locale) })
    .first()
    .click();
}

/** The source texts of a bilingual XLIFF, by the file each one is listed under. */
function sourceTextsByFile(xliff: string) {
  const files = xliff.matchAll(/<file original="([^"]*)"[^>]*>([\s\S]*?)<\/file>/g);
  return Object.fromEntries(
    [...files].map(([, sourcePath, body]) => [
      sourcePath,
      [...body!.matchAll(/<source\b[^>]*>([^<]*)<\/source>/g)].map(([, text]) => text),
    ]),
  );
}

/** `count` strings that need review. */
function manyStrings(name: string, count: number): SeededString[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `${name.toLowerCase()}.${index + 1}`,
    sourceText: `${name} text ${index + 1}`,
    text: `Texte ${name} ${index + 1}`,
  }));
}

describe("the editor on every file of a project", () => {
  useE2eBrowser();

  // @journey editor.open.all
  it(
    "lists the strings of three files with their total, loads more past the first 50, and saves the last one in its Markdown file",
    async () => {
      const appStrings = manyStrings("App", 30);
      const siteStrings = manyStrings("Site", 25);
      const paragraphs = ["Read this first.", "Then open the app.", "Ask us for help."];
      const { page, project } = await provisionProject([
        { path: APP, strings: appStrings },
        { path: SITE, strings: siteStrings },
      ]);
      await uploadFileInBrowser(page, project, {
        name: GUIDE,
        mimeType: "text/markdown",
        content: markdownDocument(paragraphs),
      });
      const paths = [APP, SITE, GUIDE];
      const guideKey = await vi.waitFor(async () => {
        const file = await readTranslationsByFile(project.projectId, [GUIDE]);
        const keys = Object.keys(file[GUIDE]!);
        expect(keys).toHaveLength(paragraphs.length);
        return keys.at(-1)!;
      }, BACKGROUND_WORK);
      const before = await readTranslationsByFile(project.projectId, paths);

      const { firstPage } = await openAllFiles(page, project);
      const everyString = [
        ...appStrings.map(({ sourceText }) => `${APP}: ${sourceText}`),
        ...siteStrings.map(({ sourceText }) => `${SITE}: ${sourceText}`),
        ...paragraphs.map((text) => `${GUIDE}: ${text}`),
      ];
      const total = everyString.length;
      expect(listed(firstPage)).toEqual(everyString.slice(0, PAGE_SIZE));
      expect(firstPage.pagination?.totalCount).toBe(total);
      await page
        .getByText(uiText(sideBySideMessages.segmentPosition, { position: 1, total }), {
          exact: true,
        })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const nextRequest = await scrollUntilNextPage(page);
      const nextPage = await readAllFilesPage(await nextRequest.response());
      expect(listed(nextPage)).toEqual(everyString.slice(PAGE_SIZE));
      expect(nextPage.pagination).toMatchObject({ totalCount: total, hasMore: false });

      const lastRow = editorRow(page, paragraphs.at(-1)!);
      await vi.waitFor(
        async () => {
          await scrollGridToBottom(page);
          expect(await lastRow.isVisible()).toBe(true);
        },
        { timeout: UI_TIMEOUT_MS, interval: 250 },
      );
      expect(await lastRow.textContent()).toContain(GUIDE);
      await saveDraft(page, lastRow, "Demandez-nous de l'aide.");
      await expectTranslations(
        project,
        withChanges(before, {
          [GUIDE]: { [guideKey]: { text: "Demandez-nous de l'aide.", status: "draft" } },
        }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.open.all
  it(
    "saves and approves a string in its own file when another file has the same key",
    async () => {
      const { page, manager, project } = await provisionProject([
        {
          path: APP,
          strings: [
            { key: "title", sourceText: "Basket", text: "Panier" },
            { key: "body", sourceText: "Your items", text: "Vos articles" },
          ],
        },
        {
          path: SITE,
          strings: [
            { key: "title", sourceText: "Delivery", text: "Envoi" },
            { key: "body", sourceText: "Choose a date", text: "Choisissez une date" },
          ],
        },
      ]);
      await signInMember(page, manager, "reviewer");
      const before = await readTranslationsByFile(project.projectId, [APP, SITE]);

      await openAllFiles(page, project);
      const row = editorRow(page, "Delivery");
      expect(await row.textContent()).toContain(SITE);
      await saveDraft(page, row, "Livraison");
      await expectTranslations(
        project,
        withChanges(before, { [SITE]: { title: { text: "Livraison", status: "draft" } } }),
      );

      await approveTranslation(row);
      const approved = withChanges(before, {
        [SITE]: { title: { text: "Livraison", status: "approved" } },
      });
      await expectTranslations(project, approved);

      // The list shows each file its own text after a fresh read too.
      await openAllFiles(page, project);
      await editorRow(page, "Delivery")
        .filter({ hasText: "Livraison" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await editorRow(page, "Basket")
        .filter({ hasText: "Panier" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectTranslations(project, approved);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.open.all.together
  it(
    "narrows every file by Needs review, a tag and a search, and approves what is left in each",
    async () => {
      const { page, manager, project, keyIds } = await provisionProject([
        {
          path: APP,
          strings: [
            { key: "title", sourceText: "Winter sale", text: "Soldes hivernaux" },
            { key: "body", sourceText: "Winter coats", text: "Manteaux chauds" },
            {
              key: "footer",
              sourceText: "Contact us",
              text: "Contactez-nous",
              status: "approved",
            },
          ],
        },
        {
          path: MAIL,
          strings: [
            { key: "title", sourceText: "Winter gloves", text: "Gants chauds" },
            { key: "body", sourceText: "Winter hats" },
          ],
        },
        {
          path: SITE,
          strings: [
            { key: "title", sourceText: "Winter boots", text: "Bottes chaudes" },
            {
              key: "hero",
              sourceText: "Winter offers",
              text: "Offres hivernales",
              status: "approved",
            },
            { key: "note", sourceText: "Spring dresses", text: "Robes du printemps" },
          ],
        },
      ]);
      // Every string but Winter coats: without the tag filter it would be approved too.
      const { body: _untagged, ...taggedInApp } = keyIds[APP]!;
      await db
        .update(schema.projectTranslationKeys)
        .set({ tags: ["launch"] })
        .where(
          inArray(schema.projectTranslationKeys.id, [
            ...Object.values(taggedInApp),
            ...Object.values(keyIds[MAIL]!),
            ...Object.values(keyIds[SITE]!),
          ]),
        );
      await signInMember(page, manager, "reviewer");
      const before = await readTranslationsByFile(project.projectId, [APP, MAIL, SITE]);

      await openAllFiles(page, project);
      await filterNeedsReview(page);
      const needReview = [
        "Winter sale",
        "Winter coats",
        "Winter gloves",
        "Winter boots",
        "Spring dresses",
      ];
      await expectQueueRows(page, needReview);
      await filterByTag(page, "launch");
      const tagged = needReview.filter((text) => text !== "Winter coats");
      await expectQueueRows(page, tagged);
      await searchStrings(page, "Winter");
      const wanted = tagged.filter((text) => text.startsWith("Winter"));
      await expectQueueRows(page, wanted);

      await tickAllLoaded(page);
      await bulkApprove(
        page,
        uiText(projectFileCatWorkspaceMessages.bulkApproveDone, { approved: wanted.length }),
      );
      await expectTranslations(
        project,
        withChanges(before, {
          [APP]: { title: { text: "Soldes hivernaux", status: "approved" } },
          [MAIL]: { title: { text: "Gants chauds", status: "approved" } },
          [SITE]: { title: { text: "Bottes chaudes", status: "approved" } },
        }),
      );

      // With the search cleared, the tag still leaves only the string not approved.
      await leaveSelection(page);
      await searchStrings(page, "");
      await expectQueueRows(page, ["Spring dresses"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.open.all
  it(
    "downloads the filtered strings under their files, and imports a correction into the right one",
    async () => {
      const { page, project } = await provisionProject([
        {
          path: APP,
          strings: [
            { key: "title", sourceText: "Winter sale", text: "Soldes hivernaux" },
            { key: "body", sourceText: "Contact us", text: "Contactez-nous" },
          ],
        },
        {
          path: MAIL,
          strings: [
            {
              key: "title",
              sourceText: "Winter gloves",
              text: "Gants chauds",
              status: "approved",
            },
          ],
        },
        {
          path: SITE,
          strings: [
            { key: "title", sourceText: "Winter boots", text: "Bottes chaudes" },
            { key: "note", sourceText: "Spring dresses", text: "Robes du printemps" },
          ],
        },
      ]);
      const before = await readTranslationsByFile(project.projectId, [APP, MAIL, SITE]);

      await openAllFiles(page, project);
      await searchStrings(page, "Winter");
      await expectQueueRows(page, ["Winter sale", "Winter gloves", "Winter boots"]);
      const xliff = await exportXliff(page);
      expect(sourceTextsByFile(xliff)).toEqual({
        [APP]: ["Winter sale"],
        [MAIL]: ["Winter gloves"],
        [SITE]: ["Winter boots"],
      });

      // The key is `title` in all three files, so only the file's path says which one is meant.
      await importXliff(page, editTargets(xliff, { "Bottes chaudes": "Bottes de neige" }));
      await selectionResult(
        page,
        uiPattern(contentEditorImportDialogMessages.importSuccess, { imported: 1 }),
      )
        .first()
        .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      await expectTranslations(
        project,
        withChanges(before, {
          [SITE]: { title: { text: "Bottes de neige", status: "needs_review" } },
        }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged
  it(
    "updates the copies in other files with one save while identical strings are merged",
    async () => {
      const { page, project } = await provisionProject([
        {
          path: APP,
          strings: [
            { key: "save", sourceText: "Save", text: "Garder" },
            { key: "close", sourceText: "Close", text: "Fermer" },
          ],
        },
        {
          path: MAIL,
          strings: [
            { key: "actions.save", sourceText: "Save", text: "Garder" },
            // The same translation of another text is not a copy.
            { key: "actions.keep", sourceText: "Keep", text: "Garder" },
          ],
        },
        { path: SITE, strings: [{ key: "save", sourceText: "Save", text: "Garder" }] },
      ]);
      const before = await readTranslationsByFile(project.projectId, [APP, MAIL, SITE]);

      await openAllFiles(page, project);
      const row = await mergeIdenticalStrings(page, 3);
      await saveDraft(page, row, "Enregistrer");
      const saved = { text: "Enregistrer", status: "draft" };
      await expectTranslations(
        project,
        withChanges(before, {
          [APP]: { save: saved },
          [MAIL]: { "actions.save": saved },
          [SITE]: { save: saved },
        }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // A string hidden by hand stays in the list with a badge until Not hidden is on (HL-1380 asks
  // whether it should). One its file no longer has is never listed.
  // @journey editor.open.all.together
  it(
    "leaves hidden strings out of the list and out of Approve",
    async () => {
      const { page, project, keyIds } = await provisionProject([
        {
          path: APP,
          strings: [
            { key: "title", sourceText: "Basket", text: "Panier" },
            { key: "old", sourceText: "Old basket", text: "Ancien panier" },
          ],
        },
        {
          path: SITE,
          strings: [
            { key: "title", sourceText: "Delivery", text: "Livraison" },
            { key: "draft", sourceText: "Internal note", text: "Note interne" },
          ],
        },
      ]);
      const hide = (keyId: string, hiddenBySyncAt: Date | null) =>
        db
          .update(schema.projectTranslationKeys)
          .set({ isHidden: true, hiddenBySyncAt })
          .where(inArray(schema.projectTranslationKeys.id, [keyId]));
      await hide(keyIds[APP]!.old!, new Date());
      await hide(keyIds[SITE]!.draft!, null);
      const before = await readTranslationsByFile(project.projectId, [APP, SITE]);

      const { firstPage } = await openAllFiles(page, project);
      expect(listed(firstPage)).not.toContain(`${APP}: Old basket`);
      await filterQueue(
        page,
        contentEditorAdvancedFilterMessages.visibility,
        uiText(filterNameMessages.filterNotHidden),
      );
      await expectQueueRows(page, ["Basket", "Delivery"]);

      await tickAllLoaded(page);
      await bulkApprove(
        page,
        uiText(projectFileCatWorkspaceMessages.bulkApproveDone, { approved: 2 }),
      );
      await expectTranslations(
        project,
        withChanges(before, {
          [APP]: { title: { text: "Panier", status: "approved" } },
          [SITE]: { title: { text: "Livraison", status: "approved" } },
        }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.open.all.together
  it(
    "leaves the strings of a hidden file out of the list, Approve and merged rows",
    async () => {
      const { page, project } = await provisionProject([
        {
          path: APP,
          strings: [
            { key: "save", sourceText: "Save", text: "Garder" },
            { key: "title", sourceText: "Basket", text: "Panier" },
          ],
        },
        {
          path: MAIL,
          strings: [
            { key: "save", sourceText: "Save", text: "Garder" },
            { key: "title", sourceText: "Old newsletter", text: "Ancien bulletin" },
          ],
        },
        { path: SITE, strings: [{ key: "save", sourceText: "Save", text: "Garder" }] },
      ]);
      await openContentEditor(page, project, APP);
      await showFilesPanel(page, MAIL);
      await chooseFilesPanelAction(page, MAIL, projectFileTreeContextMenuMessages.hideFile);
      await vi.waitFor(async () => {
        expect(await readFileHidden(project.projectId, MAIL)).toBe(true);
      }, SAVED);
      const before = await readTranslationsByFile(project.projectId, [APP, MAIL, SITE]);

      const { firstPage } = await openAllFiles(page, project);
      expect(listed(firstPage)).toEqual([`${APP}: Save`, `${APP}: Basket`, `${SITE}: Save`]);
      expect(firstPage.pagination?.totalCount).toBe(3);
      await tickAllLoaded(page);
      await bulkApprove(
        page,
        uiText(projectFileCatWorkspaceMessages.bulkApproveDone, { approved: 3 }),
      );
      const approved = withChanges(before, {
        [APP]: {
          save: { text: "Garder", status: "approved" },
          title: { text: "Panier", status: "approved" },
        },
        [SITE]: { save: { text: "Garder", status: "approved" } },
      });
      await expectTranslations(project, approved);

      // The copy in the hidden file is not one of the merged row's.
      await leaveSelection(page);
      await saveDraft(page, await mergeIdenticalStrings(page, 2), "Enregistrer");
      const saved = { text: "Enregistrer", status: "draft" };
      await expectTranslations(
        project,
        withChanges(approved, { [APP]: { save: saved }, [SITE]: { save: saved } }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.open.all.branch
  it(
    "shows and changes only the open version branch's strings",
    async () => {
      const { page, project } = await provisionProject([
        { path: APP, strings: [{ key: "title", sourceText: "Basket", text: "Panier" }] },
        { path: SITE, strings: [{ key: "title", sourceText: "Delivery", text: "Livraison" }] },
      ]);
      const branch = `spring-${randomUUID().slice(0, 8)}`;
      await createBranch(page, project, branch);
      // Added to `main` after the branch was made, so the branch does not have it.
      await seedSourceFile(project, MAIL, [
        { key: "title", sourceText: "Newsletter", text: "Bulletin" },
      ]);
      const mainBefore = await readTranslationsByFile(project.projectId, [APP, MAIL, SITE]);
      const branchBefore = await readTranslationsByFile(project.projectId, [APP, SITE], { branch });
      expect(branchBefore).toEqual({ [APP]: mainBefore[APP], [SITE]: mainBefore[SITE] });

      const onBranch = await openAllFiles(page, project, { branch });
      expect(listed(onBranch.firstPage)).toEqual([`${APP}: Basket`, `${SITE}: Delivery`]);
      const row = editorRow(page, "Delivery");
      await saveDraft(page, row, "Expédition");
      await expectTranslations(
        project,
        withChanges(branchBefore, { [SITE]: { title: { text: "Expédition", status: "draft" } } }),
        { branch },
      );
      await approveTranslation(row);
      await expectTranslations(
        project,
        withChanges(branchBefore, {
          [SITE]: { title: { text: "Expédition", status: "approved" } },
        }),
        { branch },
      );
      await expectTranslations(project, mainBefore);

      const onMain = await openAllFiles(page, project);
      expect(listed(onMain.firstPage)).toEqual([
        `${APP}: Basket`,
        `${MAIL}: Newsletter`,
        `${SITE}: Delivery`,
      ]);
      await editorRow(page, "Delivery")
        .filter({ hasText: "Livraison" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.open.all
  it(
    "lets a translator read the strings outside their task, and change only those in it",
    async () => {
      const { page, manager, project, keyIds } = await provisionProject([
        { path: APP, strings: [{ key: "title", sourceText: "Basket", text: "Panier" }] },
        { path: SITE, strings: [{ key: "title", sourceText: "Delivery", text: "Livraison" }] },
      ]);
      const translator = await signInMember(page, manager, "translator");
      await seedStringsTask(project, {
        ownerUserId: translator.userId,
        keyIds: [keyIds[APP]!.title!],
      });
      const before = await readTranslationsByFile(project.projectId, [APP, SITE]);

      const editor = await openAllFiles(page, project);
      expect(listed(editor.firstPage)).toEqual([`${APP}: Basket`, `${SITE}: Delivery`]);
      const outside = editorRow(page, "Delivery");
      await openRow(outside);
      await outside
        .getByText(uiText(contentEditorOutsideTaskMessages.banner))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await rowTextBox(outside).count()).toBe(0);
      expect(await approveButton(outside).count()).toBe(0);

      // The same, sent directly with the editor's token.
      const refused = await page.request.post(editor.base + SAVE_PATH, {
        headers: editor.headers,
        data: {
          sourcePath: SITE,
          targetLocale: FRENCH,
          externalStringId: keyIds[SITE]!.title,
          text: "Hors tâche",
        },
      });
      expect(refused.status()).toBe(403);
      expect(await refused.text()).toContain("outside_assigned_task");
      await expectTranslations(project, before);

      await saveDraft(page, editorRow(page, "Basket"), "Mon panier");
      await expectTranslations(
        project,
        withChanges(before, { [APP]: { title: { text: "Mon panier", status: "draft" } } }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.open.all
  it(
    "keeps the filter, the search and every file when the language changes",
    async () => {
      const { page, project } = await provisionProject([
        {
          path: APP,
          strings: [
            { key: "app.sale", sourceText: "Winter sale", text: "Soldes hivernaux" },
            {
              key: "app.coats",
              sourceText: "Winter coats",
              text: "Manteaux chauds",
              status: "approved",
            },
          ],
          de: {
            "app.sale": { text: "Winterverkauf", status: "approved" },
            "app.coats": { text: "Warme Jacken", status: "needs_review" },
          },
        },
        {
          path: SITE,
          strings: [
            { key: "site.boots", sourceText: "Winter boots", text: "Bottes chaudes" },
            { key: "site.dresses", sourceText: "Spring dresses", text: "Robes du printemps" },
          ],
          de: {
            "site.boots": { text: "Warme Stiefel", status: "needs_review" },
            "site.dresses": { text: "Kleider", status: "needs_review" },
          },
        },
      ]);
      const paths = [APP, SITE];
      const french = await readTranslationsByFile(project.projectId, paths);
      const german = await readTranslationsByFile(project.projectId, paths, { locale: GERMAN });

      await openAllFiles(page, project);
      await filterNeedsReview(page);
      await searchStrings(page, "Winter");
      await expectQueueRows(page, ["Winter sale", "Winter boots"]);

      await switchLanguage(page, GERMAN);
      await expectQueueRows(page, ["Winter coats", "Winter boots"]);
      const address = new URL(page.url());
      expect(address.pathname.endsWith("/strings")).toBe(true);
      expect(Object.fromEntries(address.searchParams)).toMatchObject({
        sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
        locale: GERMAN,
        queueFilter: "needs_review",
        search: "Winter",
      });

      await approveTranslation(editorRow(page, "Winter boots"));
      await expectTranslations(
        project,
        withChanges(german, {
          [SITE]: { "site.boots": { text: "Warme Stiefel", status: "approved" } },
        }),
        { locale: GERMAN },
      );
      await expectTranslations(project, french);
    },
    TEST_TIMEOUT_MS,
  );
});
