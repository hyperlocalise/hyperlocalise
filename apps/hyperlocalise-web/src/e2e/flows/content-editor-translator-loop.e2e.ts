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
import type { Page, Route } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorQueueFilterCategoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { languagePickerMessages } from "../../packages/content-editor/opening-files/language-picker.messages";
import { projectFileCatPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-content-editor-page-content.messages";
import { projectFileTreeContextMenuMessages } from "@/packages/files/browsing-files/project-file-tree-context-menu.messages";
import {
  CONTENT_EDITOR_SHORTCUT_GROUPS,
  getCatShortcutDialogRows,
  getCatShortcutLabel,
  type ContentEditorShortcutId,
} from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { contentEditorOverflowMenuMessages } from "../../packages/content-editor/using-toolbar/more-menu.messages";
import { contentEditorBulkBarMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { contentEditorShortcutsDialogMessages } from "../../packages/content-editor/using-shortcuts/keyboard-shortcuts.messages";
import { useContentEditorMutationsMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { contentEditorWorkspaceContainerMessages } from "@/components/content-editor/shared/content-editor.messages";
import { bulkActionMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { stringHeaderMessages } from "../../packages/content-editor/editing-one-string/string-header.messages";
import { sideBySideMessages } from "../../packages/content-editor/editing-side-by-side/side-by-side.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { noStringsReasonMessages } from "../../packages/content-editor/browsing-strings/no-strings-reason.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { CONTENT_EDITOR_LAYOUT_PRESET_LABELS } from "@/packages/content-editor/arranging-panels/layout-labels";
import { contentEditorLayoutMessages } from "@/packages/content-editor/arranging-panels/layout.messages";
import { contentEditorViewMenuMessages } from "@/packages/content-editor/using-toolbar/view-menu.messages";
import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { CONTENT_EDITOR_LAYOUT_SEGMENT_TABSET_ID } from "@/packages/content-editor/arranging-panels/starting-layouts";
import { contentEditorLayoutStorageKey } from "@/packages/content-editor/arranging-panels/layout-model";
import { CONTENT_EDITOR_WORKSPACE_ID } from "@/components/content-editor/workspace/content-editor-workspace-dom";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  approveButton,
  contentEditorUrl,
  editorRow,
  forgetEditorTips,
  isSave,
  isSaveUrl,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  recordSaves,
  SAVED,
  saveDraft,
  seedSourceFile,
  seedTaskForFile,
  seedTranslations,
  typeTranslation,
  type SeededString,
  filterQueue,
  openFileFromFilesPanel,
} from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { attachMemory, seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import { chooseFileAction, fileRow, openFilesPage } from "../helpers/project-files";
import { languageNameText, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
/** Long enough for a key press to have reached the server, had it sent anything. */
const NOTHING_SENT_MS = 2_000;
const QUEUE_PATH = "/files/detail/cat/queue";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";

/** Five strings, the second and fourth already translated. */
const QUEUE: SeededString[] = [
  { key: "queue.add", sourceText: "Add to basket" },
  { key: "queue.remove", sourceText: "Remove from basket", text: "Retirer du panier" },
  { key: "queue.checkout", sourceText: "Go to checkout" },
  { key: "queue.continue", sourceText: "Continue shopping", text: "Continuer vos achats" },
  { key: "queue.coupon", sourceText: "Apply the coupon" },
];
const [ADD, REMOVE, CHECKOUT, , COUPON] = QUEUE.map((string) => string.sourceText) as [
  string,
  string,
  string,
  string,
  string,
];
/** What the seeded strings start as in the database: only the translated ones have a row. */
const SEEDED_TRANSLATIONS = {
  "queue.remove": { text: "Retirer du panier", status: "needs_review" },
  "queue.continue": { text: "Continuer vos achats", status: "needs_review" },
};

const ADD_IN_FRENCH = "Ajouter au panier";
const CHECKOUT_IN_FRENCH = "Passer la commande";

// ---------------------------------------------------------------------------------------------
// Signing in and opening the editor
// ---------------------------------------------------------------------------------------------

/** Signs in as a workspace admin with a new project holding these strings. */
async function asAdmin(strings: readonly SeededString[], locales?: { targetLocales?: string[] }) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(identity, strings, locales);
  return { page, identity, project, file };
}

/**
 * Signs in as a translator of a new project holding these strings, with an open task on all of
 * them: a translator changes only the strings their open tasks give them.
 */
async function asTranslator(strings: readonly SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, strings);
  const member = await provisionWorkspaceMember(owner, "translator");
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, member.workosUserId));
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: user!.id,
  });
  await seedTaskForFile(project, user!.id, file);
  await page.context().clearCookies();
  await loginAsIdentity(page, member);
  return { page, project, file, userId: user!.id };
}

/** The string editor beside the grid in the Visual layout: the one string being translated. */
function segmentEditor(page: Page) {
  return page.locator(
    `#${CONTENT_EDITOR_WORKSPACE_ID} [data-tabset-id="${CONTENT_EDITOR_LAYOUT_SEGMENT_TABSET_ID}"]`,
  );
}

/**
 * Opens a file in the editor and changes its starting layout to Visual from the View menu, whose
 * string editor beside the grid shows one string at a time. Its panel holds the keyboard shortcuts
 * for saving, copying the source, clearing and moving to the next untranslated string.
 */
async function openEditorWithSegmentEditor(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
) {
  await openContentEditor(page, project, sourcePath);
  await page
    .getByRole("button", { name: uiText(contentEditorViewMenuMessages.triggerAria) })
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("button", {
      name: uiText(contentEditorLayoutMessages.changeStartingLayout),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
  const visual = CONTENT_EDITOR_LAYOUT_PRESET_LABELS.visual;
  await page
    .getByRole("button", {
      name: `${uiText(visual.name)} ${uiText(visual.hint)}`,
    })
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("button", {
      name: uiText(contentEditorLayoutOnboardingMessages.skipTour),
      exact: true,
    })
    .click({ timeout: 10_000 })
    .catch(() => {
      // Choosing a layout may not start the tour.
    });
  await segmentTextBox(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  // Wait for the debounced layout persistence to write the layout, so reloads keep it.
  await page.waitForFunction(
    (key) => Boolean(localStorage.getItem(key)),
    contentEditorLayoutStorageKey("strings"),
    { timeout: UI_TIMEOUT_MS },
  );
}

/** The translation box of the string open in the string editor. */
function segmentTextBox(page: Page) {
  return segmentEditor(page).getByRole("textbox", {
    name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
  });
}

/** Waits until the string editor shows this string, at this place in the queue: `01 / 05`. */
async function expectSegmentEditorOn(
  page: Page,
  sourceText: string,
  position: number,
  total: number,
) {
  const pad = (value: number) => String(value).padStart(2, "0");
  await segmentEditor(page)
    .getByText(sourceText, { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await segmentEditor(page)
    .getByText(
      uiText(stringHeaderMessages.segmentPosition, {
        position: pad(position),
        total: pad(total),
      }),
      { exact: true },
    )
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Replaces the text in the string editor's box by typing it, without saving. */
async function typeInSegmentEditor(page: Page, text: string) {
  await segmentTextBox(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
}

/** The text in the string editor's box. The empty box's placeholder is drawn with CSS, so it is not read. */
async function segmentText(page: Page) {
  return (await segmentTextBox(page).innerText()).replace(/\n$/, "");
}

/**
 * Moves focus out of the translation box. The editor's move-between-strings shortcuts do not fire
 * while typing, so a translator leaves the box first.
 */
async function leaveTextBox(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

/** The row the grid has open. */
function focusedRow(page: Page) {
  return page.locator("[data-segment-row][data-focused]");
}

// ---------------------------------------------------------------------------------------------
// Saves
// ---------------------------------------------------------------------------------------------

/** Every translation row of one string in French, with its origin. */
async function readTranslationRows(projectId: string, key: string) {
  return db
    .select({
      id: schema.projectTranslations.id,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      origin: schema.projectTranslations.origin,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslations.projectId, projectId),
        eq(schema.projectTranslations.targetLocale, FRENCH),
        eq(schema.projectTranslationKeys.key, key),
      ),
    );
}

/** The text and origin of each revision of one translation. */
async function readRevisions(translationId: string) {
  return db
    .select({
      text: schema.projectTranslationRevisions.text,
      origin: schema.projectTranslationRevisions.origin,
    })
    .from(schema.projectTranslationRevisions)
    .where(eq(schema.projectTranslationRevisions.translationId, translationId));
}

// ---------------------------------------------------------------------------------------------
// The editor's chrome
// ---------------------------------------------------------------------------------------------

/** Opens another file of the project from the editor's Files panel. */
const clickFileInFilesPanel = openFileFromFilesPanel;

/** Switches the editor's language with the picker in its header. */
async function switchLanguage(page: Page, locale: string) {
  await page.getByLabel(uiText(languagePickerMessages.targetLocaleAriaLabel)).click();
  await page
    .getByRole("option")
    .filter({ hasText: formatLocaleDisplayName({ formatMessage: (m) => uiText(m) }, locale) })
    .first()
    .click();
}

/**
 * Turns the Untranslated filter on, or off to show every string: picking the option that is on
 * again clears it.
 */
async function chooseQueueFilter(page: Page, _filter: "all" | "untranslated") {
  await filterQueue(
    page,
    contentEditorQueueFilterCategoryMessages.status,
    uiText(filterNameMessages.filterUntranslated),
  );
}

function urlParam(page: Page, name: string) {
  return new URL(page.url()).searchParams.get(name);
}

async function expectUrlParam(page: Page, name: string, value: string | null) {
  await vi.waitFor(() => expect(urlParam(page, name)).toBe(value), SAVED);
}

/** The leave-without-saving question the editor asks before it drops typed text. */
function leaveDialog(page: Page) {
  return page.getByRole("alertdialog", {
    name: uiText(contentEditorWorkspaceContainerMessages.unsavedPageNavigationTitle),
  });
}

describe("a translator's everyday loop in the content editor", () => {
  useE2eBrowser();

  describe("simple cases", () => {
    // @journey editor.open
    it(
      "opens a file from the Files page, by its menu and by double-click, on its first string",
      async () => {
        const { page, project, file } = await asAdmin(QUEUE);
        await openFilesPage(page, project, file.sourcePath);
        await page.evaluate(() => localStorage.clear());
        await forgetEditorTips(project.organizationId);

        const isEditorFor = (url: URL) =>
          url.pathname.endsWith(`/projects/${project.projectId}/files/content-editor`) &&
          url.searchParams.get("sourcePath") === file.sourcePath;
        await chooseFileAction(
          page,
          file.sourcePath,
          projectFileTreeContextMenuMessages.openEditor,
        );
        await page.waitForURL(isEditorFor, { timeout: UI_TIMEOUT_MS });
        expect(urlParam(page, "locale")).toBe(FRENCH);
        // The editor opens the file's first string, translated or not. HL-1347 asks for the first
        // untranslated one; the first string here is untranslated, so this holds either way.
        await focusedRow(page)
          .filter({ hasText: ADD })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // The grid's column headings name the source and target languages.
        await page.getByText("en-US").first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await page.getByText(FRENCH).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        await openFilesPage(page, project, file.sourcePath);
        await fileRow(page, file.sourcePath).click();
        await page.waitForURL(isEditorFor, { timeout: UI_TIMEOUT_MS });
        await focusedRow(page)
          .filter({ hasText: ADD })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await page.locator("[data-segment-row]").count()).toBe(QUEUE.length);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.open
    it(
      "follows a switch of language and of file: the rows, the counter and the address",
      async () => {
        const { page, project, file } = await asAdmin(QUEUE, { targetLocales: [FRENCH, GERMAN] });
        await seedTranslations(project, GERMAN, {
          "queue.remove": { text: "Aus dem Warenkorb entfernen", status: "needs_review" },
        });
        const other = await seedSourceFile(project, "locales/account.json", [
          { key: "account.title", sourceText: "Your account", text: "Votre compte" },
          { key: "account.signOut", sourceText: "Sign out" },
        ]);
        await openContentEditor(page, project, file.sourcePath);
        const counter = (position: number, total: number) =>
          page.getByText(uiText(sideBySideMessages.segmentPosition, { position, total }), {
            exact: true,
          });
        await counter(1, QUEUE.length).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await editorRow(page, REMOVE)
          .filter({ hasText: "Retirer du panier" })
          .waitFor({ state: "visible" });

        await switchLanguage(page, GERMAN);
        await expectUrlParam(page, "locale", GERMAN);
        expect(urlParam(page, "sourcePath")).toBe(file.sourcePath);
        await editorRow(page, REMOVE)
          .filter({ hasText: "Aus dem Warenkorb entfernen" })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await page.getByText("Retirer du panier").count()).toBe(0);
        await counter(1, QUEUE.length).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        await switchLanguage(page, FRENCH);
        await expectUrlParam(page, "locale", FRENCH);
        await clickFileInFilesPanel(page, other.sourcePath);
        await expectUrlParam(page, "sourcePath", other.sourcePath);
        expect(urlParam(page, "locale")).toBe(FRENCH);
        await editorRow(page, "Your account")
          .filter({ hasText: "Votre compte" })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await vi.waitFor(
          async () => expect(await page.locator("[data-segment-row]").count()).toBe(2),
          SAVED,
        );
        expect(await editorRow(page, ADD).count()).toBe(0);
        await counter(1, 2).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.open.projects
    it(
      "keeps two projects open in two browser tabs, each with its own file, language and typed text",
      async () => {
        const { page, project, file, identity } = await asAdmin(QUEUE);
        const second = await provisionEditorFixture(
          identity,
          [{ key: "account.title", sourceText: "Your account" }],
          { targetLocales: [FRENCH, GERMAN] },
        );
        await openContentEditor(page, project, file.sourcePath);
        await typeTranslation(page, editorRow(page, ADD), ADD_IN_FRENCH);

        const tab = await page.context().newPage();
        await tab.goto(
          contentEditorUrl(second.project, second.file.sourcePath, undefined, GERMAN),
          { waitUntil: "domcontentloaded", timeout: 60_000 },
        );
        await saveDraft(tab, editorRow(tab, "Your account"), "Ihr Konto");
        await vi.waitFor(async () => {
          expect(await readTranslations(second.project.projectId, GERMAN)).toMatchObject({
            "account.title": { text: "Ihr Konto" },
          });
        }, SAVED);

        // The first tab still has its project, its language and the text that was not saved.
        await page.bringToFront();
        expect(urlParam(page, "sourcePath")).toBe(file.sourcePath);
        expect(urlParam(page, "locale")).toBe(FRENCH);
        await focusedRow(page).filter({ hasText: ADD_IN_FRENCH }).waitFor({ state: "visible" });
        expect(await readTranslations(project.projectId)).toEqual(SEEDED_TRANSLATIONS);
        await saveDraft(page, editorRow(page, ADD), ADD_IN_FRENCH);
        await vi.waitFor(async () => {
          expect(await readTranslations(project.projectId)).toMatchObject({
            "queue.add": { text: ADD_IN_FRENCH },
          });
        }, SAVED);
        expect(await readTranslations(second.project.projectId)).toEqual({});

        // A reload opens the same project again in each of them.
        await tab.reload({ waitUntil: "domcontentloaded" });
        await editorRow(tab, "Your account")
          .filter({ hasText: "Ihr Konto" })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await page.reload({ waitUntil: "domcontentloaded" });
        await editorRow(page, ADD)
          .filter({ hasText: ADD_IN_FRENCH })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await tab.close();
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.open.progress
    it(
      "says in the list of languages how much of the project each one has done",
      async () => {
        // One word each, so that strings and words give the same percentages.
        const { page, project, file } = await asAdmin(
          [
            { key: "add", sourceText: "Add", text: "Ajouter", status: "approved" },
            { key: "remove", sourceText: "Remove", text: "Retirer" },
            { key: "pay", sourceText: "Pay" },
          ],
          { targetLocales: [FRENCH, GERMAN] },
        );
        // Another file counts too: the percentages are the project's.
        await seedSourceFile(project, "locales/account.json", [
          { key: "close", sourceText: "Close", text: "Fermer" },
        ]);
        await openContentEditor(page, project, file.sourcePath);
        await editorRow(page, "Pay").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        await page.getByLabel(uiText(languagePickerMessages.targetLocaleAriaLabel)).click();
        await page
          .getByText(uiText(languagePickerMessages.progressLabel), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const option = (locale: string) =>
          page.getByRole("option").filter({ hasText: languageNameText(locale) });
        for (const [locale, translated, approved] of [
          [FRENCH, "75%", "25%"],
          [GERMAN, "0%", "0%"],
        ] as const) {
          await option(locale)
            .getByText(uiText(languagePickerMessages.progress, { translated, approved }), {
              exact: true,
            })
            .waitFor({ state: "attached", timeout: UI_TIMEOUT_MS });
        }
        await option(GERMAN).click();
        await expectUrlParam(page, "locale", GERMAN);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.open.empty
    it(
      "shows a file with one string, and a file with none as an empty queue, not a spinner",
      async () => {
        const { page, project, file } = await asAdmin([
          { key: "only.one", sourceText: "The only string" },
        ]);
        const empty = await seedSourceFile(project, "locales/empty.json", []);

        await openContentEditor(page, project, file.sourcePath);
        await focusedRow(page)
          .filter({ hasText: "The only string" })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await page.locator("[data-segment-row]").count()).toBe(1);
        await page
          .getByText(
            uiText(sideBySideMessages.segmentPosition, {
              position: 1,
              total: 1,
            }),
            { exact: true },
          )
          .waitFor({ state: "visible" });

        await openContentEditor(page, project, empty.sourcePath);
        await page
          .getByText(uiText(noStringsReasonMessages.emptyQueue), { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await page.locator("[data-segment-row]").count()).toBe(0);
        expect(await page.locator('[data-slot="skeleton"]').count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.open.empty
    it(
      "explains a project with no target languages instead of opening a broken editor",
      async () => {
        const { page, project, file } = await asAdmin(QUEUE, { targetLocales: [] });
        const query = new URLSearchParams({ sourcePath: file.sourcePath });
        await page.goto(
          e2eUrl(
            organizationPath(
              project.organizationSlug,
              `/projects/${project.projectId}/files/content-editor?${query}`,
            ),
          ),
          { waitUntil: "domcontentloaded", timeout: 60_000 },
        );

        await page
          .getByText(uiText(projectFileCatPageContentMessages.chooseTargetLocale), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // HL-1347 asks for a link to add a language. Today the message links back to the files.
        const back = page.getByRole("link", {
          name: uiText(projectFileCatPageContentMessages.files),
        });
        expect(new URL((await back.getAttribute("href"))!, page.url()).pathname).toMatch(
          new RegExp(`/projects/${project.projectId}/files$`),
        );
        expect(await page.locator("[data-segment-row]").count()).toBe(0);
        expect(
          await page.locator(`#${CONTENT_EDITOR_WORKSPACE_ID}`).count(),
          "no editor workspace",
        ).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.keyboard
    // @journey editor.type.shortcuts.hold
    it(
      "reveals shortcut hints while the hint key is held, and lists the shortcuts the editor defines",
      async () => {
        const { page, project, file } = await asAdmin(QUEUE);
        await openEditorWithSegmentEditor(page, project, file.sourcePath);
        await typeInSegmentEditor(page, ADD_IN_FRENCH);
        const isMac = await page.evaluate(() => /Mac|iPod|iPhone|iPad/.test(navigator.platform));

        const hints = page.locator("[data-content-editor-shortcut-hint]");
        await page.keyboard.down(isMac ? "Meta" : "Control");
        try {
          await hints.first().waitFor({ state: "visible", timeout: 5_000 });
          const shown = await hints.evaluateAll((elements) =>
            elements.map((element) => ({
              id: element.getAttribute("data-content-editor-shortcut-hint")!,
              text: element.textContent ?? "",
            })),
          );
          expect(shown.map(({ id }) => id)).toContain("saveDraft");
          for (const { id, text } of shown) {
            expect(text, id).toBe(getCatShortcutLabel(isMac, id as ContentEditorShortcutId));
          }
        } finally {
          await page.keyboard.up(isMac ? "Meta" : "Control");
        }
        await hints.first().waitFor({ state: "hidden", timeout: 5_000 });

        // Visual opens on the file preview, which shows no queue toolbar and so no ⋯ menu.
        await page
          .locator(`#${CONTENT_EDITOR_WORKSPACE_ID} [data-tab][data-tab-id="grid"]`)
          .click({ timeout: UI_TIMEOUT_MS });
        await page
          .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
          .click();
        await page
          .getByRole("menuitem", {
            name: uiText(contentEditorOverflowMenuMessages.keyboardShortcuts),
          })
          .click();
        const dialog = page.getByRole("dialog", {
          name: uiText(contentEditorShortcutsDialogMessages.title),
        });
        await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const listed = await dialog
          .locator('[data-shortcut-group^="content-editor-"] dl > div')
          .evaluateAll((rows) =>
            rows.map((row) => {
              const groups = Array.from(row.querySelectorAll('dd [data-slot="kbd-group"]'));
              const keysOf = (group: Element | undefined) =>
                Array.from(group?.querySelectorAll('[data-slot="kbd"]') ?? []).map(
                  (key) => key.textContent ?? "",
                );
              return {
                label: row.querySelector("dt")?.textContent ?? "",
                keys: keysOf(groups[0]),
                alternateKeys: keysOf(groups[1]),
              };
            }),
          );
        // The editor on a wide screen docks its panels, so the docking shortcuts are listed too.
        const expected = CONTENT_EDITOR_SHORTCUT_GROUPS.flatMap((group) =>
          getCatShortcutDialogRows(isMac, group, { isDocked: true }).map((row) => ({
            label: uiText(row.label),
            keys: row.keys,
            alternateKeys: row.alternateKeys ?? [],
          })),
        );
        expect(listed).toEqual(expected);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.keyboard
    it(
      "skips a string: focus moves on and nothing is saved",
      async () => {
        const { page, project, file } = await asAdmin(QUEUE);
        await openContentEditor(page, project, file.sourcePath);
        await focusedRow(page).filter({ hasText: ADD }).waitFor({ state: "visible" });
        const { saves, stop } = recordSaves(page);
        try {
          const select = page.getByRole("button", {
            name: uiText(contentEditorBulkBarMessages.select),
          });
          if ((await select.getAttribute("aria-pressed")) !== "true") await select.click();
          await editorRow(page, ADD).getByRole("checkbox").check();
          await page.getByRole("button", { name: uiText(bulkActionMessages.bulkSkip) }).click();

          await focusedRow(page)
            .filter({ hasText: REMOVE })
            .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
          await page.waitForTimeout(NOTHING_SENT_MS);
          expect(saves).toEqual([]);
          expect(await readTranslations(project.projectId)).toEqual(SEEDED_TRANSLATIONS);
        } finally {
          stop();
        }
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("everyday loop", () => {
    // @journey editor.type.keyboard
    it(
      "works the queue with the keyboard: next untranslated, Untranslated filter, Mod+S",
      async () => {
        const { page, project, file } = await asTranslator(QUEUE);
        await openEditorWithSegmentEditor(page, project, file.sourcePath);
        await expectSegmentEditorOn(page, ADD, 1, 5);

        // Mod+Shift+Down and Up step over the translated strings.
        const step = async (key: "ArrowDown" | "ArrowUp") => {
          await leaveTextBox(page);
          await page.keyboard.press(`ControlOrMeta+Shift+${key}`);
        };
        await step("ArrowDown");
        await expectSegmentEditorOn(page, CHECKOUT, 3, 5);
        await step("ArrowDown");
        await expectSegmentEditorOn(page, COUPON, 5, 5);
        await step("ArrowUp");
        await expectSegmentEditorOn(page, CHECKOUT, 3, 5);
        await step("ArrowUp");
        await expectSegmentEditorOn(page, ADD, 1, 5);

        // The Untranslated filter, as a shared link or the Filter menu puts it in the address.
        const filtered = new URL(contentEditorUrl(project, file.sourcePath));
        filtered.searchParams.set("queueFilter", "untranslated");
        await page.goto(filtered.toString(), { waitUntil: "domcontentloaded", timeout: 60_000 });
        await expectSegmentEditorOn(page, ADD, 1, 3);

        await typeInSegmentEditor(page, ADD_IN_FRENCH);
        await page.keyboard.press("ControlOrMeta+KeyS");
        await vi.waitFor(async () => {
          expect(await readTranslations(project.projectId)).toEqual({
            ...SEEDED_TRANSLATIONS,
            "queue.add": { text: ADD_IN_FRENCH, status: "draft" },
          });
        }, SAVED);
        // Saving keeps the string open. HL-1347 asks for focus to move on by itself; today the
        // translator moves on with Mod+Shift+Down, which steps over the string just saved.
        await expectSegmentEditorOn(page, ADD, 1, 3);
        await step("ArrowDown");
        await expectSegmentEditorOn(page, CHECKOUT, 2, 3);

        await typeInSegmentEditor(page, CHECKOUT_IN_FRENCH);
        await page.keyboard.press("ControlOrMeta+KeyS");
        await vi.waitFor(async () => {
          expect(await readTranslations(project.projectId)).toEqual({
            ...SEEDED_TRANSLATIONS,
            "queue.add": { text: ADD_IN_FRENCH, status: "draft" },
            "queue.checkout": { text: CHECKOUT_IN_FRENCH, status: "draft" },
          });
        }, SAVED);
        await step("ArrowDown");
        await expectSegmentEditorOn(page, COUPON, 3, 3);
        expect(urlParam(page, "queueFilter")).toBe("untranslated");
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.memory
    it(
      "uses a translation memory suggestion with Alt+1, then saves it",
      async () => {
        const { page, project, file } = await asTranslator(QUEUE);
        const memory = await seedMemory(project.organizationId);
        await seedMemoryEntries(memory.id, { [ADD]: ADD_IN_FRENCH });
        await attachMemory(project, memory.id);

        await openEditorWithSegmentEditor(page, project, file.sourcePath);
        await expectSegmentEditorOn(page, ADD, 1, 5);
        // Visual keeps the right sidebar tucked away on its Visual tab: open the memory panel's
        // tab, which brings the sidebar out. It lists the 100% match once the editor has looked
        // it up.
        await page
          .locator(`#${CONTENT_EDITOR_WORKSPACE_ID} [data-tab][data-tab-id="tm"]`)
          .click({ timeout: UI_TIMEOUT_MS });
        await page
          .locator(`#${CONTENT_EDITOR_WORKSPACE_ID} [data-tabset-id]`)
          .filter({ has: page.locator('[data-tab][data-tab-id="tm"]') })
          .getByText(ADD_IN_FRENCH, { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        const { saves, stop } = recordSaves(page);
        try {
          await segmentTextBox(page).click();
          await page.keyboard.press("Alt+Digit1");
          await vi.waitFor(async () => expect(await segmentText(page)).toBe(ADD_IN_FRENCH), SAVED);
          await page.waitForTimeout(NOTHING_SENT_MS);
          expect(saves, "using a suggestion does not save it").toEqual([]);

          await page.keyboard.press("ControlOrMeta+KeyS");
          await vi.waitFor(async () => {
            expect(await readTranslationRows(project.projectId, "queue.add")).toMatchObject([
              { text: ADD_IN_FRENCH, status: "draft" },
            ]);
          }, SAVED);
        } finally {
          stop();
        }
        const [saved] = await readTranslationRows(project.projectId, "queue.add");
        // HL-1347 asks for the origin to record a memory match. The editor's save does not say
        // where the text came from, so go-svc records a person's save as `human` (see
        // internal/translationorigin). When the save carries it, this becomes `memory`.
        expect(saved!.origin).toBe("human");
        expect(await readRevisions(saved!.id)).toEqual([{ text: ADD_IN_FRENCH, origin: "human" }]);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.keyboard
    it(
      "copies the source with Mod+Shift+V and clears with Mod+Shift+Backspace, saving neither",
      async () => {
        const { page, project, file } = await asTranslator(QUEUE);
        await openEditorWithSegmentEditor(page, project, file.sourcePath);
        await expectSegmentEditorOn(page, ADD, 1, 5);
        const { saves, stop } = recordSaves(page);
        try {
          await segmentTextBox(page).click();
          await page.keyboard.press("ControlOrMeta+Shift+KeyV");
          await vi.waitFor(async () => expect(await segmentText(page)).toBe(ADD), SAVED);
          await page.keyboard.press("ControlOrMeta+Shift+Backspace");
          await vi.waitFor(async () => expect(await segmentText(page)).toBe(""), SAVED);

          await page.waitForTimeout(NOTHING_SENT_MS);
          expect(saves).toEqual([]);
          expect(await readTranslations(project.projectId)).toEqual(SEEDED_TRANSLATIONS);
        } finally {
          stop();
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.leave
    it(
      "keeps saved drafts and the filter in the address across a reload",
      async () => {
        const { page, project, file } = await asTranslator(QUEUE);
        await openContentEditor(page, project, file.sourcePath);
        await saveDraft(page, editorRow(page, ADD), ADD_IN_FRENCH);
        await saveDraft(page, editorRow(page, CHECKOUT), CHECKOUT_IN_FRENCH);
        const drafts = {
          ...SEEDED_TRANSLATIONS,
          "queue.add": { text: ADD_IN_FRENCH, status: "draft" },
          "queue.checkout": { text: CHECKOUT_IN_FRENCH, status: "draft" },
        };
        await vi.waitFor(async () => {
          expect(await readTranslations(project.projectId)).toEqual(drafts);
        }, SAVED);

        await chooseQueueFilter(page, "untranslated");
        await expectUrlParam(page, "queueFilter", "untranslated");
        await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });

        // The filter is still on: only the string without a draft is left.
        expect(urlParam(page, "queueFilter")).toBe("untranslated");
        await editorRow(page, COUPON).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await vi.waitFor(
          async () => expect(await page.locator("[data-segment-row]").count()).toBe(1),
          SAVED,
        );

        // Every draft is there, as saved.
        await chooseQueueFilter(page, "all");
        await expectUrlParam(page, "queueFilter", null);
        await editorRow(page, ADD)
          .filter({ hasText: ADD_IN_FRENCH })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await editorRow(page, CHECKOUT)
          .filter({ hasText: CHECKOUT_IN_FRENCH })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await readTranslations(project.projectId)).toEqual(drafts);
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("bad paths", () => {
    // @journey editor.type.leave
    it(
      "asks before leaving typed text for another file: Stay keeps it, Leave drops it",
      async () => {
        const { page, project, file } = await asAdmin(QUEUE);
        const other = await seedSourceFile(project, "locales/account.json", [
          { key: "account.title", sourceText: "Your account", text: "Votre compte" },
        ]);
        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, ADD);
        await typeTranslation(page, row, ADD_IN_FRENCH);

        await clickFileInFilesPanel(page, other.sourcePath);
        await leaveDialog(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await leaveDialog(page)
          .getByRole("button", {
            name: uiText(contentEditorWorkspaceContainerMessages.unsavedNavigationStay),
          })
          .click();
        await leaveDialog(page).waitFor({ state: "hidden" });
        expect(urlParam(page, "sourcePath")).toBe(file.sourcePath);
        await row
          .getByRole("textbox", {
            name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
          })
          .filter({ hasText: ADD_IN_FRENCH })
          .waitFor({ state: "visible" });

        await clickFileInFilesPanel(page, other.sourcePath);
        await leaveDialog(page)
          .getByRole("button", {
            name: uiText(contentEditorWorkspaceContainerMessages.unsavedNavigationDiscard),
          })
          .click({ timeout: UI_TIMEOUT_MS });
        await expectUrlParam(page, "sourcePath", other.sourcePath);
        await editorRow(page, "Your account").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await readTranslations(project.projectId)).toEqual({
          ...SEEDED_TRANSLATIONS,
          "account.title": { text: "Votre compte", status: "needs_review" },
        });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.failed
    it(
      "keeps the text after a failed save, and a retry saves it once",
      async () => {
        const { page, project, file } = await asTranslator(QUEUE);
        await openEditorWithSegmentEditor(page, project, file.sourcePath);
        await expectSegmentEditorOn(page, ADD, 1, 5);
        await typeInSegmentEditor(page, ADD_IN_FRENCH);

        // The first save gets a server error; the ones after it go through.
        let failed = false;
        const failOnce = async (route: Route) => {
          if (failed || !isSave(route.request())) return route.fallback();
          failed = true;
          await route.fulfill({
            status: 500,
            headers: { "access-control-allow-origin": "*" },
            json: { error: "internal_error" },
          });
        };
        await page.route(isSaveUrl, failOnce);
        const { saves, stop } = recordSaves(page);
        try {
          const [refused] = await Promise.all([
            page.waitForResponse((response) => isSave(response.request()), {
              timeout: UI_TIMEOUT_MS,
            }),
            page.keyboard.press("ControlOrMeta+KeyS"),
          ]);
          expect(refused.status()).toBe(500);
          // The editor shows the failure on the string, not as a toast.
          await segmentEditor(page)
            .getByText(uiText(useContentEditorMutationsMessages.failedToSaveTranslation))
            .first()
            .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
          expect(await segmentText(page)).toBe(ADD_IN_FRENCH);
          expect(await readTranslationRows(project.projectId, "queue.add")).toEqual([]);

          await segmentTextBox(page).click();
          const [saved] = await Promise.all([
            page.waitForResponse((response) => isSave(response.request()), {
              timeout: UI_TIMEOUT_MS,
            }),
            page.keyboard.press("ControlOrMeta+KeyS"),
          ]);
          expect(saved.status()).toBe(200);
          await vi.waitFor(async () => {
            expect(await readTranslationRows(project.projectId, "queue.add")).toMatchObject([
              { text: ADD_IN_FRENCH, status: "draft" },
            ]);
          }, SAVED);
          await page.waitForTimeout(NOTHING_SENT_MS);
          expect(saves).toHaveLength(2);
        } finally {
          stop();
          await page.unroute(isSaveUrl, failOnce);
        }
        const rows = await readTranslationRows(project.projectId, "queue.add");
        expect(rows).toHaveLength(1);
        expect(await readRevisions(rows[0]!.id)).toHaveLength(1);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey review.refused
    it(
      "does nothing on Mod+Enter for a translator, and the API refuses their approval",
      async () => {
        const { page, project, file } = await asTranslator(QUEUE);
        const [queueRequest] = await Promise.all([
          page.waitForRequest(
            (request) =>
              request.method() === "GET" && new URL(request.url()).pathname.endsWith(QUEUE_PATH),
            { timeout: 60_000 },
          ),
          openContentEditor(page, project, file.sourcePath),
        ]);
        const row = editorRow(page, REMOVE);
        await openRow(row);
        expect(await approveButton(row).count()).toBe(0);

        const { saves, stop } = recordSaves(page);
        try {
          await row
            .getByRole("textbox", {
              name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
            })
            .click();
          await page.keyboard.press("ControlOrMeta+Enter");
          await page.waitForTimeout(NOTHING_SENT_MS);
          expect(saves).toEqual([]);
        } finally {
          stop();
        }
        expect(await readTranslations(project.projectId)).toEqual(SEEDED_TRANSLATIONS);

        // As the translator would without the editor: the same refusal as in main-flow.e2e.ts.
        const authorization = await queueRequest.headerValue("authorization");
        const saveUrl = new URL(queueRequest.url());
        saveUrl.pathname = saveUrl.pathname.replace(/\/queue$/, "/translations");
        saveUrl.search = "";
        const response = await fetch(saveUrl, {
          method: "POST",
          headers: { Authorization: authorization!, "Content-Type": "application/json" },
          body: JSON.stringify({
            sourcePath: file.sourcePath,
            targetLocale: FRENCH,
            externalStringId: file.keyIds["queue.remove"],
            text: "Retirer du panier",
            approve: true,
          }),
        });
        expect(response.status).toBe(403);
        expect(((await response.json()) as { error?: string }).error).toBe("forbidden");
        expect(await readTranslations(project.projectId)).toEqual(SEEDED_TRANSLATIONS);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.blank
    it(
      "refuses to save a translation of spaces only",
      async () => {
        const { page, project, file } = await asTranslator(QUEUE);
        await openEditorWithSegmentEditor(page, project, file.sourcePath);
        await expectSegmentEditorOn(page, ADD, 1, 5);
        const { saves, stop } = recordSaves(page);
        try {
          await segmentTextBox(page).click();
          await page.keyboard.type("   ");
          // Decided: the editor refuses blank text. Save draft stays off and Mod+S sends nothing.
          const saveButton = segmentEditor(page).getByRole("button", {
            name: uiText(translationActionsMessages.saveAsDraft),
          });
          await vi.waitFor(async () => expect(await saveButton.isDisabled()).toBe(true), SAVED);
          await page.keyboard.press("ControlOrMeta+KeyS");
          await page.waitForTimeout(NOTHING_SENT_MS);
          expect(saves).toEqual([]);
        } finally {
          stop();
        }
        expect(await readTranslations(project.projectId)).toEqual(SEEDED_TRANSLATIONS);
      },
      TEST_TIMEOUT_MS,
    );
  });
});
