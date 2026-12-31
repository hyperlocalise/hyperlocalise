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
 * Adding, reviewing, editing and cleaning up translation memory entries. Only approved entries are
 * reused, and a bulk action changes exactly the entries it names, so each test compares the entries
 * in the database before and after.
 */
import { listEndText } from "../helpers/list-controls";
import { memoryHeaderMessages } from "@/packages/memories/viewing-memories/memory-header.messages";
import { memoryEntryToolbarMessages } from "@/packages/memories/browsing-entries/memory-entry-toolbar.messages";
import { memoryEntriesViewMessages } from "@/packages/memories/browsing-entries/memory-entries-view.messages";
import { memoryCleanupSubmenuMessages } from "@/packages/memories/deleting-entries/memory-cleanup-submenu.messages";
import { deleteMemoryEntriesDialogMessages } from "@/packages/memories/deleting-entries/delete-memory-entries-dialog.messages";
import { archiveDraftsOfferMessages } from "@/packages/memories/choosing-translations/archive-drafts-offer.messages";
import { textListMessages } from "@/packages/memories/choosing-translations/text-list.messages";
import { textQuestionMessages } from "@/packages/memories/choosing-translations/text-question.messages";
import { orphansPageMessages } from "@/packages/memories/finding-orphans/orphans-page.messages";
import { memoryEntryReviewMessages } from "@/packages/memories/describing-entries/memory-entry-review.messages";
import { workspaceMemoryEntriesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/workspace-memory-entries.messages";
import { memoryEntrySheetMessages } from "@/packages/memories/editing-entries/memory-entry-sheet.messages";
import { memoryEntryHistoryMessages } from "@/packages/memories/editing-entries/tracing-changes/memory-entry-history.messages";
import { replaceInMemoryDialogMessages } from "@/packages/memories/replacing-text/replace-in-memory-dialog.messages";
import { placeholderCheckMessages } from "@/packages/memories/editing-entries/checking-placeholders/placeholder-check.messages";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { deleteDialogMessages } from "@/components/ui/delete-dialog.messages";
import { randomUUID } from "node:crypto";

import { eq, inArray, sql } from "drizzle-orm";
import type { MessageDescriptor } from "react-intl";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { addMemoryEntryDialogMessages } from "@/packages/memories/editing-entries/add-memory-entry-dialog.messages";
import { deleteMemoryDialogMessages } from "@/packages/memories/editing-memories/delete-memory-dialog.messages";
import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
} from "../helpers/content-editor-fixture";
import {
  matchPercent,
  openEditorTool,
  tmMatch,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import { callGoSvc, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { attachMemory, chooseMenuItem, localIds, seedMemory } from "../helpers/library-fixture";
import { seedRoleMemory } from "../helpers/memory-role-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { chooseListFilter } from "../helpers/list-filters";
import {
  chooseLocale,
  downloadSelection,
  entryButton,
  entryCheckbox,
  entryRow,
  memoryMenuButton,
  openMemoryPage,
  readMemoryContent,
  type SeedEntry,
  seedEntries,
  snapshotEntries,
  textField,
} from "../helpers/translation-memory-fixture";
import { pickViewIcon, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import { selectAllRows, selectionBar } from "../helpers/selection-bar";
import { chooseProperty } from "../helpers/property-menu";
import { deleteDialog } from "../helpers/delete-dialog";
import { optionalName, uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const pageMessages = {
  ...memoryHeaderMessages,
  ...addMemoryEntryDialogMessages,
};
const listMessages = {
  ...memoryEntryToolbarMessages,
  ...memoryEntriesViewMessages,
  ...memoryCleanupSubmenuMessages,
  ...deleteMemoryEntriesDialogMessages,
  ...memoryEntryReviewMessages,
  ...workspaceMemoryEntriesMessages,
};
const detailMessages = memoryEntrySheetMessages;
const historyMessages = memoryEntryHistoryMessages;
const replaceMessages = replaceInMemoryDialogMessages;
const placeholderMessages = placeholderCheckMessages;
const stateMessages = memoryEntryReviewMessages;

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
/** How many entries the list shows on one page. */
const PAGE_SIZE = 50;

type Snapshot = Awaited<ReturnType<typeof snapshotEntries>>;

/** Signs in as a new admin and adds a memory with these entries to their workspace. */
async function signInWithMemory(page: Page, entries: readonly SeedEntry[] = []) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const memory = await seedMemory(organizationId);
  const entryIds = entries.length > 0 ? await seedEntries(memory.id, entries) : [];
  return { identity, slug: identity.organizationSlug, organizationId, memory, entryIds };
}

/** A button of the bar that shows while entries are ticked. */
function selectionButton(page: Page, name: string) {
  return selectionBar(page).getByRole("button", { name, exact: true });
}

/** The names of the actions in that bar. */
async function selectionActions(page: Page) {
  const bar = selectionBar(page);
  await bar.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return (await bar.locator('[data-slot="selection-bar-actions"] button').allTextContents()).map(
    (name) => name.trim(),
  );
}

/** Waits for the result of a bulk action, which shows in the bar of the selected entries. */
async function waitForResult(page: Page, text: string) {
  await page.getByText(text).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The words marked as removed (`del`) or added (`ins`), without the label for screen readers. */
async function changedWords(scope: Locator, mark: "del" | "ins") {
  const marked = await scope.locator(mark).allInnerTexts();
  return marked.map((text) => text.split("\n").at(-1));
}

/** Ticks entries in the list. */
async function tickEntries(page: Page, sourceTexts: readonly string[]) {
  for (const sourceText of sourceTexts) {
    const checkbox = entryCheckbox(page, sourceText);
    await checkbox.click({ timeout: UI_TIMEOUT_MS });
    await vi.waitFor(async () => expect(await checkbox.isChecked()).toBe(true));
  }
}

/** Shows only the entries with one review state, and waits until the list has them. */
async function openReviewView(page: Page, name: string, shown: { shown: number; total: number }) {
  await page.getByRole("button", { name, exact: true }).click({ timeout: UI_TIMEOUT_MS });
  await waitForShownCount(page, shown);
}

async function waitForShownCount(page: Page, shown: { shown: number; total: number }) {
  await listEndText(page, "entries", shown).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The ids of the entries that a snapshot holds and a later one does not. */
function removedIds(before: Snapshot, after: Snapshot) {
  return Object.keys(before).filter((id) => !(id in after));
}

/** The entries of a snapshot without these ids. */
function without(snapshot: Snapshot, ids: readonly string[]) {
  return Object.fromEntries(Object.entries(snapshot).filter(([id]) => !ids.includes(id)));
}

/** Confirms the open delete dialog, which must name this many entries. */
async function confirmDelete(page: Page, count: number) {
  const dialog = page.getByRole("alertdialog", {
    name: uiText(listMessages.confirmBulkDeleteTitle, { count }),
    exact: true,
  });
  await dialog
    .getByRole("button", {
      name: uiText(listMessages.confirmBulkDeleteAction, { count }),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  await waitForResult(page, uiText(listMessages.bulkDeleted, { count }));
}

/** Opens Clean up in the memory's menu and chooses an item. The labels hold the entry counts. */
async function chooseCleanup(page: Page, item: string) {
  const cleanup = page.getByRole("menuitem", {
    name: uiText(listMessages.cleanupLabel),
    exact: true,
  });
  const menuItem = page.getByRole("menuitem", { name: item, exact: true });
  await vi.waitFor(
    async () => {
      if (!(await cleanup.isVisible())) {
        await memoryMenuButton(page).click();
        await cleanup.waitFor({ state: "visible", timeout: 5_000 });
      }
      // The keyboard opens a submenu at once; the pointer opens it after a delay.
      await cleanup.press("ArrowRight");
      await menuItem.waitFor({ state: "visible", timeout: 5_000 });
    },
    { timeout: UI_TIMEOUT_MS, interval: 500 },
  );
  await menuItem.click();
}

/** Opens an entry's details from the list. */
async function openEntryDetails(page: Page, sourceText: string) {
  await entryButton(page, sourceText).click({ timeout: UI_TIMEOUT_MS });
  const details = page.getByRole("dialog", { name: uiText(detailMessages.title), exact: true });
  await details.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await details
    .getByText(uiText(detailMessages.auditTitle), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return details;
}

describe("translation memory entries", () => {
  useE2eBrowser();

  // @journey tm.add
  it(
    "HL-1662: adds an entry by hand, and a project that uses the memory gets it as a match",
    async () => {
      const page = getE2ePage();
      const { identity, slug, memory } = await signInWithMemory(page);
      const sourceText = "Open the settings";
      const targetText = "Ouvrir les paramètres";
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "settings.open", sourceText },
      ]);
      await attachMemory(project, memory.id);

      await openMemoryPage(page, slug, memory.id);
      const addEntry = uiText(pageMessages.addEntry);
      // An empty memory shows the button twice: in the header and in the empty list.
      const dialog = await openDialog(
        page,
        page.getByRole("button", { name: addEntry, exact: true }).first(),
        uiText(pageMessages.addEntryDialogTitle),
      );
      await chooseProperty(dialog, uiText(pageMessages.sourceLocaleLabel), "en-US");
      await chooseProperty(dialog, uiText(pageMessages.targetLocaleLabel), "fr-FR");
      await textField(dialog, uiText(pageMessages.sourceTextLabel)).fill(sourceText);
      await textField(dialog, uiText(pageMessages.targetTextLabel)).fill(targetText);
      await dialog.getByRole("button", { name: addEntry, exact: true }).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await entryRow(page, sourceText).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const entries = Object.values(await snapshotEntries(memory.id));
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText,
        targetText,
        provenance: "manual",
        reviewStatus: "approved",
        createdByUserId: project.userId,
      });

      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, sourceText));
      await openEditorTool(page, "tm");
      const match = await waitForTmMatch(page, targetText);
      await matchPercent(match, 100).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.add.draft
  it(
    "HL-1635: adds a draft with a key in the memory's own languages, after putting back a placeholder it warned about",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Abbrechen", targetText: "Annuler", sourceLocale: "de-DE" },
      ]);
      const before = await snapshotEntries(memory.id);

      await openMemoryPage(page, slug, memory.id);
      const addEntry = uiText(pageMessages.addEntry);
      const dialog = await openDialog(
        page,
        page.getByRole("button", { name: addEntry, exact: true }).first(),
        uiText(pageMessages.addEntryDialogTitle),
      );
      await dialog
        .getByText(uiText(addMemoryEntryDialogMessages.sourceLocaleHint), { exact: true })
        .waitFor({ state: "visible" });
      await textField(dialog, uiText(pageMessages.sourceTextLabel)).fill("Hallo {name}");
      const target = textField(dialog, uiText(pageMessages.targetTextLabel));
      await target.fill("Bonjour ");
      await dialog
        .getByRole("button", {
          name: uiText(placeholderMessages.insert, { token: "{name}" }),
          exact: true,
        })
        .click();
      await vi.waitFor(async () => expect(await target.inputValue()).toBe("Bonjour {name}"));
      await dialog
        .getByText(uiText(placeholderMessages.allMatch, { count: 1 }), { exact: true })
        .waitFor({ state: "visible" });
      await textField(dialog, optionalName(addMemoryEntryDialogMessages.keyLabel)).fill(
        "home.greeting",
      );
      await dialog.getByRole("combobox", { name: uiText(stateMessages.label) }).click();
      await page
        .getByRole("option", { name: uiText(listMessages.reviewPending), exact: true })
        .click();
      await dialog.getByRole("button", { name: addEntry, exact: true }).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await entryRow(page, "Hallo {name}").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const after = await snapshotEntries(memory.id);
      expect(after[entryIds[0]!]).toEqual(before[entryIds[0]!]);
      expect(Object.values(without(after, entryIds))).toEqual([
        expect.objectContaining({
          sourceLocale: "de-DE",
          targetLocale: "fr-FR",
          sourceText: "Hallo {name}",
          targetText: "Bonjour {name}",
          reviewStatus: "pending",
          metadata: { segmentKey: "home.greeting" },
        }),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.form
  it(
    "says everything that is missing in a form at once, and asks before typed text is lost",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Abbrechen", targetText: "Annuler", sourceLocale: "de-DE" },
      ]);

      await openMemoryPage(page, slug, memory.id);
      const addEntry = uiText(pageMessages.addEntry);
      const openForm = () =>
        openDialog(
          page,
          page.getByRole("button", { name: addEntry, exact: true }).first(),
          uiText(pageMessages.addEntryDialogTitle),
        );
      const dialog = await openForm();
      const source = textField(dialog, uiText(pageMessages.sourceTextLabel));
      const target = textField(dialog, uiText(pageMessages.targetTextLabel));
      const submit = dialog.getByRole("button", { name: addEntry, exact: true });
      const mistake = (message: "sourceTextRequired" | "targetTextRequired") =>
        dialog.getByText(uiText(addMemoryEntryDialogMessages[message]), { exact: true });
      const toFix = (count: number) =>
        dialog.getByText(uiText(formDialogMessages.fieldsToFix, { count }), { exact: true });
      const hasFocus = (field: Locator) =>
        field.evaluate((element) => element === document.activeElement);

      // Nothing is marked before the button is pressed.
      await source.waitFor({ state: "visible" });
      expect(await mistake("sourceTextRequired").count()).toBe(0);
      expect(await submit.isEnabled()).toBe(true);

      await submit.click();
      await toFix(2).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await mistake("sourceTextRequired").waitFor({ state: "visible" });
      await mistake("targetTextRequired").waitFor({ state: "visible" });
      await vi.waitFor(async () => expect(await hasFocus(source)).toBe(true));

      await source.fill("Speichern");
      await toFix(1).waitFor({ state: "visible" });
      await mistake("sourceTextRequired").waitFor({ state: "hidden" });
      await submit.click();
      await vi.waitFor(async () => expect(await hasFocus(target)).toBe(true));

      // Closing asks first, and going back keeps what was typed.
      const question = page.getByRole("alertdialog", {
        name: uiText(formDialogMessages.discardTitle),
      });
      await page.keyboard.press("Escape");
      await question
        .getByRole("button", { name: uiText(formDialogMessages.keepEditing), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await question.waitFor({ state: "hidden" });
      expect(await source.inputValue()).toBe("Speichern");

      await dialog
        .getByRole("button", { name: uiText(formDialogMessages.cancel), exact: true })
        .click();
      await question
        .getByRole("button", { name: uiText(formDialogMessages.discard), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(Object.keys(await snapshotEntries(memory.id))).toEqual(entryIds);

      // A form without anything typed closes at once.
      const empty = await openForm();
      expect(await textField(empty, uiText(pageMessages.sourceTextLabel)).inputValue()).toBe("");
      await page.keyboard.press("Escape");
      await empty.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await question.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.review
  it(
    "HL-1662: approves two drafts and rejects one, and the next job reuses only the approved ones",
    async () => {
      const page = getE2ePage();
      // Unlike each other, so none is a close match for another.
      const drafts = {
        invoice: { sourceText: "Download your invoice", targetText: "Télécharger la facture" },
        team: { sourceText: "Everyone in this team", targetText: "Toute l'équipe" },
        password: { sourceText: "Forgot password?", targetText: "Mot de passe perdu" },
        weather: { sourceText: "Sunny with some clouds", targetText: "Soleil et nuages" },
      };
      const { identity, slug, memory, entryIds } = await signInWithMemory(
        page,
        Object.values(drafts).map((draft) => ({ ...draft, reviewStatus: "pending" as const })),
      );
      // Runs the job on the queued pipeline, whose workers are in the stack.
      await enableWorkspaceFlag(identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
      const project = await provisionNativeProjectFixture(identity, "Memory job E2E");
      await attachMemory(project, memory.id);

      await openMemoryPage(page, slug, memory.id);
      await openReviewView(page, uiText(listMessages.reviewTabDrafts, { count: 4 }), {
        shown: 4,
        total: 4,
      });
      await tickEntries(page, [drafts.invoice.sourceText, drafts.team.sourceText]);
      await selectionButton(page, uiText(listMessages.approveSelected)).click();
      await waitForResult(page, uiText(listMessages.bulkApproved, { count: 2 }));
      // Both leave the drafts.
      await waitForShownCount(page, { shown: 2, total: 2 });
      await tickEntries(page, [drafts.password.sourceText]);
      await selectionButton(page, uiText(listMessages.rejectSelected)).click();
      await waitForResult(page, uiText(listMessages.bulkRejected, { count: 1 }));
      await waitForShownCount(page, { shown: 1, total: 1 });

      const reviewed = await snapshotEntries(memory.id);
      expect(entryIds.map((id) => reviewed[id]?.reviewStatus)).toEqual([
        "approved",
        "approved",
        "rejected",
        "pending",
      ]);

      const { secret } = await createApiKey(page, identity);
      const sourcePath = `locales/${randomUUID().slice(0, 8)}/messages.json`;
      const file = await uploadSourceFile(
        secret,
        project.projectId,
        sourcePath,
        JSON.stringify(
          Object.fromEntries(
            Object.entries(drafts).map(([key, { sourceText }]) => [key, sourceText]),
          ),
        ),
      );
      await waitForStrings(secret, project.projectId, sourcePath, 4);
      const { job } = await publicApiJson<{ job: { id: string } }>(secret, "/v1/jobs", 201, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "file",
          projectId: project.projectId,
          fileInput: {
            sourceFileId: file.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        }),
      });
      await vi.waitFor(
        async () => {
          const [row] = await db
            .select({ status: schema.jobs.status })
            .from(schema.jobs)
            .where(eq(schema.jobs.id, job.id));
          expect(["queued", "running"]).not.toContain(row?.status);
          expect(row?.status).toBe("succeeded");
        },
        { ...BACKGROUND_WORK, timeout: 180_000 },
      );

      // The AI mock translates the rest as `[locale] source text`.
      const translations = await readTranslations(project.projectId);
      expect(
        Object.fromEntries(Object.entries(translations).map(([key, { text }]) => [key, text])),
      ).toEqual({
        invoice: drafts.invoice.targetText,
        team: drafts.team.targetText,
        password: `[fr-FR] ${drafts.password.sourceText}`,
        weather: `[fr-FR] ${drafts.weather.sourceText}`,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.review.many
  it(
    "HL-1662: approves every entry that matches a search and a language, on every page, and no other",
    async () => {
      const page = getE2ePage();
      const matching = PAGE_SIZE + 10;
      const line = (index: number, entry: Partial<SeedEntry> = {}): SeedEntry => ({
        sourceText: `Invoice line ${index}`,
        targetText: `Ligne de facture ${index}`,
        reviewStatus: "pending",
        ...entry,
      });
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        ...Array.from({ length: matching }, (_, index) => line(index + 1)),
        // Each of these misses one filter: the language, the search or the review state.
        line(1, { targetLocale: "de-DE", targetText: "Rechnungszeile 1" }),
        line(2, { targetLocale: "de-DE", targetText: "Rechnungszeile 2" }),
        { sourceText: "Receipt total", targetText: "Total du reçu", reviewStatus: "pending" },
        line(901, { reviewStatus: "rejected" }),
        line(902, { reviewStatus: "approved" }),
      ]);
      const matchingIds = entryIds.slice(0, matching);
      const before = await snapshotEntries(memory.id);

      await openMemoryPage(page, slug, memory.id);
      await waitForShownCount(page, { shown: PAGE_SIZE, total: matching + 5 });
      const searchLabel = uiText(listMessages.searchLabel);
      await page.getByRole("button", { name: searchLabel, exact: true }).click();
      await page.getByRole("searchbox", { name: searchLabel, exact: true }).fill("Invoice line");
      await waitForShownCount(page, { shown: PAGE_SIZE, total: matching + 4 });

      await chooseListFilter(
        page,
        listMessages.targetLocaleLabel,
        formatLocaleOptionLabel({ formatMessage: (message) => uiText(message) }, "fr-FR"),
      );
      await waitForShownCount(page, { shown: PAGE_SIZE, total: matching + 2 });

      // The tab counts every draft of the memory, whatever the other filters are.
      await openReviewView(page, uiText(listMessages.reviewTabDrafts, { count: matching + 3 }), {
        shown: PAGE_SIZE,
        total: matching,
      });
      await page
        .getByRole("checkbox", { name: uiText(listMessages.selectAllAria), exact: true })
        .click();
      await selectAllRows(page, matching);
      await selectionBar(page, matching).waitFor({ state: "visible" });
      expect(await snapshotEntries(memory.id)).toEqual(before);

      await selectionButton(page, uiText(listMessages.approveSelected)).click();
      await waitForResult(page, uiText(listMessages.bulkApproved, { count: matching }));
      const after = await snapshotEntries(memory.id);
      expect(matchingIds.filter((id) => after[id]?.reviewStatus !== "approved")).toEqual([]);
      expect(without(after, matchingIds)).toEqual(without(before, matchingIds));
      expect(Object.keys(after)).toEqual(Object.keys(before));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.review.draft
  it(
    "HL-1639: returns approved entries to draft, and changes nothing when one was edited meanwhile",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Sign out", targetText: "Se déconnecter" },
        { sourceText: "Log in", targetText: "Se connecter" },
        { sourceText: "Save changes", targetText: "Enregistrer" },
      ]);

      await openMemoryPage(page, slug, memory.id);
      await tickEntries(page, ["Sign out", "Save changes"]);
      // Someone else saves an entry after this page read it.
      await db
        .update(schema.memoryEntries)
        .set({ targetText: "Quitter", version: 2 })
        .where(eq(schema.memoryEntries.id, entryIds[0]!));
      const edited = await snapshotEntries(memory.id);
      const returnToDraft = selectionButton(page, uiText(listMessages.returnSelectedToDraft));
      const refused = page.waitForResponse((response) =>
        response.url().endsWith("/entries/bulk-review"),
      );
      await returnToDraft.click();
      expect((await refused).status()).toBe(409);
      expect(await snapshotEntries(memory.id)).toEqual(edited);

      await openMemoryPage(page, slug, memory.id);
      await tickEntries(page, ["Sign out", "Save changes"]);
      await returnToDraft.click();
      await waitForResult(page, uiText(listMessages.bulkReturnedToDraft, { count: 2 }));
      const after = await snapshotEntries(memory.id);
      expect(entryIds.map((id) => after[id]?.reviewStatus)).toEqual([
        "pending",
        "approved",
        "pending",
      ]);
      expect(after[entryIds[0]!]?.targetText).toBe("Quitter");
      expect(after[entryIds[1]!]).toEqual(edited[entryIds[1]!]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.export.selected
  it(
    "HL-1639: exports the ticked entries, and before a delete every entry that matches on every page",
    async () => {
      const page = getE2ePage();
      const matching = PAGE_SIZE + 5;
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        ...Array.from({ length: matching }, (_, index) => ({
          sourceText: `Invoice line ${index + 1}`,
          targetText: `Ligne de facture ${index + 1}`,
          // The file holds every status, because a person chose the entries.
          reviewStatus: index % 2 === 0 ? ("approved" as const) : ("pending" as const),
        })),
        { sourceText: "Receipt total", targetText: "Total du reçu" },
        { sourceText: "Receipt date", targetText: "Date du reçu", reviewStatus: "rejected" },
      ]);
      const before = await snapshotEntries(memory.id);
      const content = await readMemoryContent(memory.id);

      await openMemoryPage(page, slug, memory.id);
      await waitForShownCount(page, { shown: PAGE_SIZE, total: matching + 2 });
      const searchLabel = uiText(listMessages.searchLabel);
      await page.getByRole("button", { name: searchLabel, exact: true }).click();
      const search = page.getByRole("searchbox", { name: searchLabel, exact: true });
      await search.fill("Receipt");
      await waitForShownCount(page, { shown: 2, total: 2 });
      await tickEntries(page, ["Receipt date"]);
      await selectionButton(page, uiText(listMessages.exportSelected)).click();
      expect(await downloadSelection(page, "csv", 1)).toEqual(
        content.filter(({ sourceText }) => sourceText === "Receipt date"),
      );

      await search.fill("Invoice line");
      await waitForShownCount(page, { shown: PAGE_SIZE, total: matching });
      await page
        .getByRole("checkbox", { name: uiText(listMessages.selectAllAria), exact: true })
        .click();
      await selectAllRows(page, matching);
      await selectionButton(page, uiText(listMessages.deleteSelected)).click();
      const deleteDialog = page.getByRole("alertdialog", {
        name: uiText(listMessages.confirmBulkDeleteTitle, { count: matching }),
        exact: true,
      });
      await deleteDialog
        .getByText(
          uiText(listMessages.deleteScope, {
            count: matching,
            total: matching,
            locales: uiText(listMessages.deleteScopeAllLocales),
          }),
          { exact: true },
        )
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await deleteDialog
        .getByRole("button", { name: uiText(listMessages.exportSelected), exact: true })
        .click();
      expect(await downloadSelection(page, "tmx", matching)).toEqual(
        content.filter(({ sourceText }) => sourceText.startsWith("Invoice line")),
      );
      expect(await snapshotEntries(memory.id), "an export changes nothing").toEqual(before);

      // The delete dialog is back, for the same entries.
      await confirmDelete(page, matching);
      expect(await snapshotEntries(memory.id)).toEqual(
        without(before, entryIds.slice(0, matching)),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.tidy
  it(
    "HL-1662: cleans up rejected entries and entries that copy the source, as many as the dialog says",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Sign out", targetText: "Sortir", reviewStatus: "rejected" },
        { sourceText: "Log in", targetText: "Entrer", reviewStatus: "rejected" },
        // Rejected and a copy, so the first clean up takes it.
        { sourceText: "Reset", targetText: "Reset", reviewStatus: "rejected" },
        { sourceText: "Email", targetText: "Email" },
        { sourceText: "Dashboard", targetText: "Dashboard", reviewStatus: "pending" },
        { sourceText: "Save changes", targetText: "Enregistrer" },
        // Not a copy: the case differs.
        { sourceText: "Menu", targetText: "menu", reviewStatus: "pending" },
      ]);
      const before = await snapshotEntries(memory.id);
      const rejected = entryIds.slice(0, 3);
      const copies = entryIds.slice(3, 5);

      await openMemoryPage(page, slug, memory.id);
      await chooseCleanup(page, uiText(listMessages.cleanupRejected, { count: 3 }));
      await confirmDelete(page, 3);
      const withoutRejected = await snapshotEntries(memory.id);
      expect(removedIds(before, withoutRejected).toSorted()).toEqual(rejected.toSorted());
      expect(withoutRejected).toEqual(without(before, rejected));

      await chooseCleanup(page, uiText(listMessages.cleanupSameAsSource, { count: 2 }));
      await confirmDelete(page, 2);
      expect(await snapshotEntries(memory.id)).toEqual(without(before, [...rejected, ...copies]));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.tidy
  it(
    "HL-1662: changes nothing when a bulk delete is cancelled, and deletes only the ticked entries when it is not",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Sign out", targetText: "Se déconnecter" },
        { sourceText: "Log in", targetText: "Se connecter" },
        { sourceText: "Save changes", targetText: "Enregistrer" },
      ]);
      const before = await snapshotEntries(memory.id);

      await openMemoryPage(page, slug, memory.id);
      await tickEntries(page, ["Sign out", "Log in"]);
      const deleteSelected = selectionButton(page, uiText(listMessages.deleteSelected));
      await deleteSelected.click();
      const dialog = page.getByRole("alertdialog", {
        name: uiText(listMessages.confirmBulkDeleteTitle, { count: 2 }),
        exact: true,
      });
      await dialog
        .getByRole("button", { name: uiText(deleteDialogMessages.cancel), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await dialog.waitFor({ state: "hidden" });
      await waitForSettledPage(page);
      expect(await snapshotEntries(memory.id)).toEqual(before);

      await deleteSelected.click();
      await confirmDelete(page, 2);
      expect(await snapshotEntries(memory.id)).toEqual(without(before, entryIds.slice(0, 2)));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.replace
  it(
    "finds a word in the translations of the filtered entries, shows each change, and replaces it",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Open your basket", targetText: "Ouvrir votre panier" },
        { sourceText: "Your basket is empty", targetText: "Panier vide", reviewStatus: "pending" },
        // Not the whole word.
        { sourceText: "Basket maker", targetText: "Panieriste" },
        { sourceText: "Save changes", targetText: "Enregistrer" },
        { sourceText: "Old basket", targetText: "Ancien panier", reviewStatus: "rejected" },
      ]);
      const before = await snapshotEntries(memory.id);

      await openMemoryPage(page, slug, memory.id);
      const openReplace = async () => {
        await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.findReplaceAction));
        const dialog = page.getByRole("dialog", {
          name: uiText(replaceMessages.title),
          exact: true,
        });
        await textField(dialog, uiText(replaceMessages.findLabel)).fill("panier");
        await textField(dialog, uiText(replaceMessages.replaceLabel)).fill("sac");
        await dialog.getByRole("checkbox", { name: uiText(replaceMessages.wholeWord) }).click();
        await dialog
          .getByRole("button", { name: uiText(replaceMessages.find), exact: true })
          .click();
        return dialog;
      };
      const replaceIn = (count: number) => uiText(replaceMessages.replace, { count });

      // With the list on its drafts, only the draft changes.
      await openReviewView(page, uiText(listMessages.reviewTabDrafts, { count: 1 }), {
        shown: 1,
        total: 1,
      });
      let dialog = await openReplace();
      await dialog.locator("ins").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await changedWords(dialog, "del")).toEqual(["Panier"]);
      expect(await changedWords(dialog, "ins")).toEqual(["sac"]);
      expect(await snapshotEntries(memory.id), "finding changes nothing").toEqual(before);
      await dialog.getByRole("button", { name: replaceIn(1), exact: true }).click();
      await waitForResult(page, uiText(replaceMessages.replaced, { count: 1 }));

      dialog = await openReplace();
      await dialog
        .getByRole("checkbox", { name: uiText(replaceMessages.onlyFiltered), exact: true })
        .click();
      await dialog.getByRole("button", { name: uiText(replaceMessages.find), exact: true }).click();
      await dialog.getByRole("button", { name: replaceIn(2), exact: true }).click();
      await waitForResult(page, uiText(replaceMessages.replaced, { count: 2 }));

      const after = await snapshotEntries(memory.id);
      expect(entryIds.map((id) => [after[id]?.targetText, after[id]?.reviewStatus])).toEqual([
        // Changed wording waits for a review, whatever the state was.
        ["Ouvrir votre sac", "pending"],
        ["sac vide", "pending"],
        ["Panieriste", "approved"],
        ["Enregistrer", "approved"],
        ["Ancien sac", "pending"],
      ]);
      expect(entryIds.slice(2, 4).map((id) => after[id])).toEqual(
        entryIds.slice(2, 4).map((id) => before[id]),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.replace.both
  it(
    "HL-1640: replaces a name in both texts of one language, and leaves placeholders and newer edits alone",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Open Acme", targetText: "Ouvrir Acme" },
        // The name is in a placeholder too, so the entry stays as it is.
        { sourceText: "Acme: {Acme}", targetText: "Acme : {Acme}" },
        { sourceText: "Pay with Acme", targetText: "Payer avec Acme" },
        { sourceText: "Open Acme", targetText: "Acme öffnen", targetLocale: "de-DE" },
        { sourceText: "Save changes", targetText: "Enregistrer" },
      ]);
      const before = await snapshotEntries(memory.id);

      await openMemoryPage(page, slug, memory.id);
      const openPreview = async () => {
        await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.findReplaceAction));
        const dialog = page.getByRole("dialog", {
          name: uiText(replaceMessages.title),
          exact: true,
        });
        await textField(dialog, uiText(replaceMessages.findLabel)).fill("Acme");
        await textField(dialog, uiText(replaceMessages.replaceLabel)).fill("Nova");
        await dialog
          .getByRole("combobox", { name: uiText(replaceMessages.fieldLabel), exact: true })
          .click();
        await page
          .getByRole("option", { name: uiText(replaceMessages.fieldBoth), exact: true })
          .click();
        await chooseLocale(dialog, uiText(replaceMessages.localeLabel), "fr-FR");
        await dialog
          .getByRole("button", { name: uiText(replaceMessages.find), exact: true })
          .click();
        await dialog.locator("ins").first().waitFor({ timeout: UI_TIMEOUT_MS });
        // Both texts of the two French entries without a placeholder.
        expect(await changedWords(dialog, "ins")).toEqual(["Nova", "Nova", "Nova", "Nova"]);
        await dialog
          .getByText(uiText(replaceMessages.previewSkippedMarkup, { count: 1 }), { exact: true })
          .waitFor({ state: "visible" });
        return dialog;
      };

      let dialog = await openPreview();
      await dialog
        .getByRole("button", { name: uiText(formDialogMessages.cancel), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      await waitForSettledPage(page);
      expect(await snapshotEntries(memory.id), "cancelling changes nothing").toEqual(before);

      dialog = await openPreview();
      // Someone else saves one of the two entries after the preview.
      await db
        .update(schema.memoryEntries)
        .set({ targetText: "Régler avec Acme", version: 2, updatedAt: sql`clock_timestamp()` })
        .where(eq(schema.memoryEntries.id, entryIds[2]!));
      const edited = await snapshotEntries(memory.id);
      await dialog
        .getByRole("button", { name: uiText(replaceMessages.replace, { count: 2 }), exact: true })
        .click();
      await waitForResult(page, uiText(replaceMessages.replaced, { count: 1 }));

      const after = await snapshotEntries(memory.id);
      expect(after[entryIds[0]!]).toMatchObject({
        sourceText: "Open Nova",
        targetText: "Ouvrir Nova",
        reviewStatus: "pending",
        version: 2,
      });
      expect(without(after, [entryIds[0]!])).toEqual(without(edited, [entryIds[0]!]));
      const events = await db
        .select({
          eventType: schema.memoryEntryEvents.eventType,
          changedFields: schema.memoryEntryEvents.changedFields,
        })
        .from(schema.memoryEntryEvents)
        .where(eq(schema.memoryEntryEvents.memoryId, memory.id));
      expect(events).toEqual([
        { eventType: "updated", changedFields: ["sourceText", "targetText", "reviewStatus"] },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.edit
  it(
    "HL-1662: edits an entry, and its change history says what happened and who did it",
    async () => {
      const page = getE2ePage();
      const { identity, slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Save changes", targetText: "Sauver", reviewStatus: "pending" },
        { sourceText: "Cancel", targetText: "Annuler" },
      ]);
      const { userId } = await localIds(identity);
      const [person] = await db
        .select({ firstName: schema.users.firstName, lastName: schema.users.lastName })
        .from(schema.users)
        .where(eq(schema.users.id, userId));
      const name = [person?.firstName, person?.lastName].filter(Boolean).join(" ");
      expect(name).not.toBe("");
      const before = await snapshotEntries(memory.id);

      await openMemoryPage(page, slug, memory.id);
      const details = await openEntryDetails(page, "Save changes");
      await details
        .getByRole("button", { name: uiText(detailMessages.edit), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await textField(details, uiText(detailMessages.targetTextLabel)).fill("Enregistrer");
      await textField(details, uiText(detailMessages.contextLabel)).fill("Button of a form");
      await details.getByRole("button", { name: uiText(detailMessages.save), exact: true }).click();
      await waitForDone(page, doneMarkMessages.saved);

      const edited = await snapshotEntries(memory.id);
      expect(edited[entryIds[0]!]).toMatchObject({
        sourceText: "Save changes",
        targetText: "Enregistrer",
        reviewStatus: "pending",
        version: 2,
        modifiedByUserId: userId,
        metadata: { context: "Button of a form" },
      });
      expect(edited[entryIds[1]!]).toEqual(before[entryIds[1]!]);

      await openMemoryPage(page, slug, memory.id);
      await tickEntries(page, ["Save changes"]);
      await selectionButton(page, uiText(listMessages.approveSelected)).click();
      await waitForResult(page, uiText(listMessages.bulkApproved, { count: 1 }));

      // The history is the details' only list, newest first.
      const reopened = await openEntryDetails(page, "Save changes");
      await vi.waitFor(async () => {
        const history = await reopened.getByRole("listitem").allInnerTexts();
        expect(history).toEqual([
          expect.stringContaining(uiText(historyMessages.reviewed, { name })),
          expect.stringContaining(uiText(historyMessages.updated, { name })),
          expect.stringContaining(uiText(historyMessages.version, { version: 1 })),
        ]);
      }, SAVED);
      const events = await db
        .select({
          type: schema.memoryEntryEvents.eventType,
          actor: schema.memoryEntryEvents.actorUserId,
          version: schema.memoryEntryEvents.version,
        })
        .from(schema.memoryEntryEvents)
        .where(eq(schema.memoryEntryEvents.memoryEntryId, entryIds[0]!))
        .orderBy(schema.memoryEntryEvents.occurredAt);
      expect(events.filter(({ type }) => type !== "created")).toEqual([
        { type: "updated", actor: userId, version: 2 },
        { type: "reviewed", actor: userId, version: 3 },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.edit.draft
  it(
    "HL-1635: sends an approved entry back to draft when it is edited, and refuses an edit made on an old version",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Save changes", targetText: "Sauver" },
      ]);
      const entryId = entryIds[0]!;

      const auth = await openMemoryPage(page, slug, memory.id);
      const details = await openEntryDetails(page, "Save changes");
      const button = (name: string) => details.getByRole("button", { name, exact: true });
      await button(uiText(detailMessages.edit)).click({ timeout: UI_TIMEOUT_MS });
      await details
        .getByText(uiText(stateMessages.effectKeepApproved), { exact: true })
        .waitFor({ state: "visible" });
      await details
        .getByRole("radio", { name: uiText(listMessages.reviewPending), exact: true })
        .click();
      await details
        .getByText(uiText(stateMessages.effectBackToDraft), { exact: true })
        .waitFor({ state: "visible" });
      const target = textField(details, uiText(detailMessages.targetTextLabel));
      await target.fill("Enregistrer");

      // Someone else saves first.
      const other = await callGoSvc(
        auth,
        "PATCH",
        goSvcOrgUrl(auth, slug, "translation-memories", memory.id, "entries", entryId),
        { expectedVersion: 1, targetText: "Sauvegarder" },
      );
      expect(other.status).toBe(200);
      await button(uiText(detailMessages.save)).click();
      await details
        .getByText(uiText(detailMessages.staleConflict))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await snapshotEntries(memory.id))[entryId]).toMatchObject({
        targetText: "Sauvegarder",
        reviewStatus: "approved",
        version: 2,
      });

      await button(uiText(detailMessages.loadLatest)).click();
      await details
        .getByText("Sauvegarder", { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await button(uiText(detailMessages.edit)).click({ timeout: UI_TIMEOUT_MS });
      await target.fill("Enregistrer");
      await details
        .getByRole("radio", { name: uiText(listMessages.reviewPending), exact: true })
        .click();
      await button(uiText(detailMessages.save)).click();
      await waitForDone(page, doneMarkMessages.saved);
      expect((await snapshotEntries(memory.id))[entryId]).toMatchObject({
        targetText: "Enregistrer",
        reviewStatus: "pending",
        version: 3,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.edit.restore
  it(
    "HL-1637: restores an earlier version as a new draft, keeps the versions between, and refuses it on an old version",
    async () => {
      const page = getE2ePage();
      const { identity, slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Basket", targetText: "Panier" },
      ]);
      const { userId } = await localIds(identity);
      const [person] = await db
        .select({ firstName: schema.users.firstName, lastName: schema.users.lastName })
        .from(schema.users)
        .where(eq(schema.users.id, userId));
      const name = [person?.firstName, person?.lastName].filter(Boolean).join(" ");
      const entryId = entryIds[0]!;
      const auth = await openMemoryPage(page, slug, memory.id);
      const entryUrl = goSvcOrgUrl(
        auth,
        slug,
        "translation-memories",
        memory.id,
        "entries",
        entryId,
      );
      const save = async (expectedVersion: number, targetText: string) => {
        const saved = await callGoSvc(auth, "PATCH", entryUrl, { expectedVersion, targetText });
        expect(saved.status).toBe(200);
      };
      await save(1, "Corbeille");

      const details = await openEntryDetails(page, "Basket");
      const restoreFirst = details
        .getByRole("listitem")
        .filter({ hasText: uiText(historyMessages.version, { version: 1 }) })
        .getByRole("button", { name: uiText(detailMessages.restoreVersion), exact: true });
      await restoreFirst.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await changedWords(details, "del")).toEqual(["Panier"]);
      expect(await changedWords(details, "ins")).toEqual(["Corbeille"]);

      // Someone else saves first, so nothing is restored.
      await save(2, "Sac");
      await restoreFirst.click();
      await details
        .getByText(uiText(detailMessages.staleConflict))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await snapshotEntries(memory.id))[entryId]).toMatchObject({
        targetText: "Sac",
        reviewStatus: "approved",
        version: 3,
      });

      await details
        .getByRole("button", { name: uiText(detailMessages.loadLatest), exact: true })
        .click();
      await restoreFirst.click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, doneMarkMessages.restored);
      expect((await snapshotEntries(memory.id))[entryId]).toMatchObject({
        targetText: "Panier",
        reviewStatus: "pending",
        version: 4,
        modifiedByUserId: userId,
      });
      const versions = await db
        .select({
          version: schema.memoryEntryVersions.version,
          targetText: schema.memoryEntryVersions.targetText,
        })
        .from(schema.memoryEntryVersions)
        .where(eq(schema.memoryEntryVersions.memoryEntryId, entryId))
        .orderBy(schema.memoryEntryVersions.version);
      expect(versions).toEqual([
        { version: 1, targetText: "Panier" },
        { version: 2, targetText: "Corbeille" },
        { version: 3, targetText: "Sac" },
      ]);
      await details
        .getByText(uiText(historyMessages.restored, { name, version: 1 }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.tidy.differing
  it(
    "archives the drafts beside an approved translation, then asks which approved translation to keep",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Save", targetText: "Enregistrer", externalKey: "save" },
        {
          sourceText: "Save",
          targetText: "Sauver",
          reviewStatus: "pending",
          externalKey: "save.2",
        },
        { sourceText: "Open", targetText: "Ouvrir", externalKey: "open" },
        { sourceText: "Open", targetText: "Ouvert", externalKey: "open.2" },
        { sourceText: "Close", targetText: "Fermer", externalKey: "close" },
      ]);
      const [, draft, kept, other] = entryIds as [string, string, string, string, string];
      const archivedIds = async () =>
        Object.values(await snapshotEntries(memory.id))
          .filter(({ reviewStatus }) => reviewStatus === "archived")
          .map(({ id }) => id)
          .toSorted();
      const waitForArchived = (ids: string[]) =>
        vi.waitFor(async () => expect(await archivedIds()).toEqual(ids.toSorted()), {
          timeout: UI_TIMEOUT_MS,
        });

      await openMemoryPage(page, slug, memory.id);
      await chooseCleanup(page, uiText(listMessages.cleanupDiffering));
      await page
        .getByRole("button", { name: uiText(archiveDraftsOfferMessages.archive, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      await waitForArchived([draft]);

      // Two approved translations: nothing is chosen for people.
      await page
        .getByRole("heading", { name: uiText(textQuestionMessages.question, { text: "Open" }) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const choice = page.getByRole("radio", { name: "Ouvrir" });
      expect(await choice.isChecked()).toBe(false);
      await choice.click();
      await page
        .getByRole("button", { name: uiText(textQuestionMessages.keep, { count: 1 }) })
        .click();
      await waitForArchived([draft, other]);

      await page.getByRole("button", { name: uiText(textListMessages.undo) }).click();
      await waitForArchived([draft]);
      expect((await snapshotEntries(memory.id))[kept]!.reviewStatus).toBe("approved");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.tidy.orphans
  it(
    "lists the entries of a deleted project, a removed string and a changed string, and deletes only the ticked ones",
    async () => {
      const page = getE2ePage();
      const { identity, slug, memory } = await signInWithMemory(page);
      const project = await provisionNativeProjectFixture(identity, "Orphans E2E");
      const { organizationId, projectId } = project;
      await db.insert(schema.projectTranslationKeys).values(
        [
          { key: "save", sourceText: "Save" },
          { key: "title", sourceText: "Welcome back" },
        ].map(({ key, sourceText }) => ({
          organizationId,
          projectId,
          key,
          sourceText,
          normalizedSourceText: sourceText.toLowerCase(),
        })),
      );
      const from = { projectId, provenance: "approved_job" };
      const entryIds = await seedEntries(memory.id, [
        { sourceText: "Save", targetText: "Enregistrer", stringKey: "save", ...from },
        { sourceText: "Welcome", targetText: "Bienvenue", stringKey: "title", ...from },
        { sourceText: "Send a fax", targetText: "Envoyer un fax", stringKey: "fax", ...from },
        { sourceText: "Join the beta", targetText: "Rejoindre la bêta", stringKey: "b", ...from },
        {
          sourceText: "Old campaign",
          targetText: "Ancienne campagne",
          stringKey: "campaign",
          provenance: "approved_job",
          projectId: `project_${randomUUID()}`,
        },
        // Added by hand, so it had no string to lose.
        { sourceText: "Thank you", targetText: "Merci" },
      ]);
      const [, , fax] = entryIds as [string, string, string, string, string, string];
      const before = await snapshotEntries(memory.id);

      await openMemoryPage(page, slug, memory.id);
      await chooseCleanup(page, uiText(listMessages.cleanupOrphans));
      const view = (message: MessageDescriptor, count: number) =>
        page.getByRole("button", { name: uiText(message, { count }), exact: true });
      await view(orphansPageMessages.projectDeleted, 1).waitFor({ timeout: UI_TIMEOUT_MS });
      await page.getByText("Ancienne campagne").waitFor({ timeout: UI_TIMEOUT_MS });

      // The old wording beside the new one.
      await view(orphansPageMessages.textChanged, 1).click();
      await page.getByText("Bienvenue").waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await changedWords(page.locator("table"), "ins")).toEqual(["back"]);

      await view(orphansPageMessages.textRemoved, 2).click();
      const checkbox = page.getByRole("checkbox", {
        name: uiText(orphansPageMessages.selectEntry, { text: "Send a fax" }),
      });
      await checkbox.waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await checkbox.isChecked()).toBe(false);
      expect(await page.getByText("Merci").count()).toBe(0);
      await checkbox.click();
      await selectionButton(page, uiText(orphansPageMessages.delete)).click();
      await confirmDelete(page, 1);

      await view(orphansPageMessages.textRemoved, 1).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await snapshotEntries(memory.id)).toEqual(without(before, [fax]));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.tidy.unused
  it(
    "HL-1637: shows how often entries were suggested, and filters those that nobody was offered for six months",
    async () => {
      const page = getE2ePage();
      const { slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Often used", targetText: "Souvent" },
        { sourceText: "Used long ago", targetText: "Jadis" },
        { sourceText: "Never used", targetText: "Jamais" },
        // Added a moment ago, so it has not had six months to be used.
        { sourceText: "New entry", targetText: "Nouveau" },
      ]);
      const monthsAgo = (months: number) => {
        const date = new Date();
        date.setMonth(date.getMonth() - months);
        return date;
      };
      await db
        .update(schema.memoryEntries)
        .set({ createdAt: monthsAgo(12) })
        .where(inArray(schema.memoryEntries.id, entryIds.slice(0, 3)));
      await db.insert(schema.memoryEntryUsage).values([
        {
          memoryEntryId: entryIds[0]!,
          suggestedCount: 128,
          firstSuggestedAt: monthsAgo(8),
          lastSuggestedAt: new Date(),
        },
        {
          memoryEntryId: entryIds[1]!,
          suggestedCount: 7,
          firstSuggestedAt: monthsAgo(8),
          lastSuggestedAt: monthsAgo(7),
        },
      ]);

      await openMemoryPage(page, slug, memory.id);
      await entryRow(page, "Often used")
        .getByText("128", { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const details = await openEntryDetails(page, "Often used");
      await details
        .getByText(uiText(detailMessages.usageCount, { count: 128 }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.keyboard.press("Escape");
      await details.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      await chooseListFilter(page, listMessages.usageLabel, uiText(listMessages.neverSuggested));
      await entryButton(page, "Often used").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await entryButton(page, "Used long ago").waitFor({ state: "visible" });
      await entryButton(page, "Never used").waitFor({ state: "visible" });
      expect(await entryButton(page, "New entry").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.tidy.save
  it(
    "saves a review state, a search and a language as a view, and opens it in another memory",
    async () => {
      const page = getE2ePage();
      const german = { targetLocale: "de-DE", reviewStatus: "pending" } as const;
      const { slug, organizationId, memory } = await signInWithMemory(page, [
        { sourceText: "Invoice draft", targetText: "Facture", reviewStatus: "pending" },
        { sourceText: "Invoice approved", targetText: "Facture" },
        { sourceText: "Invoice German", targetText: "Rechnung", ...german },
        { sourceText: "Receipt draft", targetText: "Reçu", reviewStatus: "pending" },
      ]);
      await openMemoryPage(page, slug, memory.id);
      await waitForShownCount(page, { shown: 4, total: 4 });
      const searchLabel = uiText(listMessages.searchLabel);
      await page.getByRole("button", { name: searchLabel, exact: true }).click();
      await page.getByRole("searchbox", { name: searchLabel, exact: true }).fill("Invoice");
      await waitForShownCount(page, { shown: 3, total: 3 });
      await chooseListFilter(
        page,
        listMessages.targetLocaleLabel,
        formatLocaleOptionLabel({ formatMessage: (message) => uiText(message) }, "fr-FR"),
      );
      await openReviewView(page, uiText(listMessages.reviewTabDrafts, { count: 3 }), {
        shown: 1,
        total: 1,
      });

      await saveViewButton(page).click();
      const newView = viewForm(page);
      await newView.name.fill("French invoices");
      await pickViewIcon(page, { icon: "translate", color: "Periwinkle" });
      await newView.create.click();
      await savedView(page, "French invoices", { open: true }).waitFor();

      const other = await seedMemory(organizationId);
      await seedEntries(other.id, [
        { sourceText: "Invoice total", targetText: "Total", reviewStatus: "pending" },
        { sourceText: "Invoice number", targetText: "Rechnungsnummer", ...german },
        { sourceText: "Invoice date", targetText: "Date" },
      ]);
      await openMemoryPage(page, slug, other.id);
      await waitForShownCount(page, { shown: 3, total: 3 });
      await savedView(page, "French invoices").click();
      await savedView(page, "French invoices", { open: true }).waitFor();
      await waitForShownCount(page, { shown: 1, total: 1 });
      await entryButton(page, "Invoice total").waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.review.roles
  it(
    "HL-1662: lets a reviewer review but not delete, and a translator do neither, in the app and the API",
    async () => {
      const page = getE2ePage();
      const { identity, slug, memory, entryIds } = await signInWithMemory(page, [
        { sourceText: "Save changes", targetText: "Enregistrer", reviewStatus: "pending" },
        { sourceText: "Sign out", targetText: "Sortir", reviewStatus: "pending" },
      ]);
      const [saveId, logOutId] = entryIds;
      const signInAs = async (role: "translator" | "reviewer") => {
        const member = await provisionWorkspaceMember(identity, role);
        await page.context().clearCookies();
        await loginAsIdentity(page, member);
        const auth = await openMemoryPage(page, slug, memory.id);
        await entryRow(page, "Save changes").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await waitForSettledPage(page);
        const url = (...path: string[]) =>
          goSvcOrgUrl(auth, slug, "translation-memories", memory.id, ...path);
        return {
          review: (id: string, version: number, reviewStatus: string) =>
            callGoSvc(auth, "POST", url("entries", "bulk-review"), {
              entries: [{ id, version }],
              reviewStatus,
            }),
          deletions: async (id: string) => [
            await callGoSvc(auth, "POST", url("entries", "bulk-delete"), { entryIds: [id] }),
            await callGoSvc(auth, "DELETE", url("entries", id)),
            await callGoSvc(auth, "DELETE", url()),
          ],
        };
      };
      const before = await snapshotEntries(memory.id);

      // A translator reads the list. Ticked entries can be exported, and not changed.
      const translator = await signInAs("translator");
      await tickEntries(page, ["Save changes"]);
      expect(await selectionActions(page)).toEqual([uiText(listMessages.exportSelected)]);
      const details = await openEntryDetails(page, "Save changes");
      await details
        .getByText(uiText(detailMessages.askToChange), { exact: true })
        .waitFor({ state: "visible" });
      expect(
        await details
          .getByRole("button", { name: uiText(detailMessages.edit), exact: true })
          .count(),
      ).toBe(0);
      const translatorReview = await translator.review(saveId!, 1, "approved");
      expect(translatorReview.status).toBe(403);
      expect(translatorReview.text).toContain("memory_action_unauthorized");
      expect((await translator.deletions(saveId!)).map(({ status }) => status)).toEqual([
        403, 403, 403,
      ]);
      expect(await snapshotEntries(memory.id)).toEqual(before);

      const reviewer = await signInAs("reviewer");
      await tickEntries(page, ["Save changes"]);
      expect(await selectionButton(page, uiText(listMessages.deleteSelected)).count()).toBe(0);
      await selectionButton(page, uiText(listMessages.approveSelected)).click();
      await waitForResult(page, uiText(listMessages.bulkApproved, { count: 1 }));
      expect((await reviewer.review(logOutId!, 1, "rejected")).status).toBe(200);
      // A reviewer can change an entry's state in its details, but not its text.
      await openMemoryPage(page, slug, memory.id);
      const reviewDetails = await openEntryDetails(page, "Sign out");
      await reviewDetails
        .getByRole("button", { name: uiText(detailMessages.changeReviewState), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      expect(await reviewDetails.getByRole("textbox").count()).toBe(0);
      expect((await reviewer.deletions(saveId!)).map(({ status }) => status)).toEqual([
        403, 403, 403,
      ]);
      const after = await snapshotEntries(memory.id);
      expect(Object.keys(after)).toEqual(Object.keys(before));
      expect(entryIds.map((id) => after[id]?.reviewStatus)).toEqual(["approved", "rejected"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.synced
  it(
    "HL-1662: keeps a memory synced from a provider read-only, even for an admin",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const slug = identity.organizationSlug;
      const { organizationId } = await localIds(identity);
      const memory = await seedRoleMemory(organizationId, { source: "external_tms" });
      const [entryId] = await seedEntries(memory.id, [
        { sourceText: "Save changes", targetText: "Enregistrer", reviewStatus: "pending" },
      ]);
      const before = await snapshotEntries(memory.id);

      const auth = await openMemoryPage(page, slug, memory.id);
      await entryRow(page, "Save changes").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await waitForSettledPage(page);
      await tickEntries(page, ["Save changes"]);
      expect(await selectionActions(page)).toEqual([uiText(listMessages.exportSelected)]);
      expect(
        await page
          .getByRole("button", { name: uiText(pageMessages.addEntry), exact: true })
          .count(),
      ).toBe(0);
      await memoryMenuButton(page).click();
      const menuItem = (name: string) => page.getByRole("menuitem", { name, exact: true });
      await menuItem(uiText(pageMessages.exportAction)).waitFor({ state: "visible" });
      for (const message of [
        pageMessages.editDetails,
        pageMessages.importAction,
        listMessages.cleanupLabel,
        pageMessages.deleteMemory,
      ]) {
        expect(await menuItem(uiText(message)).count()).toBe(0);
      }
      await page.keyboard.press("Escape");
      await menuItem(uiText(pageMessages.exportAction)).waitFor({ state: "hidden" });
      const details = await openEntryDetails(page, "Save changes");
      await details
        .getByText(uiText(detailMessages.askToChange), { exact: true })
        .waitFor({ state: "visible" });

      const url = (...path: string[]) =>
        goSvcOrgUrl(auth, slug, "translation-memories", memory.id, ...path);
      const refusals = [
        await callGoSvc(auth, "POST", url("entries"), {
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceText: "Sign out",
          targetText: "Quitter",
        }),
        await callGoSvc(auth, "PATCH", url("entries", entryId!), {
          expectedVersion: 1,
          targetText: "Sauver",
        }),
        await callGoSvc(auth, "DELETE", url("entries", entryId!)),
        await callGoSvc(auth, "POST", url("entries", "bulk-review"), {
          entries: [{ id: entryId, version: 1 }],
          reviewStatus: "approved",
        }),
        await callGoSvc(auth, "POST", url("entries", "bulk-delete"), { entryIds: [entryId] }),
        await callGoSvc(auth, "DELETE", url()),
      ];
      expect(refusals.map(({ status }) => status)).toEqual([403, 403, 403, 403, 403, 403]);
      expect(await snapshotEntries(memory.id)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.delete
  it(
    "HL-1662: deletes a memory a project uses, which stops its matches and keeps the project's translations",
    async () => {
      const page = getE2ePage();
      const open = { sourceText: "Open the settings", targetText: "Ouvrir les paramètres" };
      const save = { sourceText: "Save changes", targetText: "Enregistrer" };
      const { identity, slug, memory } = await signInWithMemory(page, [open, save]);
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "settings.open", sourceText: open.sourceText },
        // Translated with the memory's text before the memory goes.
        {
          key: "form.save",
          sourceText: save.sourceText,
          text: save.targetText,
          status: "approved",
        },
      ]);
      await attachMemory(project, memory.id);
      const translations = await readTranslations(project.projectId);
      expect(translations).toEqual({ "form.save": { text: save.targetText, status: "approved" } });

      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, open.sourceText));
      await openEditorTool(page, "tm");
      await waitForTmMatch(page, open.targetText);

      await openMemoryPage(page, slug, memory.id);
      await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.deleteMemory));
      const { dialog, name, confirm } = deleteDialog(page, {
        title: uiText(deleteMemoryDialogMessages.title, { memoryName: memory.name }),
        confirm: uiText(deleteMemoryDialogMessages.confirm),
      });
      await dialog
        .getByText(project.projectName, { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await name.fill(memory.name);
      await confirm.click({ timeout: UI_TIMEOUT_MS });
      await page.waitForURL((url) => url.pathname.endsWith("/translation-memories"), {
        timeout: UI_TIMEOUT_MS,
      });
      expect(
        await db.$count(schema.memories, eq(schema.memories.id, memory.id)),
        "the memory is gone",
      ).toBe(0);
      expect(await snapshotEntries(memory.id)).toEqual({});

      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, open.sourceText));
      await openEditorTool(page, "tm");
      // The panel says so once its lookup has finished.
      await page
        .getByText(uiText(contentEditorSideBySidePanelMessages.noTmMatches), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await tmMatch(page, open.targetText).count()).toBe(0);
      expect(await readTranslations(project.projectId)).toEqual(translations);
    },
    TEST_TIMEOUT_MS,
  );
});
