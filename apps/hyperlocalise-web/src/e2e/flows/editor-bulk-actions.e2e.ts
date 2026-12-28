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
import { and, eq, sql } from "drizzle-orm";
import type { Page, Route } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorAdvancedFilterMessages } from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { projectFileCatWorkspaceMessages as messages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { contentEditorBulkBarMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { stringsToolbarMessages } from "../../packages/content-editor/using-toolbar/strings-toolbar.messages";
import { bulkActionMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { stringCheckboxMessages } from "../../packages/content-editor/changing-strings/string-checkbox.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  filterQueue,
  openContentEditor,
  openContentEditorWithAuth,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  scrollGridToBottom,
  scrollGridToTop,
  scrollGridUpTo,
  scrollUntilNextPage,
  seedLargeSourceFile,
  seedTaskForFile,
  seedTranslations,
  signInMember,
  tickRows,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  applyLayoutPreset,
  languageName,
  multilingualCell,
  multilingualLabel,
} from "../helpers/document-fixture";
import { chooseBulkAction, editTagsOfSelected, expectQueueRows } from "../helpers/editor-actions";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { selectionResult } from "../helpers/done-mark";
import {
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const TIMEOUT = 240_000;
const UI_TIMEOUT_MS = 30_000;
const LOAD_ALL_MS = 60_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
/** The editor's page of strings. */
const PAGE_SIZE = 50;
/** The most strings the editor hides in one request. */
const HIDE_BATCH = 200;
const translationKeys = schema.projectTranslationKeys;
const locks = schema.projectContentEditorSegmentLocks;

const STRINGS: SeededString[] = [
  { key: "cart", sourceText: "Your cart", text: "Votre panier" },
  { key: "pay", sourceText: "Pay now", text: "Payer" },
  { key: "cancel", sourceText: "Cancel order", text: "Annuler la commande" },
  { key: "help", sourceText: "Need help?", text: "Besoin d'aide ?" },
  { key: "shipping", sourceText: "Shipping", text: "Livraison" },
];

async function signIn(role: "admin" | "localization_manager" = "localization_manager") {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, role);
  return { page, identity };
}

async function openAsManager(options?: { targetLocales?: string[] }) {
  const { page, identity } = await signIn();
  const { project, file } = await provisionEditorFixture(identity, STRINGS, options);
  return { page, project, file, projectId: project.projectId };
}

/** Whether each string is hidden, and its tags in order, by string key. */
async function readStringStates(projectId: string) {
  const rows = await db
    .select({
      key: translationKeys.key,
      isHidden: translationKeys.isHidden,
      tags: translationKeys.tags,
    })
    .from(translationKeys)
    .where(eq(translationKeys.projectId, projectId));
  return Object.fromEntries(
    rows.map(({ key, isHidden, tags }) => [key, { isHidden, tags: [...tags].sort() }]),
  );
}

/** The keys of a project's hidden strings, sorted. */
async function readHiddenKeys(projectId: string) {
  return Object.entries(await readStringStates(projectId))
    .filter(([, { isHidden }]) => isHidden)
    .map(([key]) => key)
    .sort();
}

/** Every lock in a project, as `key language`, sorted. */
async function readLocks(projectId: string) {
  const rows = await db
    .select({ key: translationKeys.key, locale: locks.targetLocale })
    .from(locks)
    .innerJoin(translationKeys, eq(sql`${translationKeys.id}::text`, locks.externalStringId))
    .where(eq(locks.projectId, projectId));
  return rows.map(({ key, locale }) => `${key} ${locale}`).sort();
}

const inFrench = (...keys: string[]) => keys.map((key) => `${key} ${FRENCH}`).sort();

async function expectLocks(projectId: string, expected: string[]) {
  await vi.waitFor(async () => expect(await readLocks(projectId)).toEqual(expected), SAVED);
}

async function expectHidden(projectId: string, ...keys: string[]) {
  await vi.waitFor(
    async () => expect(await readHiddenKeys(projectId)).toEqual([...keys].sort()),
    SAVED,
  );
}

/** Waits until the editor says, over the list, what an action did. */
async function expectResult(page: Page, text: string) {
  await selectionResult(page, text).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

function bulkBar(page: Page) {
  return page.getByRole("toolbar", { name: uiText(contentEditorBulkBarMessages.barAria) });
}

/** Waits until the selection bar counts this many ticked strings. */
async function expectTicked(page: Page, count: number) {
  await bulkBar(page)
    .getByRole("status")
    .filter({ hasText: uiText(contentEditorBulkBarMessages.selectedCount, { count }) })
    .waitFor({ timeout: UI_TIMEOUT_MS });
}

/** Shift-clicks a row's tick box, which gives every row since the last box its new state. */
async function shiftClickRow(page: Page, sourceText: string) {
  const box = editorRow(page, sourceText).getByRole("checkbox");
  // The list draws other rows while it scrolls, so a row can go before the click reaches it.
  await vi.waitFor(
    async () => {
      await scrollGridUpTo(page, sourceText);
      await box.click({ modifiers: ["Shift"], timeout: 2_000 });
    },
    { timeout: UI_TIMEOUT_MS },
  );
}

async function searchFor(page: Page, text: string) {
  await page.getByLabel(uiText(stringsToolbarMessages.searchAria)).fill(text);
}

async function showHidden(page: Page, hidden: boolean) {
  await filterQueue(
    page,
    contentEditorAdvancedFilterMessages.visibility,
    uiText(hidden ? filterNameMessages.filterHidden : filterNameMessages.filterNotHidden),
  );
}

describe("bulk actions in the editor", () => {
  useE2eBrowser();

  // @journey editor.tick
  it(
    "ticks and unticks a range with Shift-click across a page loaded by scrolling, and approves only that range",
    async () => {
      const { page, identity } = await signIn("admin");
      const project = await provisionNativeProjectFixture(identity, "Bulk range");
      const file = await seedLargeSourceFile(project, 2 * PAGE_SIZE);
      const before = await readTranslations(project.projectId);
      const [from, to] = [10, PAGE_SIZE + 1];
      await openContentEditor(page, project, file.sourcePath);

      await tickRows(page, [file.sourceText(from)]);
      await scrollUntilNextPage(page);
      await scrollGridUpTo(page, file.sourceText(to));
      await shiftClickRow(page, file.sourceText(to));
      await expectTicked(page, to - from + 1);

      // A Shift-click on a ticked box unticks the run from the last box to it.
      const lastTicked = to - 3;
      await shiftClickRow(page, file.sourceText(lastTicked + 1));
      await expectTicked(page, lastTicked - from + 1);

      // The list jumped to its end, so it has not drawn most of these rows yet.
      await bulkBar(page)
        .getByRole("button", { name: uiText(bulkActionMessages.bulkApprove), exact: true })
        .click();
      await expectResult(
        page,
        uiText(messages.bulkApproveDone, { approved: lastTicked - from + 1 }),
      );
      const expected = Object.fromEntries(
        Object.entries(before).map(([key, translation]) => {
          const position = Number(key.split(".")[1]);
          return [
            key,
            position >= from && position <= lastTicked
              ? { ...translation, status: "approved" }
              : translation,
          ];
        }),
      );
      await vi.waitFor(
        async () => expect(await readTranslations(project.projectId)).toEqual(expected),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey editor.tick.hide
  it(
    "hides and unhides only the ticked strings, counts the ones it changed, and progress and downloads follow",
    async () => {
      const { page, identity } = await signIn();
      const project = await provisionNativeProjectFixture(identity, "Bulk hide");
      const { projectId } = project;
      const name = "shop.json";
      const source = Object.fromEntries(STRINGS.map(({ key, sourceText }) => [key, sourceText]));
      await uploadFileInBrowser(page, project, {
        name,
        mimeType: "application/json",
        content: JSON.stringify(source),
      });
      await vi.waitFor(
        async () =>
          expect(Object.keys(await readStringStates(projectId))).toHaveLength(STRINGS.length),
        BACKGROUND_WORK,
      );
      await seedTranslations(project, FRENCH, {
        cart: { text: "Votre panier", status: "draft" },
        pay: { text: "Payer", status: "approved" },
        cancel: { text: "Annuler la commande", status: "approved" },
      });
      // One of the ticked strings is hidden already.
      await db
        .update(translationKeys)
        .set({ isHidden: true })
        .where(and(eq(translationKeys.projectId, projectId), eq(translationKeys.key, "shipping")));

      const { base, headers } = await openContentEditorWithAuth(page, project, name);
      const expectProgress = (total: number) =>
        vi.waitFor(async () => {
          const response = await page.request.get(`${base}/locale-progress`, { headers });
          expect(response.status()).toBe(200);
          expect(await response.json()).toMatchObject({
            locales: [{ locale: FRENCH, phrases: { total, approved: 2 } }],
          });
        }, SAVED);
      await expectProgress(4);

      await tickRows(page, ["Your cart", "Need help?", "Shipping"]);
      await chooseBulkAction(page, bulkActionMessages.bulkHide);
      await expectResult(page, uiText(messages.stringsHidden, { count: 2 }));
      await expectHidden(projectId, "cart", "help", "shipping");
      await expectProgress(2);

      await openFilesPage(page, project, name);
      const download = await downloadApprovedTranslations(page, name, FRENCH);
      expect(JSON.parse(download.content.toString("utf8"))).toEqual({
        ...source,
        pay: "Payer",
        cancel: "Annuler la commande",
      });

      await openContentEditor(page, project, name);
      await showHidden(page, true);
      await expectQueueRows(page, ["Your cart", "Need help?", "Shipping"]);
      await tickRows(page, ["Your cart", "Need help?"]);
      await chooseBulkAction(page, bulkActionMessages.bulkUnhide);
      await expectResult(page, uiText(messages.stringsUnhidden, { count: 2 }));
      await expectHidden(projectId, "shipping");
      await expectProgress(4);

      await openContentEditor(page, project, name);
      await showHidden(page, false);
      await expectQueueRows(page, ["Your cart", "Pay now", "Cancel order", "Need help?"]);
    },
    TIMEOUT,
  );

  // @journey editor.tick.lock
  it(
    "locks and unlocks only the ticked strings, and counts the ones it changed",
    async () => {
      const { page, project, file, projectId } = await openAsManager();
      await openContentEditor(page, project, file.sourcePath);

      await tickRows(page, ["Your cart", "Pay now"]);
      await chooseBulkAction(page, bulkActionMessages.bulkLock);
      await expectResult(page, uiText(messages.stringsLocked, { count: 2 }));
      await expectLocks(projectId, inFrench("cart", "pay"));

      await tickRows(page, ["Pay now", "Cancel order"]);
      await chooseBulkAction(page, bulkActionMessages.bulkLock);
      await expectResult(page, uiText(messages.stringsLocked, { count: 1 }));
      await expectLocks(projectId, inFrench("cart", "pay", "cancel"));

      await tickRows(page, ["Your cart", "Pay now", "Need help?"]);
      await chooseBulkAction(page, bulkActionMessages.bulkUnlock);
      await expectResult(page, uiText(messages.stringsUnlocked, { count: 2 }));
      await expectLocks(projectId, inFrench("cancel"));

      await tickRows(page, ["Need help?", "Shipping"]);
      await chooseBulkAction(page, bulkActionMessages.bulkUnlock);
      await expectResult(page, uiText(messages.stringsUnlocked, { count: 0 }));
      await expectLocks(projectId, inFrench("cancel"));
    },
    TIMEOUT,
  );

  // @journey editor.tick.tag
  it(
    "adds one tag and removes another on ticked strings that do not all have them",
    async () => {
      const { page, project, file, projectId } = await openAsManager();
      const seededTags = {
        cart: ["checkout"],
        cancel: ["checkout", "legal"],
        help: ["release-7"],
        shipping: ["checkout"],
      };
      for (const [key, tags] of Object.entries(seededTags)) {
        await db
          .update(translationKeys)
          .set({ tags })
          .where(eq(translationKeys.id, file.keyIds[key]!));
      }
      await openContentEditor(page, project, file.sourcePath);

      await tickRows(page, ["Your cart", "Pay now", "Cancel order", "Need help?"]);
      await editTagsOfSelected(page, { add: ["release-7"], remove: ["checkout"] });
      // Need help? already had the one tag and not the other.
      await expectResult(page, uiText(messages.tagsSaved, { count: 3 }));
      await vi.waitFor(
        async () =>
          expect(await readStringStates(projectId)).toEqual({
            cart: { isHidden: false, tags: ["release-7"] },
            pay: { isHidden: false, tags: ["release-7"] },
            cancel: { isHidden: false, tags: ["legal", "release-7"] },
            help: { isHidden: false, tags: ["release-7"] },
            shipping: { isHidden: false, tags: ["checkout"] },
          }),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey editor.tick.lock
  it(
    "approves and locks in the editor's language only from the All languages table",
    async () => {
      const { page, project, file, projectId } = await openAsManager({
        targetLocales: [FRENCH, GERMAN],
      });
      const german = {
        cart: { text: "Ihr Warenkorb", status: "needs_review" as const },
        pay: { text: "Jetzt bezahlen", status: "needs_review" as const },
        cancel: { text: "Bestellung stornieren", status: "needs_review" as const },
      };
      await seedTranslations(project, GERMAN, german);
      const frenchBefore = await readTranslations(projectId);
      const language = languageName(FRENCH);
      const tickKeys = async (...keys: string[]) => {
        await tickRows(page, []);
        for (const key of keys) {
          await page
            .getByRole("checkbox", {
              name: uiText(stringCheckboxMessages.selectSegmentAria, { key }),
              exact: true,
            })
            .check();
        }
      };
      await openContentEditor(page, project, file.sourcePath);
      await applyLayoutPreset(page, "all-languages");

      await tickKeys("cart", "pay");
      await bulkBar(page)
        .getByRole("button", {
          name: uiText(bulkActionMessages.bulkApproveInLanguage, { language }),
          exact: true,
        })
        .click();
      await expectResult(page, uiText(messages.bulkApproveDone, { approved: 2 }));
      await vi.waitFor(
        async () =>
          expect(await readTranslations(projectId)).toEqual({
            ...frenchBefore,
            cart: { ...frenchBefore.cart, status: "approved" },
            pay: { ...frenchBefore.pay, status: "approved" },
          }),
        SAVED,
      );
      expect(await readTranslations(projectId, GERMAN)).toEqual(german);

      await tickKeys("cart", "cancel");
      await chooseBulkAction(page, bulkActionMessages.bulkLockInLanguage, { language });
      await expectResult(page, uiText(messages.stringsLocked, { count: 2 }));
      await expectLocks(projectId, inFrench("cart", "cancel"));

      // The lock is French only: the same string's German cell still opens and saves.
      await multilingualCell(page, "cart", GERMAN).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("textbox", { name: multilingualLabel("cart", GERMAN), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("Dein Warenkorb");
      await page.keyboard.press("Enter");
      await vi.waitFor(
        async () =>
          expect((await readTranslations(projectId, GERMAN)).cart?.text).toBe("Dein Warenkorb"),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey editor.tick.filter
  it(
    "selects and changes only the strings that a search or a filter shows",
    async () => {
      const { page, project, file, projectId } = await openAsManager();
      await openContentEditor(page, project, file.sourcePath);

      const selectAll = async (count: number) => {
        await tickRows(page, []);
        await page
          .getByRole("button", {
            name: uiText(contentEditorBulkBarMessages.selectAllVisible, { count }),
            exact: true,
          })
          .click();
        await expectTicked(page, count);
      };

      await searchFor(page, "Cancel order");
      await expectQueueRows(page, ["Cancel order"]);
      await selectAll(1);
      await chooseBulkAction(page, bulkActionMessages.bulkLock);
      await expectResult(page, uiText(messages.stringsLocked, { count: 1 }));
      await expectLocks(projectId, inFrench("cancel"));

      await searchFor(page, "");
      await expectQueueRows(
        page,
        STRINGS.map(({ sourceText }) => sourceText),
      );
      await tickRows(page, ["Shipping"]);
      await chooseBulkAction(page, bulkActionMessages.bulkHide);
      await expectResult(page, uiText(messages.stringsHidden, { count: 1 }));
      await expectHidden(projectId, "shipping");
      await showHidden(page, true);
      await expectQueueRows(page, ["Shipping"]);
      await selectAll(1);
      await chooseBulkAction(page, bulkActionMessages.bulkUnhide);
      await expectHidden(projectId);
    },
    TIMEOUT,
  );

  // @journey editor.tick.failed
  it(
    "says how far it got when a request fails halfway, and the list shows what was saved",
    async () => {
      const { page, identity } = await signIn();
      const project = await provisionNativeProjectFixture(identity, "Bulk failure");
      const { projectId } = project;
      const total = HIDE_BATCH + 20;
      const file = await seedLargeSourceFile(project, total);
      const saved = Array.from({ length: HIDE_BATCH }, (_, index) => `large.${index + 1}`);
      const everyKey = Array.from({ length: total }, (_, index) => `large.${index + 1}`);
      await openContentEditor(page, project, file.sourcePath);

      const tickAll = async (count: number) => {
        await tickRows(page, []);
        const selectAll = page.getByRole("button", {
          name: uiText(contentEditorBulkBarMessages.selectAllVisible, { count }),
          exact: true,
        });
        // The editor loads 50 strings at a time, as the list scrolls.
        await vi.waitFor(
          async () => {
            await scrollGridToBottom(page);
            expect(await selectAll.isVisible()).toBe(true);
          },
          { timeout: LOAD_ALL_MS, interval: 250 },
        );
        await selectAll.click();
        await expectTicked(page, count);
      };

      const isHide = (url: URL) => url.pathname.endsWith("/files/detail/cat/strings/hidden");
      let hideRequests = 0;
      const failSecondBatch = async (route: Route) => {
        if (route.request().method() !== "POST") return route.fallback();
        hideRequests += 1;
        if (hideRequests === 1) return route.fallback();
        await route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
          json: { error: "internal_error" },
        });
      };
      await tickAll(total);
      await page.route(isHide, failSecondBatch);
      try {
        await chooseBulkAction(page, bulkActionMessages.bulkHide);
        await expectFailure(
          page,
          uiText(messages.bulkChangePartlySaved, { completed: HIDE_BATCH, total }),
        );
      } finally {
        await page.unroute(isHide, failSecondBatch);
      }
      expect(hideRequests).toBe(2);
      await expectHidden(projectId, ...saved);
      await expectTicked(page, total);

      // The list is still at its end: the strings of the failed batch do not claim to be hidden.
      const last = editorRow(page, file.sourceText(total));
      await last.waitFor({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(
        async () =>
          expect(
            await last.getByText(uiText(filterNameMessages.filterHidden), { exact: true }).count(),
          ).toBe(0),
        SAVED,
      );
      // The filters are back once nothing is ticked.
      await bulkBar(page)
        .getByRole("button", { name: uiText(contentEditorBulkBarMessages.done), exact: true })
        .click();
      await showHidden(page, false);
      await editorRow(page, file.sourceText(1)).waitFor({ state: "detached" });
      await scrollGridToTop(page);
      await editorRow(page, file.sourceText(HIDE_BATCH + 1)).waitFor({ timeout: UI_TIMEOUT_MS });

      // The rest can be hidden once the server answers again.
      await tickAll(total - HIDE_BATCH);
      await chooseBulkAction(page, bulkActionMessages.bulkHide);
      await expectResult(page, uiText(messages.stringsHidden, { count: total - HIDE_BATCH }));
      await expectHidden(projectId, ...everyKey);
    },
    TIMEOUT,
  );

  // @journey editor.tick.roles
  it.each([
    { role: "translator", approves: false, tags: false },
    { role: "developer", approves: false, tags: true },
    { role: "reviewer", approves: true, tags: false },
  ] as const)(
    "offers a $role only the actions of their role, and go-svc refuses the others",
    async ({ role, approves, tags }) => {
      const { page, identity } = await signIn("admin");
      const { project, file } = await provisionEditorFixture(identity, STRINGS);
      const { projectId } = project;
      const { userId } = await signInMember(page, identity, role);
      // A translator changes only the strings an open task of theirs gives them.
      if (role === "translator") await seedTaskForFile(project, userId, file);
      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);

      await tickRows(page, ["Your cart", "Pay now"]);
      const approve = bulkBar(page).getByRole("button", {
        name: uiText(bulkActionMessages.bulkApprove),
        exact: true,
      });
      expect(await approve.count()).toBe(approves ? 1 : 0);
      await bulkBar(page)
        .getByRole("button", { name: uiText(contentEditorBulkBarMessages.more), exact: true })
        .click();
      const item = (message: keyof typeof bulkActionMessages) =>
        page.getByRole("menuitem", { name: uiText(bulkActionMessages[message]), exact: true });
      await item("bulkClearSelection").waitFor({ timeout: UI_TIMEOUT_MS });
      for (const action of [
        "bulkHide",
        "bulkUnhide",
        "bulkLock",
        "bulkUnlock",
        "bulkEditLimits",
        "bulkDeleteComments",
      ] as const) {
        expect(await item(action).count(), action).toBe(0);
      }
      expect(await item("bulkEditTags").count()).toBe(tags ? 1 : 0);
      await page.keyboard.press("Escape");

      const body = {
        sourcePath: file.sourcePath,
        externalStringIds: [file.keyIds.cart!, file.keyIds.pay!],
      };
      const refused: [string, object][] = [
        ["hidden", { ...body, isHidden: true }],
        ["locked", { ...body, isLocked: true, targetLocale: FRENCH }],
        ["max-length", { ...body, maxLength: 10 }],
        ["comments/delete", { ...body, targetLocale: FRENCH, onlyResolved: false }],
        ...(tags
          ? []
          : ([["tags", { ...body, addTags: ["release-7"], removeTags: [] }]] as [
              string,
              object,
            ][])),
      ];
      const snapshot = async () => ({
        strings: await readStringStates(projectId),
        locks: await readLocks(projectId),
        translations: await readTranslations(projectId),
      });
      const before = await snapshot();
      for (const [action, data] of refused) {
        const response = await page.request.post(`${base}/files/detail/cat/strings/${action}`, {
          headers,
          data,
        });
        expect(response.status(), action).toBe(403);
        expect(await response.json(), action).toMatchObject({ error: "forbidden" });
      }
      if (!approves) {
        const response = await page.request.post(`${base}/files/detail/cat/translations`, {
          headers,
          data: {
            sourcePath: file.sourcePath,
            targetLocale: FRENCH,
            externalStringId: file.keyIds.cart,
            text: "Votre panier",
            approve: true,
          },
        });
        expect(response.status(), "approve").toBe(403);
      }
      expect(await snapshot()).toEqual(before);
    },
    TIMEOUT,
  );
});
