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
import { readFile } from "node:fs/promises";

import { and, asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorAdvancedFilterMessages } from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { contentEditorActivityFiltersMessages } from "@/packages/content-editor/viewing-activity/activity-filters.messages";
import { fileHistoryMessages } from "@/packages/content-editor/viewing-activity/file-history.messages";
import { contentEditorActivityLogMessages } from "@/components/content-editor/activity-log/content-editor-activity-log.messages";
import { stringHistoryMessages } from "@/packages/content-editor/viewing-activity/string-history.messages";
import { contentEditorCommentThreadsMessages } from "@/packages/content-editor/commenting-on-strings/comment-threads.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { useContentEditorMutationsMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { contentEditorQueueFilterCategoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { contentEditorOverflowMenuMessages } from "../../packages/content-editor/using-toolbar/more-menu.messages";
import { contentEditorBulkBarMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { bulkActionMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  approveButton,
  editorRow,
  filterQueue,
  openContentEditor,
  openContentEditorWithAuth,
  openRow,
  provisionEditorFixture,
  readApprovals,
  readRevisions,
  readTranslations,
  SAVED,
  saveDraft,
  seedTaskForFile,
  seedTranslations,
  signInMember,
  tickRows,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import type { PersonName } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
  waitForImport,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TIMEOUT = 240_000;
const FRENCH = "fr-FR";
const TRANSLATOR: PersonName = { firstName: "Tess", lastName: "Translator" };
const REVIEWER: PersonName = { firstName: "Remy", lastName: "Reviewer" };
const fullName = (name: PersonName) => `${name.firstName} ${name.lastName}`;

/** Five strings: two waiting for review, one draft, one approved and one left alone. */
const STRINGS: SeededString[] = [
  { key: "cart", sourceText: "Your cart", text: "Panier", status: "draft" },
  { key: "pay", sourceText: "Pay now", text: "Payer", status: "approved" },
  { key: "cancel", sourceText: "Cancel order", text: "Annuler" },
  { key: "help", sourceText: "Need help?", text: "Aide" },
  { key: "shipping", sourceText: "Shipping", text: "Livraison" },
];

/**
 * A project of an admin's workspace with these strings. `signInAs` signs a new member of the
 * workspace in on the same page; the admin keeps the project.
 */
async function provision(strings: SeededString[] = STRINGS) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginWithRole(page, "admin");
  const fixture = await provisionEditorFixture(owner, strings);
  const signInAs = async (role: OrganizationMembershipRole, name?: PersonName) => {
    const { userId } = await signInMember(page, owner, role, name);
    if (role === "translator") {
      await seedTaskForFile(fixture.project, userId, fixture.file);
    }
    return userId;
  };
  return { page, owner, signInAs, ...fixture };
}

function button(scope: Page | Locator, name: string) {
  return scope.getByRole("button", { name, exact: true });
}

function translationBox(row: Locator) {
  return row.getByRole("textbox", {
    name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
  });
}

async function approveSelected(page: Page) {
  await button(page, uiText(bulkActionMessages.bulkApprove)).click();
}

/** Waits for a toast or other message with exactly this text. */
async function expectMessage(page: Page, text: string) {
  await page.getByText(text, { exact: true }).first().waitFor({ timeout: SAVED.timeout });
}

/** Opens a tool tab of the editor, such as `comments` or `activity`. */
async function openTool(page: Page, id: "comments" | "activity") {
  await page.locator(`[data-tab][data-tab-id="${id}"]`).click();
}

/** Picks an option of a labelled select, such as an activity filter. */
async function choose(scope: Locator, label: string, option: string) {
  await scope.getByLabel(label, { exact: true }).click();
  await scope.page().getByRole("option", { name: option, exact: true }).click();
}

async function readKeyIds(projectId: string) {
  const keys = schema.projectTranslationKeys;
  const rows = await db.select().from(keys).where(eq(keys.projectId, projectId));
  return Object.fromEntries(rows.map((row) => [row.key, row.id]));
}

/** The editor events about one string, oldest first. */
async function readSegmentEvents(keyId: string) {
  const events = schema.organizationActivityEvents;
  return db
    .select({
      eventType: events.eventType,
      actorUserId: events.actorUserId,
      createdAt: events.createdAt,
    })
    .from(events)
    .where(and(eq(events.targetKind, "string_segment"), eq(events.targetId, keyId)))
    .orderBy(asc(events.createdAt));
}

describe("reviewer in the editor", () => {
  useE2eBrowser();

  // @journey review.approve
  it(
    "approves each string that is not approved with the keyboard",
    async () => {
      const { page, project, file, signInAs } = await provision();
      const before = await readApprovals(project.projectId);
      const reviewerId = await signInAs("reviewer", REVIEWER);
      await openContentEditor(page, project, file.sourcePath);
      await filterQueue(
        page,
        contentEditorQueueFilterCategoryMessages.status,
        uiText(filterNameMessages.filterNeedsReview),
      );
      await editorRow(page, "Pay now").waitFor({ state: "detached" });

      const waiting = STRINGS.filter((s) => s.status !== "approved");
      for (const [index, string] of waiting.entries()) {
        const row = editorRow(page, string.sourceText);
        await openRow(row);
        await translationBox(row).click();
        await page.keyboard.press("ControlOrMeta+Enter");
        await row.waitFor({ state: "detached", timeout: SAVED.timeout });
        await vi.waitFor(async () => {
          const saved = await readApprovals(project.projectId);
          expect(saved[string.key]).toEqual({
            text: string.text,
            status: "approved",
            reviewedByUserId: reviewerId,
            sourceOutdated: false,
          });
          // One at a time: the rows below are still waiting.
          for (const later of waiting.slice(index + 1)) {
            expect(saved[later.key]).toEqual(before[later.key]);
          }
        }, SAVED);
      }
      expect(await page.locator("[data-segment-row]").count()).toBe(0);
      expect((await readApprovals(project.projectId)).pay).toEqual(before.pay);
    },
    TIMEOUT,
  );

  // @journey review.approve.edit
  it(
    "edits a draft and approves it in one step, keeping both authors in its history",
    async () => {
      const { page, project, file, signInAs } = await provision(STRINGS.slice(0, 1));
      const translatorId = await signInAs("translator", TRANSLATOR);
      await openContentEditor(page, project, file.sourcePath);
      await saveDraft(page, editorRow(page, "Your cart"), "Votre panier");
      await vi.waitFor(
        async () =>
          expect((await readTranslations(project.projectId)).cart).toEqual({
            text: "Votre panier",
            status: "draft",
          }),
        SAVED,
      );

      const reviewerId = await signInAs("reviewer", REVIEWER);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, "Your cart");
      await typeTranslation(page, row, "Mon panier");
      await approveButton(row).click();
      await vi.waitFor(
        async () =>
          expect((await readApprovals(project.projectId)).cart).toMatchObject({
            text: "Mon panier",
            status: "approved",
            reviewedByUserId: reviewerId,
          }),
        SAVED,
      );
      expect(await readRevisions(file.keyIds.cart!)).toEqual([
        { actorUserId: translatorId, text: "Votre panier", status: "draft" },
        { actorUserId: reviewerId, text: "Mon panier", status: "approved" },
      ]);

      // The row's activity: the translator's edit, then the reviewer's approval with its change.
      await openTool(page, "activity");
      const edit = page
        .locator('li[data-activity-kind="edit"]')
        .filter({ hasText: fullName(TRANSLATOR) });
      const approval = page
        .locator('li[data-activity-kind="approval"]')
        .filter({ hasText: fullName(REVIEWER) })
        .filter({ has: page.locator("ins") });
      await edit.first().waitFor();
      await approval.first().waitFor();
      expect(await approval.first().locator("del").innerText()).toContain("Votre");
      expect(await approval.first().locator("ins").innerText()).toContain("Mon");
      expect(await approval.first().locator("time").count()).toBe(1);
      expect(await edit.first().locator("time").count()).toBe(1);

      // Approvals only: the translator's edit leaves the list.
      await page
        .getByRole("radiogroup", {
          name: uiText(stringHistoryMessages.filterLabel),
        })
        .getByText(uiText(stringHistoryMessages.filterApprovals), {
          exact: true,
        })
        .click();
      await edit.first().waitFor({ state: "detached" });
      await approval.first().waitFor();
    },
    TIMEOUT,
  );

  // @journey review.comment > edit.work
  it(
    "sends a draft back with a comment that the translator finds and fixes",
    async () => {
      const { page, project, file, signInAs } = await provision(STRINGS.slice(0, 3));
      const before = await readApprovals(project.projectId);
      const reviewerId = await signInAs("reviewer", REVIEWER);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, "Your cart");
      await openRow(row);
      await openTool(page, "comments");
      const composer = page.getByLabel(
        uiText(contentEditorCommentThreadsMessages.commentPlaceholder),
        { exact: true },
      );
      const note = "Use « Votre panier », as in the style guide.";
      await composer.click();
      await page.keyboard.type(note);
      // The approve shortcut sends the comment while someone writes one.
      await page.keyboard.press("ControlOrMeta+Enter");
      const comments = schema.projectTranslationComments;
      await vi.waitFor(async () => {
        const saved = await db
          .select({ text: comments.text, authorUserId: comments.authorUserId })
          .from(comments)
          .where(eq(comments.translationKeyId, file.keyIds.cart!));
        expect(saved).toEqual([{ text: note, authorUserId: reviewerId }]);
      }, SAVED);
      // The draft stays a draft: sending back approves nothing.
      expect(await readApprovals(project.projectId)).toEqual(before);

      await signInAs("translator", TRANSLATOR);
      await openContentEditor(page, project, file.sourcePath);
      await filterQueue(
        page,
        contentEditorAdvancedFilterMessages.comments,
        uiText(contentEditorQueueFilterCategoryMessages.withComments),
      );
      await editorRow(page, "Pay now").waitFor({ state: "detached" });
      await editorRow(page, "Cancel order").waitFor({ state: "detached" });
      expect(await page.locator("[data-segment-row]").count()).toBe(1);
      const sentBack = editorRow(page, "Your cart");
      await openRow(sentBack);
      await openTool(page, "comments");
      await page.getByText(note, { exact: true }).waitFor();
      await saveDraft(page, sentBack, "Votre panier");
      await vi.waitFor(
        async () =>
          expect((await readApprovals(project.projectId)).cart).toEqual({
            ...before.cart,
            text: "Votre panier",
            status: "draft",
          }),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey review.bulk
  it(
    "bulk approves exactly the three ticked strings",
    async () => {
      const { page, project, file, signInAs } = await provision();
      const before = await readApprovals(project.projectId);
      const reviewerId = await signInAs("reviewer", REVIEWER);
      await openContentEditor(page, project, file.sourcePath);
      const ticked = [STRINGS[0]!, STRINGS[2]!, STRINGS[3]!];
      await tickRows(
        page,
        ticked.map((s) => s.sourceText),
      );
      await approveSelected(page);
      await expectMessage(
        page,
        uiText(projectFileCatWorkspaceMessages.bulkApproveDone, { approved: 3 }),
      );
      const expected = { ...before };
      for (const s of ticked) {
        expected[s.key] = {
          // Every ticked string starts translated.
          text: s.text!,
          status: "approved",
          reviewedByUserId: reviewerId,
          sourceOutdated: false,
        };
      }
      await vi.waitFor(
        async () => expect(await readApprovals(project.projectId)).toEqual(expected),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey review.approve.source
  it(
    "approves a string whose source changed and clears its badge",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginWithRole(page, "localization_manager");
      const project = await provisionNativeProjectFixture(owner, "Editor review");
      await db
        .update(schema.projects)
        .set({ sourceTextEditable: true, approvedTranslationsOnSourceChange: "needs_review" })
        .where(eq(schema.projects.id, project.projectId));
      // Only a file uploaded through the app can have its source edited.
      const name = "checkout.json";
      await uploadFileInBrowser(page, project, {
        name,
        mimeType: "application/json",
        content: JSON.stringify({ cart: "Your cart" }),
      });
      await vi.waitFor(
        async () => expect(Object.keys(await readKeyIds(project.projectId))).toContain("cart"),
        BACKGROUND_WORK,
      );
      const cartId = (await readKeyIds(project.projectId)).cart!;
      await seedTranslations(project, FRENCH, {
        cart: { text: "Votre panier", status: "approved" },
      });
      const { base, headers } = await openContentEditorWithAuth(page, project, name);
      const changed = await page.request.post(
        base + "/files/detail/cat/segments/" + cartId + "/source-text",
        {
          headers,
          data: {
            sourcePath: name,
            externalStringId: cartId,
            sourceText: "Your shopping cart",
            keepApproved: false,
          },
        },
      );
      expect(changed.status()).toBe(200);
      const sourceChangedAt = new Date();
      expect((await readApprovals(project.projectId)).cart).toMatchObject({
        status: "needs_review",
        sourceOutdated: true,
      });

      const reviewerId = (await signInMember(page, owner, "reviewer", REVIEWER)).userId;
      await openContentEditor(page, project, name);
      const row = editorRow(page, "Your shopping cart");
      await row.getByRole("img", { name: /Needs review/i }).hover();
      await page
        .locator('[data-slot="tooltip-content"]')
        .filter({ hasText: "Source changed" })
        .waitFor();
      await openRow(row);
      await approveButton(row).click();
      await vi.waitFor(
        async () =>
          expect((await readApprovals(project.projectId)).cart).toEqual({
            text: "Votre panier",
            status: "approved",
            reviewedByUserId: reviewerId,
            sourceOutdated: false,
          }),
        SAVED,
      );
      // The approval is recorded after the source changed, by the reviewer.
      const approvals = (await readSegmentEvents(cartId)).filter(
        (event) => event.eventType === "string_segment_approved",
      );
      expect(approvals).toHaveLength(1);
      expect(approvals[0]).toMatchObject({ actorUserId: reviewerId });
      expect(approvals[0]!.createdAt.getTime()).toBeGreaterThanOrEqual(
        sourceChangedAt.getTime() - 1000,
      );

      await openContentEditor(page, project, name);
      await editorRow(page, "Your shopping cart").waitFor();
      expect(
        await editorRow(page, "Your shopping cart")
          .getByRole("img", { name: /Needs review/i })
          .count(),
      ).toBe(0);
    },
    TIMEOUT,
  );

  // @journey editor.history
  it(
    "lists each change in the file activity with its author and time, and filters it",
    async () => {
      const { page, project, file, signInAs } = await provision(STRINGS.slice(0, 3));
      await signInAs("translator", TRANSLATOR);
      await openContentEditor(page, project, file.sourcePath);
      await saveDraft(page, editorRow(page, "Your cart"), "Votre panier");
      await vi.waitFor(
        async () =>
          expect((await readTranslations(project.projectId)).cart?.text).toBe("Votre panier"),
        SAVED,
      );
      const reviewerId = await signInAs("reviewer", REVIEWER);
      await openContentEditor(page, project, file.sourcePath);
      const cancel = editorRow(page, "Cancel order");
      await openRow(cancel);
      await approveButton(cancel).click();
      await vi.waitFor(
        async () =>
          expect((await readApprovals(project.projectId)).cancel).toMatchObject({
            status: "approved",
            reviewedByUserId: reviewerId,
          }),
        SAVED,
      );

      await page
        .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(contentEditorOverflowMenuMessages.fileActivity) })
        .click();
      const dialog = page.getByRole("dialog", {
        name: uiText(contentEditorActivityLogMessages.title),
      });
      await dialog.waitFor();
      const byTranslator = dialog.locator("li").filter({ hasText: fullName(TRANSLATOR) });
      const byReviewer = dialog.locator("li").filter({ hasText: fullName(REVIEWER) });
      await byTranslator.first().waitFor();
      await byReviewer.first().waitFor();
      expect(await byTranslator.first().locator("time").count()).toBe(1);
      expect(await byReviewer.first().locator("time").count()).toBe(1);

      // Approvals only: the translator's draft leaves the list, the reviewer's approval stays.
      const filters = contentEditorActivityFiltersMessages;
      await choose(dialog, uiText(filters.eventLabel), uiText(filters.eventReview));
      await byTranslator.first().waitFor({ state: "detached", timeout: SAVED.timeout });
      await byReviewer.first().waitFor();
      // People only, with approvals still chosen: nothing changes.
      await choose(dialog, uiText(filters.actorLabel), uiText(filters.actorUser));
      await byReviewer.first().waitFor();
      expect(await byTranslator.count()).toBe(0);
    },
    TIMEOUT,
  );

  // @journey editor.history > editor.history.versions
  it(
    "says what each upload of the source file changed, and downloads the file as it was",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginWithRole(page, "admin");
      const project = await provisionNativeProjectFixture(owner, "Editor file history");
      const name = "history.json";
      const versions = [
        { cart: "Your cart", pay: "Pay now", help: "Need help?" },
        { cart: "Your basket", pay: "Pay now", shipping: "Shipping" },
      ].map((strings) => `${JSON.stringify(strings, null, 2)}\n`);
      for (const content of versions) {
        await waitForImport(project.projectId, name, undefined, () =>
          uploadFileInBrowser(page, project, { name, mimeType: "application/json", content }),
        );
      }

      await openContentEditor(page, project, name);
      await editorRow(page, "Your basket").waitFor();
      await page
        .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(contentEditorOverflowMenuMessages.fileActivity) })
        .click();
      const dialog = page.getByRole("dialog", {
        name: uiText(contentEditorActivityLogMessages.title),
      });
      const uploads = dialog
        .locator('[data-slot="timeline-entry"]')
        .filter({ has: button(page, uiText(fileHistoryMessages.download)) });
      await vi.waitFor(async () => expect(await uploads.count()).toBe(2), SAVED);

      // Newest first. Only the newest is the file that the editor shows.
      const [second, first] = [uploads.nth(0), uploads.nth(1)];
      const counts = (entry: Locator, message: MessageDescriptor, count: number) =>
        entry.getByText(uiText(message, { count }), { exact: true });
      await counts(second, fileHistoryMessages.stringsAdded, 1).waitFor();
      await counts(second, fileHistoryMessages.stringsChanged, 1).waitFor();
      await counts(second, fileHistoryMessages.stringsRemoved, 1).waitFor();
      await counts(first, fileHistoryMessages.stringsAdded, 3).waitFor();
      const current = uiText(fileHistoryMessages.current);
      await second.getByText(current, { exact: true }).waitFor();
      expect(await first.getByText(current, { exact: true }).count()).toBe(0);

      for (const [entry, content] of [
        [first, versions[0]],
        [second, versions[1]],
      ] as const) {
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          button(entry, uiText(fileHistoryMessages.download)).click(),
        ]);
        expect(download.suggestedFilename()).toBe(name);
        expect(await readFile(await download.path(), "utf8")).toBe(content);
      }
    },
    TIMEOUT,
  );

  // @journey review.bulk > after.download
  it(
    "approves every string with Select all loaded, and the approved download has them all",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginWithRole(page, "admin");
      const project = await provisionNativeProjectFixture(owner, "Editor review");
      const name = "approved.json";
      const source = { cart: "Your cart", pay: "Pay now", help: "Need help?" };
      const french = { cart: "Votre panier", pay: "Payer", help: "Aide" };
      await uploadFileInBrowser(page, project, {
        name,
        mimeType: "application/json",
        content: JSON.stringify(source),
      });
      await vi.waitFor(
        async () => expect(Object.keys(await readKeyIds(project.projectId))).toHaveLength(3),
        BACKGROUND_WORK,
      );
      await seedTranslations(
        project,
        FRENCH,
        Object.fromEntries(
          Object.entries(french).map(([key, text]) => [key, { text, status: "needs_review" }]),
        ),
      );

      const reviewerId = (await signInMember(page, owner, "reviewer", REVIEWER)).userId;
      await openContentEditor(page, project, name);
      await editorRow(page, "Need help?").waitFor();
      await tickRows(page, []);
      await button(
        page,
        uiText(contentEditorBulkBarMessages.selectAllVisible, { count: 3 }),
      ).click();
      await approveSelected(page);
      await expectMessage(
        page,
        uiText(projectFileCatWorkspaceMessages.bulkApproveDone, { approved: 3 }),
      );
      await vi.waitFor(async () => {
        const saved = await readApprovals(project.projectId);
        for (const [key, text] of Object.entries(french)) {
          expect(saved[key], key).toMatchObject({
            text,
            status: "approved",
            reviewedByUserId: reviewerId,
          });
        }
      }, SAVED);

      await openFilesPage(page, project, name);
      const download = await downloadApprovedTranslations(page, name, FRENCH);
      expect(JSON.parse(download.content.toString("utf8"))).toEqual(french);
    },
    TIMEOUT,
  );

  // @journey review.bulk.skips
  it(
    "skips untranslated and Must fix strings in a bulk approve and counts them",
    async () => {
      const { page, project, file, signInAs } = await provision([
        { key: "welcome", sourceText: "Welcome, {name}", text: "Bienvenue, {name}" },
        { key: "hello", sourceText: "Hello, {name}", text: "Bonjour" },
        { key: "empty", sourceText: "Goodbye", text: "unused" },
      ]);
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            placeholder_mismatch: { enabled: true, severity: "error", dismissible: false },
          },
        })
        .where(eq(schema.projects.id, project.projectId));
      // No translation at all for this one.
      await db
        .delete(schema.projectTranslations)
        .where(eq(schema.projectTranslations.translationKeyId, file.keyIds.empty!));
      const before = await readApprovals(project.projectId);

      const reviewerId = await signInAs("reviewer", REVIEWER);
      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);
      await tickRows(page, ["Welcome,", "Hello,", "Goodbye"]);
      await approveSelected(page);
      await expectMessage(
        page,
        uiText(projectFileCatWorkspaceMessages.bulkApprovePartial, {
          approved: 1,
          untranslated: 1,
          locked: 0,
          failed: 1,
        }),
      );
      await vi.waitFor(
        async () =>
          expect(await readApprovals(project.projectId)).toEqual({
            ...before,
            welcome: {
              ...before.welcome,
              status: "approved",
              reviewedByUserId: reviewerId,
            },
          }),
        SAVED,
      );

      // The API refuses to approve nothing, too.
      const refused = await page.request.post(base + "/files/detail/cat/translations", {
        headers,
        data: {
          sourcePath: file.sourcePath,
          targetLocale: FRENCH,
          externalStringId: file.keyIds.empty,
          text: "",
          approve: true,
        },
      });
      expect(refused.status()).toBe(422);
      expect(await refused.json()).toMatchObject({ error: "cat_translation_empty" });
      expect((await readApprovals(project.projectId)).empty).toBeUndefined();
    },
    TIMEOUT,
  );

  // @journey review.bulk.skips
  it(
    "leaves locked strings alone in a bulk approve",
    async () => {
      const { page, project, file, signInAs } = await provision([
        STRINGS[2]!,
        STRINGS[3]!,
        { ...STRINGS[4]!, locked: true },
      ]);
      const before = await readApprovals(project.projectId);
      const reviewerId = await signInAs("reviewer", REVIEWER);
      await openContentEditor(page, project, file.sourcePath);
      await tickRows(page, ["Cancel order", "Need help?", "Shipping"]);
      await approveSelected(page);
      await expectMessage(
        page,
        uiText(projectFileCatWorkspaceMessages.bulkApprovePartial, {
          approved: 2,
          untranslated: 0,
          locked: 1,
          failed: 0,
        }),
      );
      const approved = { status: "approved", reviewedByUserId: reviewerId };
      await vi.waitFor(
        async () =>
          expect(await readApprovals(project.projectId)).toEqual({
            cancel: { ...before.cancel, ...approved },
            help: { ...before.help, ...approved },
            shipping: before.shipping,
          }),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey review.approve.stale
  it(
    "refuses to approve over text the reviewer never saw, then shows it",
    async () => {
      const { page, owner, project, file, signInAs } = await provision(STRINGS.slice(0, 1));
      const reviewerId = await signInAs("reviewer", REVIEWER);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, "Your cart");
      await openRow(row);

      // A translator changes the text after the reviewer's editor loaded it.
      const other = await page.context().browser()!.newPage();
      try {
        const { userId: translatorId } = await signInMember(other, owner, "translator", TRANSLATOR);
        await seedTaskForFile(project, translatorId, file);
        await openContentEditor(other, project, file.sourcePath);
        await saveDraft(other, editorRow(other, "Your cart"), "Votre panier");
        await vi.waitFor(
          async () =>
            expect((await readTranslations(project.projectId)).cart?.text).toBe("Votre panier"),
          SAVED,
        );
      } finally {
        await other.close();
      }

      const [refusal] = await Promise.all([
        page.waitForResponse(
          (r) => r.request().method() === "POST" && r.url().endsWith("/cat/translations"),
        ),
        approveButton(row).click(),
      ]);
      expect(refusal.status()).toBe(409);
      expect(await refusal.json()).toMatchObject({ error: "stale_base" });
      await expectMessage(
        page,
        uiText(useContentEditorMutationsMessages.translationChangedSinceLoaded),
      );
      // Nothing was approved, and the translator's draft is kept.
      expect((await readApprovals(project.projectId)).cart).toMatchObject({
        text: "Votre panier",
        status: "draft",
        reviewedByUserId: null,
      });
      // The editor now shows the translator's text, which the reviewer can approve.
      await vi.waitFor(async () => {
        const shown = await translationBox(row).evaluate((el) =>
          el instanceof HTMLTextAreaElement ? el.value : el.textContent,
        );
        expect(shown).toBe("Votre panier");
      }, SAVED);
      await approveButton(row).click();
      await vi.waitFor(
        async () =>
          expect((await readApprovals(project.projectId)).cart).toMatchObject({
            text: "Votre panier",
            status: "approved",
            reviewedByUserId: reviewerId,
          }),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey review.refused
  it.each(["member", "developer"] as const)(
    "gives a %s no way to approve, and the API refuses",
    async (role) => {
      const { page, project, file, signInAs } = await provision(STRINGS.slice(0, 2));
      const before = await readApprovals(project.projectId);
      await signInAs(role);
      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);
      await editorRow(page, "Your cart").waitFor();
      expect(await button(page, uiText(translationActionsMessages.approve)).count()).toBe(0);
      expect(await button(page, uiText(bulkActionMessages.bulkApprove)).count()).toBe(0);

      const string = { sourcePath: file.sourcePath, targetLocale: FRENCH };
      const save = await page.request.post(base + "/files/detail/cat/translations", {
        headers,
        data: { ...string, externalStringId: file.keyIds.cart, text: "Panier", approve: true },
      });
      expect(save.status()).toBe(403);
      expect(await save.json()).toMatchObject({ error: "forbidden" });
      const status = await page.request.patch(base + "/files/detail/cat/translations/status", {
        headers,
        data: { ...string, externalStringId: file.keyIds.cart, status: "approved" },
      });
      expect(status.status()).toBe(403);
      expect(await status.json()).toMatchObject({ error: "forbidden" });
      expect(await readApprovals(project.projectId)).toEqual(before);
    },
    TIMEOUT,
  );
});
