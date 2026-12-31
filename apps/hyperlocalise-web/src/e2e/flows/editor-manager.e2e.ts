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
import { eq } from "drizzle-orm";
import type { Page, Locator, Route } from "playwright";
import { describe, it, expect, vi } from "vite-plus/test";

import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { contentEditorAdvancedFilterMessages } from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { contentEditorQueueFilterCategoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { contentEditorLockedStringMessages } from "../../packages/strings/describing-strings/locked-string.messages";
import { db, schema } from "@/lib/database/client";
import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  chooseAiTranslation,
  replaceUnapproved,
  chooseStringAction,
  editorRow,
  filterQueue,
  openDisplayMenu,
  openContentEditor,
  openContentEditorWithAuth,
  openKeyTaskDialog,
  openRow,
  openSelectionMenu,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  seedTaskForFile,
  seedTranslations,
  signInMember,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { setTaskDueDate } from "../helpers/editor-actions";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { chooseProperty, setProperties } from "../helpers/property-menu";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { clearFilters } from "../helpers/editor-filters";
import { expectFailure } from "../helpers/failure-notice";

const TIMEOUT = 240_000;
const FRENCH = "fr-FR";
const DESIGN = "https://www.figma.com/file/checkout";
const keys = schema.projectTranslationKeys;
const locks = schema.projectContentEditorSegmentLocks;
const strings: SeededString[] = [
  { key: "cart", sourceText: "Your cart", text: "Votre panier", status: "draft" },
  { key: "pay", sourceText: "Pay now", text: "Payer", status: "approved" },
  { key: "cancel", sourceText: "Cancel order", text: "Annuler" },
  { key: "help", sourceText: "Need help?", text: "Aide" },
  { key: "shipping", sourceText: "Shipping", text: "Livraison" },
  { key: "outside", sourceText: "Contact us", text: "Contact" },
];

function button(scope: Page | Locator, name: string) {
  return scope.getByRole("button", { name, exact: true });
}

async function signIn(role: "localization_manager" | "translator" | "member") {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, role);
  return { page, identity };
}

// Reuse the editor's own bearer token for direct calls, including refused writes.
const openEditor = openContentEditorWithAuth;

async function manager(rows = strings) {
  const { page, identity } = await signIn("localization_manager");
  const { project, file } = await provisionEditorFixture(identity, rows);
  return { page, identity, project, file };
}

async function readKeys(projectId: string) {
  const rows = await db.select().from(keys).where(eq(keys.projectId, projectId));
  return Object.fromEntries(rows.map((row) => [row.key, row]));
}

async function expectKey(
  projectId: string,
  key: string,
  values: Partial<typeof keys.$inferSelect>,
) {
  await vi.waitFor(
    async () => expect((await readKeys(projectId))[key]).toMatchObject(values),
    SAVED,
  );
}

function selectRows(page: Page, rows: SeededString[]) {
  return openSelectionMenu(
    page,
    rows.map((row) => row.sourceText),
  );
}

/** Picks a status filter, or an option of Visibility (Hidden, Not hidden), from the filter menu. */
function filter(page: Page, option: string) {
  const other = [
    uiText(filterNameMessages.filterHidden),
    uiText(filterNameMessages.filterNotHidden),
  ].includes(option);
  return filterQueue(
    page,
    other
      ? contentEditorAdvancedFilterMessages.visibility
      : contentEditorQueueFilterCategoryMessages.status,
    option,
  );
}

function taskDialog(page: Page, rows: SeededString[]) {
  return openKeyTaskDialog(
    page,
    rows.map((row) => row.sourceText),
  );
}

async function jobKeys(jobId: string) {
  const rows = await db
    .select()
    .from(schema.translationJobKeys)
    .where(eq(schema.translationJobKeys.jobId, jobId));
  return rows.map((r) => r.translationKeyId).sort();
}

async function jobs(projectId: string) {
  return db.select().from(schema.jobs).where(eq(schema.jobs.projectId, projectId));
}

describe("localisation manager in the editor", () => {
  useE2eBrowser();

  // @journey editor.tick.lock
  it(
    "locks during a translator's edit and lets them retry the same draft after unlocking",
    async () => {
      const { page, identity, project, file } = await manager();
      const other = await page.context().browser()!.newPage();
      try {
        const { userId: translatorId } = await signInMember(other, identity, "translator");
        // A translator changes only the strings an open task of theirs gives them.
        await seedTaskForFile(project, translatorId, file);
        await openContentEditor(page, project, file.sourcePath);
        await openContentEditor(other, project, file.sourcePath);
        const row = editorRow(page, "Your cart");
        const editing = editorRow(other, "Your cart");
        const draft = "Mon panier";
        const before = await readTranslations(project.projectId);
        await typeTranslation(other, editing, draft);
        await chooseStringAction(page, row, contentEditorLockedStringMessages.lock);
        const readLocks = () =>
          db.select().from(locks).where(eq(locks.projectId, project.projectId));
        await vi.waitFor(
          async () =>
            expect(await readLocks()).toMatchObject([
              { externalStringId: file.keyIds.cart, targetLocale: FRENCH },
            ]),
          SAVED,
        );
        await button(row, "Unlock string to allow edits").waitFor();
        await row.getByRole("img").first().hover();
        await page.locator('[data-slot="tooltip-content"]').filter({ hasText: "Locked" }).waitFor();
        const response = other.waitForResponse(
          (r) => r.request().method() === "POST" && r.url().endsWith("/cat/translations"),
        );
        const save = () =>
          chooseStringAction(other, editing, translationActionsMessages.draftAction);
        await save();
        const refusal = await response;
        expect(refusal.status()).toBe(409);
        const refused = (await refusal.json()) as { error: string; message: string };
        expect(refused).toMatchObject({ error: "cat_segment_locked" });
        // The page shows go-svc's message, in English only.
        await expectFailure(other, refused.message);
        const input = editing.getByRole("textbox", {
          name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
        });
        expect(
          await input.evaluate((el) =>
            el instanceof HTMLTextAreaElement ? el.value : el.textContent,
          ),
        ).toBe(draft);
        expect(await readTranslations(project.projectId)).toEqual(before);
        await button(row, "Unlock string to allow edits").click();
        await vi.waitFor(async () => expect(await readLocks()).toEqual([]), SAVED);
        await save();
        await vi.waitFor(
          async () =>
            expect(await readTranslations(project.projectId)).toEqual({
              ...before,
              cart: { text: draft, status: "draft" },
            }),
          SAVED,
        );
      } finally {
        await other.close();
      }
    },
    TIMEOUT,
  );

  // @journey editor.tick.tag
  it(
    "filters by tag through search and Labels, then removes the tag",
    async () => {
      const { page, project, file } = await manager();
      await openContentEditor(page, project, file.sourcePath);
      await page.locator('[data-tab][data-tab-id="key"]').click();
      await button(page, "Add tag").click();
      const tags = page.getByRole("textbox", { name: "Add tags" });
      await tags.fill("checkout");
      await tags.press("Enter");
      await expectKey(project.projectId, "cart", { tags: ["checkout"] });
      const search = page.getByRole("combobox", { name: /Search strings/ });
      await search.pressSequentially("tag:checkout ");
      const onlyCart = async () =>
        vi.waitFor(async () => {
          expect(await page.locator("[data-segment-row]").count()).toBe(1);
          expect(await editorRow(page, "Your cart").count()).toBe(1);
        }, SAVED);
      await onlyCart();
      await button(page, "Remove Labels filter").click();
      await editorRow(page, "Pay now").waitFor();
      await filterQueue(page, contentEditorQueueFilterCategoryMessages.labels, "checkout");
      await onlyCart();
      await button(page, "Remove Labels filter").click();
      await editorRow(page, "Pay now").waitFor();
      await button(page, "Remove tag checkout").click();
      await expectKey(project.projectId, "cart", { tags: [] });
    },
    TIMEOUT,
  );

  // @journey editor.find.tags > editor.context
  it(
    "shows a translator the saved design and each copy's own note",
    async () => {
      const { page, identity, project, file } = await manager([
        strings[0]!,
        { ...strings[0]!, key: "sidebar" },
      ]);
      // Context is imported, with no editor write control yet (HL-1378).
      for (const [key, id] of Object.entries(file.keyIds)) {
        await db
          .update(keys)
          .set({ context: "Note for " + key })
          .where(eq(keys.id, id));
      }
      await openContentEditor(page, project, file.sourcePath);
      await page.locator('[data-tab][data-tab-id="key"]').click();
      await button(page, "Set character limit").first().click();
      const limit = page.getByRole("textbox", { name: "Character limit" });
      await limit.fill("32");
      await limit.press("Enter");
      await expectKey(project.projectId, "cart", { maxLength: 32 });
      await button(page, "Add design link").click();
      const link = page.getByLabel("Design link", { exact: true });
      await link.fill(DESIGN);
      await link.press("Enter");
      await expectKey(project.projectId, "cart", { designUrl: DESIGN });
      await signInMember(page, identity, "translator");
      await openContentEditor(page, project, file.sourcePath);
      await page.locator('[data-tab][data-tab-id="key"]').click();
      await page.getByText("Note for cart", { exact: true }).waitFor();
      const design = page.getByRole("link", { name: "Open design figma.com" });
      await design.waitFor();
      expect(await design.getAttribute("href")).toBe(DESIGN);
      await openRow(editorRow(page, "Your cart").nth(1));
      await page.getByText("Note for sidebar", { exact: true }).waitFor();
      expect(await design.count()).toBe(0);
    },
    TIMEOUT,
  );

  // @journey start.strings
  it(
    "creates a task with exactly three strings and two languages, then adds two more",
    async () => {
      const { page, identity, project, file } = await manager();
      const locales = [FRENCH, "de-DE", "it-IT"];
      await db
        .update(schema.projects)
        .set({ targetLocales: locales })
        .where(eq(schema.projects.id, project.projectId));
      await openContentEditor(page, project, file.sourcePath);
      const dialog = await taskDialog(page, strings.slice(0, 3));
      const create = button(dialog, "Create job");
      await create.click();
      await dialog.getByText("Enter a title.", { exact: true }).waitFor();
      await dialog.getByLabel("Title", { exact: true }).fill("Review checkout");
      await setProperties(dialog, "Target languages", locales, []);
      await create.click();
      await dialog.getByText("Choose at least one target language.", { exact: true }).waitFor();
      await setProperties(dialog, "Target languages", locales, locales.slice(0, 2));
      const date = "2035-05-17";
      await setTaskDueDate(dialog, date);
      const dueAt = await page.evaluate((day) => new Date(day + "T23:59:59").toISOString(), date);
      await create.click();
      await dialog.waitFor({ state: "hidden" });
      const created = await jobs(project.projectId);
      expect(created).toHaveLength(1);
      const job = created[0]!;
      expect(job.inputPayload).toMatchObject({
        metadata: { title: "Review checkout" },
        targetLocales: locales.slice(0, 2),
      });
      expect(job.dueAt?.toISOString()).toBe(dueAt);
      const ids = (n: number) =>
        strings
          .slice(0, n)
          .map((s) => file.keyIds[s.key]!)
          .sort();
      expect(await jobKeys(job.id)).toEqual(ids(3));
      await taskDialog(page, strings.slice(3, 5));
      await dialog.getByRole("radio", { name: "Open job" }).click();
      await chooseProperty(dialog, "Job", "Review checkout");
      await button(dialog, "Add to job").click();
      await dialog.waitFor({ state: "hidden" });
      expect(await jobKeys(job.id)).toEqual(ids(5));
      expect(await jobs(project.projectId)).toMatchObject([
        { id: job.id, inputPayload: job.inputPayload },
      ]);

      await signInMember(page, identity, "member");
      const { base, headers } = await openEditor(page, project, file.sourcePath);
      const refused = await page.request.post(base + "/jobs/" + job.id + "/keys", {
        headers,
        data: { stringIds: [file.keyIds.outside] },
      });
      expect(refused.status()).toBe(403);
      expect(await refused.json()).toMatchObject({ error: "forbidden" });
      expect(await jobKeys(job.id)).toEqual(ids(5));
    },
    TIMEOUT,
  );

  // @journey translate.strings.refused
  it(
    "keeps the dialog and translations intact when AI task submission fails",
    async () => {
      const { page, project, file } = await manager();
      const before = await readTranslations(project.projectId);
      await openContentEditor(page, project, file.sourcePath);
      const dialog = await taskDialog(page, strings.slice(0, 3));
      await chooseAiTranslation(dialog);
      // The stack cannot lose its queue, so this answers as the app does then. Real refusals, and a
      // model that fails once the job runs, are in editor-ai-task-failures.e2e.ts.
      const refusal = { error: "job_queue_unavailable", message: "Job queue is unavailable" };
      const url = new URL(
        "/api/orgs/" + project.organizationSlug + "/projects/" + project.projectId + "/jobs",
        page.url(),
      ).href;
      const unavailable = async (route: Route) => {
        if (route.request().method() !== "POST") return route.continue();
        await route.fulfill({ status: 503, json: refusal });
      };
      await page.route(url, unavailable);
      try {
        const [failure] = await Promise.all([
          page.waitForResponse((r) => r.url() === url && r.request().method() === "POST"),
          button(dialog, "Translate").click(),
        ]);
        expect(failure.status()).toBe(503);
        expect(await failure.json()).toEqual(refusal);
        await page.getByText(refusal.message, { exact: true }).first().waitFor();
        expect(await dialog.isVisible()).toBe(true);
        expect(await jobs(project.projectId)).toEqual([]);
        expect(await readTranslations(project.projectId)).toEqual(before);
      } finally {
        await page.unroute(url, unavailable);
      }
    },
    TIMEOUT,
  );

  // @journey translate.strings
  it.each([false, true])(
    "fills untranslated strings with AI (replace unapproved = %s)",
    async (replace) => {
      const { page, project, file } = await manager();
      await db
        .delete(schema.projectTranslations)
        .where(eq(schema.projectTranslations.translationKeyId, file.keyIds.cancel!));
      const before = await readTranslations(project.projectId);
      await openContentEditor(page, project, file.sourcePath);
      const dialog = await taskDialog(page, strings.slice(0, 3));
      await chooseAiTranslation(dialog);
      if (replace) await replaceUnapproved(dialog);
      await button(dialog, "Translate").click();
      await dialog.waitFor({ state: "hidden" });
      await vi.waitFor(
        async () =>
          expect(await jobs(project.projectId)).toMatchObject([
            { status: "succeeded", assigneeType: "agent" },
          ]),
        BACKGROUND_WORK,
      );
      expect(await readTranslations(project.projectId)).toEqual({
        ...before,
        cart: replace ? { text: "[fr-FR] Your cart", status: "needs_review" } : before.cart,
        cancel: { text: "[fr-FR] Cancel order", status: "needs_review" },
      });
    },
    TIMEOUT,
  );

  // @journey files.edit
  it(
    "rejects empty source, then sends the previous approval back to review",
    async () => {
      const { page, identity } = await signIn("localization_manager");
      const project = await provisionNativeProjectFixture(identity, "Source editing");
      const { projectId } = project;
      await db
        .update(schema.projects)
        .set({ sourceTextEditable: true, approvedTranslationsOnSourceChange: "needs_review" })
        .where(eq(schema.projects.id, projectId));
      // Only a reconciled file from an eligible upload surface can be edited.
      const name = "cart.json";
      await uploadFileInBrowser(page, project, {
        name,
        mimeType: "application/json",
        content: JSON.stringify({ cart: "Your cart" }),
      });
      await vi.waitFor(
        async () => expect((await readKeys(projectId)).cart).toBeDefined(),
        BACKGROUND_WORK,
      );
      const approved = { cart: { text: "Votre panier", status: "approved" } } as const;
      await seedTranslations(project, FRENCH, approved);
      const { base, headers } = await openEditor(page, project, name);
      await page.locator('[data-tab][data-tab-id="source"]').click();
      await button(page, "Edit source text").click();
      const source = page.getByRole("textbox", { name: "Source text", exact: true });
      await source.fill("");
      await button(page, "Save source text").click();
      await page.getByRole("alert").filter({ hasText: "Source text can't be empty." }).waitFor();
      const id = (await readKeys(projectId)).cart!.id;
      const refused = await page.request.post(
        base + "/files/detail/cat/segments/" + id + "/source-text",
        {
          headers,
          data: { sourcePath: name, externalStringId: id, sourceText: "", keepApproved: false },
        },
      );
      expect(refused.status()).toBe(400);
      expect(await refused.json()).toMatchObject({ error: "invalid_project_payload" });
      await expectKey(projectId, "cart", { sourceText: "Your cart" });
      expect(await readTranslations(projectId)).toEqual(approved);
      await source.fill("Your shopping cart");
      await button(page, "Save source text").click();
      await expectKey(projectId, "cart", { sourceText: "Your shopping cart" });
      expect(await readTranslations(projectId)).toEqual({
        cart: { text: "Votre panier", status: "needs_review" },
      });
      await openContentEditor(page, project, name);
      await editorRow(page, "Your shopping cart")
        .getByRole("img", { name: /Needs review/i })
        .hover();
      await page
        .locator('[data-slot="tooltip-content"]')
        .filter({ hasText: "Source changed" })
        .waitFor();
    },
    TIMEOUT,
  );

  // @journey editor.tick.hide
  it(
    "excludes a hidden string from progress and keeps the source for its draft in approved downloads",
    async () => {
      const { page, identity } = await signIn("localization_manager");
      const project = await provisionNativeProjectFixture(identity, "String visibility");
      const { projectId } = project;
      const name = "checkout.json";
      await uploadFileInBrowser(page, project, {
        name,
        mimeType: "application/json",
        content: JSON.stringify({ cart: "Your cart", pay: "Pay now" }),
      });
      await vi.waitFor(
        async () => expect(Object.keys(await readKeys(projectId))).toHaveLength(2),
        BACKGROUND_WORK,
      );
      await seedTranslations(project, FRENCH, {
        cart: { text: "Votre panier", status: "draft" },
        pay: { text: "Payer", status: "approved" },
      });
      const { base, headers } = await openEditor(page, project, name);
      const progress = async (total: number) =>
        vi.waitFor(async () => {
          const response = await page.request.get(base + "/locale-progress", { headers });
          expect(response.status()).toBe(200);
          expect(await response.json()).toMatchObject({
            locales: [{ locale: FRENCH, phrases: { total, approved: 1 } }],
          });
        }, SAVED);
      await progress(2);
      await selectRows(page, strings.slice(0, 1));
      await page.getByRole("menuitem", { name: "Hide selected", exact: true }).click();
      await expectKey(projectId, "cart", { isHidden: true });
      await progress(1);
      await openFilesPage(page, project, name);
      const download = await downloadApprovedTranslations(page, name, FRENCH);
      expect(JSON.parse(download.content.toString("utf8"))).toEqual({
        cart: "Your cart",
        pay: "Payer",
      });
      await openContentEditor(page, project, name);
      await filter(page, uiText(filterNameMessages.filterNotHidden));
      await editorRow(page, "Pay now").waitFor();
      await editorRow(page, "Your cart").waitFor({ state: "detached" });
      await filter(page, uiText(filterNameMessages.filterHidden));
      await editorRow(page, "Pay now").waitFor({ state: "detached" });
      await selectRows(page, strings.slice(0, 1));
      await page.getByRole("menuitem", { name: "Unhide selected" }).click();
      await expectKey(projectId, "cart", { isHidden: false });
      await progress(2);
      await openContentEditor(page, project, name);
      await editorRow(page, "Your cart").waitFor();
      await editorRow(page, "Pay now").waitFor();
    },
    TIMEOUT,
  );

  // @journey editor.find.hidden
  it(
    "excludes manually hidden strings from the untranslated filter and untranslated-first order",
    async () => {
      const rows: SeededString[] = [
        { key: "hidden_empty", sourceText: "Hidden string" },
        { key: "done", sourceText: "Approved string", text: "Approuve", status: "approved" },
        { key: "draft", sourceText: "Draft string", text: "Brouillon", status: "draft" },
        { key: "todo", sourceText: "Visible untranslated" },
      ];
      const { page, project, file } = await manager(rows);
      await openContentEditor(page, project, file.sourcePath);
      await editorRow(page, "Hidden string").waitFor();

      await selectRows(page, rows.slice(0, 1));
      await page.getByRole("menuitem", { name: "Hide selected", exact: true }).click();
      await expectKey(project.projectId, "hidden_empty", { isHidden: true });

      const untranslatedResponse = page.waitForResponse((response) => {
        if (response.request().method() !== "GET") return false;
        const url = new URL(response.url());
        return (
          url.pathname.endsWith("/files/detail/cat/queue") &&
          url.searchParams.get("queueFilter") === "untranslated"
        );
      });
      await filter(page, uiText(filterNameMessages.filterUntranslated));
      const untranslatedBody = (await (await untranslatedResponse).json()) as {
        contentEditorQueue: { segments: { key: string }[] };
      };
      expect(untranslatedBody.contentEditorQueue.segments.map((s) => s.key)).toEqual(["todo"]);
      await editorRow(page, "Visible untranslated").waitFor();
      await editorRow(page, "Hidden string").waitFor({ state: "detached" });

      const sortedResponse = page.waitForResponse((response) => {
        if (response.request().method() !== "GET") return false;
        const url = new URL(response.url());
        return (
          url.pathname.endsWith("/files/detail/cat/queue") &&
          (url.searchParams.get("queueFilter") || "all") === "all" &&
          url.searchParams.get("queueSort") === "untranslated_first"
        );
      });
      await clearFilters(page);
      await openDisplayMenu(page);
      await page
        .getByRole("combobox", { name: uiText(viewToolbarMessages.orderingLabel) })
        .selectOption("untranslated_first");
      await page.keyboard.press("Escape");
      const sortedBody = (await (await sortedResponse).json()) as {
        contentEditorQueue: { segments: { key: string }[] };
      };
      expect(sortedBody.contentEditorQueue.segments.map((s) => s.key)).toEqual([
        "todo",
        "draft",
        "done",
        "hidden_empty",
      ]);

      await editorRow(page, "Hidden string").waitFor();
      const renderedRows = page.locator("[data-segment-row]");
      await vi.waitFor(async () => expect(await renderedRows.count()).toBe(4), SAVED);
      const renderedTexts = await renderedRows.allInnerTexts();
      const orderedSources = [
        "Visible untranslated",
        "Draft string",
        "Approved string",
        "Hidden string",
      ];
      for (const [index, sourceText] of orderedSources.entries()) {
        expect(renderedTexts[index]).toContain(sourceText);
      }
    },
    TIMEOUT,
  );

  // @journey editor.tick.roles
  it.each(["translator", "member"] as const)(
    "refuses direct manager writes as a %s",
    async (role) => {
      const { page, identity } = await signIn(role);
      const { project, file } = await provisionEditorFixture(identity, strings);
      const { projectId, organizationSlug } = project;
      await db
        .update(schema.projects)
        .set({ sourceTextEditable: true })
        .where(eq(schema.projects.id, projectId));
      const { base, headers } = await openEditor(page, project, file.sourcePath);
      await page.locator('[data-tab][data-tab-id="key"]').click();
      await editorRow(page, "Your cart").waitFor();
      for (const name of ["Add tag", "Add design link", "Edit source text"])
        expect(await button(page, name).count()).toBe(0);
      expect(await page.locator('[data-tab][data-tab-id="source"]').count()).toBe(0);
      const id = file.keyIds.cart!;
      const single = { sourcePath: file.sourcePath, externalStringId: id };
      const many = { sourcePath: file.sourcePath, externalStringIds: [id] };
      const cat = base + "/files/detail/cat";
      const segment = cat + "/segments/" + id;
      const routes: [string, object][] = [
        [cat + "/strings/locked", { ...many, isLocked: true, targetLocale: FRENCH }],
        [cat + "/strings/hidden", { ...many, isHidden: true }],
        [cat + "/strings/tags", { ...many, addTags: ["checkout"], removeTags: [] }],
        [segment + "/max-length", { ...single, maxLength: 32 }],
        [segment + "/source-text", { ...single, sourceText: "Changed", keepApproved: false }],
        [segment + "/design-url", { ...single, designUrl: DESIGN }],
      ];
      // Translators have jobs:create and jobs:write today (HL-1377).
      const taskUrl = new URL(
        "/api/orgs/" + organizationSlug + "/projects/" + projectId + "/jobs",
        page.url(),
      ).href;
      if (role === "member") {
        const task = {
          type: "keys",
          title: "Review",
          keysInput: { sourceLocale: "en-US", targetLocales: [FRENCH], stringIds: [id] },
        };
        routes.push(
          [taskUrl, task],
          [taskUrl, { ...task, kind: "translation", assignToAgent: true }],
        );
      }
      const snapshot = async () => ({
        keys: await readKeys(projectId),
        translations: await readTranslations(projectId),
        locks: await db.select().from(locks).where(eq(locks.projectId, projectId)),
        jobs: await jobs(projectId),
      });
      const before = await snapshot();
      for (const [url, data] of routes) {
        const response = await page.request.post(url, {
          data,
          headers: url === taskUrl ? undefined : headers,
        });
        expect(response.status(), url).toBe(403);
        expect(await response.json(), url).toMatchObject({ error: "forbidden" });
        expect(await snapshot(), url).toEqual(before);
      }
    },
    TIMEOUT,
  );
});
