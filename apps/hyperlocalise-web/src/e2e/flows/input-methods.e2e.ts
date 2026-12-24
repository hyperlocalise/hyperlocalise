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
 * HL-1941: typing Japanese with an input method. Until the word is accepted, Enter and Escape belong
 * to the input method: they must not save, approve, send or cancel anything in the app. Chinese and
 * Korean input methods send the same events.
 */
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorQueueFilterCategoryMessages } from "@/components/content-editor/queue/content-editor-queue-filter-categories.messages";
import { jobDetailEditableTitleMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-editable-title.messages";
import { contentEditorCommentThreadsMessages } from "@/components/content-editor/editor/content-editor-comment-threads.messages";
import { contentEditorKeyContextEditorMessages } from "@/components/content-editor/intelligence/content-editor-key-context-editor.messages";
import {
  contentEditorEditorPanelMessages,
  contentEditorQueuePanelMessages,
  contentEditorTargetEditorMessages,
} from "@/components/content-editor/shared/content-editor.messages";

import { e2eBrowserName } from "../fixtures/browser-type";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  SAVED,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  recordSaves,
  rowText,
  rowTextBox,
  saveRowDraft,
  seedStringsTask,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  applyLayoutPreset,
  multilingualCell,
  multilingualLabel,
} from "../helpers/document-fixture";
import { expectQueueRows, openPanel } from "../helpers/editor-actions";
import { openInputMethod, type InputMethod } from "../helpers/input-method";
import { openJobPage, readJob } from "../helpers/job-page-fixture";
import { uiText } from "../helpers/ui-text";
import { removeFilterButton } from "../helpers/editor-filters";

const TEST_TIMEOUT = 180_000;
const UI_TIMEOUT = 30_000;
const JAPANESE = "ja-JP";
/** Long enough for a save or a search that a key wrongly started to show. */
const NOTHING_HAPPENS_MS = 1_000;

const CART: SeededString = { key: "cart", sourceText: "Your cart" };
const PAY: SeededString = { key: "pay", sourceText: "Pay now" };

/**
 * How the word is accepted: Safari sends the Enter key after the word, other browsers before. The
 * translation box is not tried Safari's way: ProseMirror handles it there, and only in Safari.
 */
const ACCEPT = [
  { browser: "Chrome", accept: (ime: InputMethod, word: string) => ime.accept(word) },
  { browser: "Safari", accept: (ime: InputMethod, word: string) => ime.acceptAsSafari(word) },
];

/** An administrator with a project from English to Japanese, and an input method. */
async function provision(strings: readonly SeededString[] = [CART, PAY]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const { project, file } = await provisionEditorFixture(await loginAsAdmin(page), strings, {
    targetLocales: [JAPANESE],
  });
  const ime = await openInputMethod(page);
  return { page, project, file, ime, saved: () => readTranslations(project.projectId, JAPANESE) };
}

async function openJapaneseEditor({ page, project, file }: Awaited<ReturnType<typeof provision>>) {
  await openContentEditor(page, project, file.sourcePath, undefined, JAPANESE);
}

/** Opens a row with the text cursor in its translation box. */
async function openTextBox(page: Page, sourceText: string) {
  const row = editorRow(page, sourceText);
  await openRow(row);
  await rowTextBox(row).click();
  return row;
}

const isOpen = (row: Locator) => row.evaluate((element) => element.hasAttribute("data-focused"));
const hasFocus = (field: Locator) =>
  field.evaluate((element) => element.contains(document.activeElement));

describe.skipIf(e2eBrowserName() !== "chromium")("typing with an input method", () => {
  useE2eBrowser();

  // @journey home.ime > editor.type
  it(
    "accepts a word with Enter, and saves the text only with Mod+S",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await provision();
      const { page, ime, saved } = world;
      await openJapaneseEditor(world);
      const row = await openTextBox(page, CART.sourceText);
      const { saves, stop } = recordSaves(page);

      for (const letters of ["あ", "あな", "あなた", "あなたの"]) await ime.compose(letters);
      await ime.accept("あなたの");
      await ime.compose("かーと");
      await ime.accept("カート");

      expect(await rowText(row)).toBe("あなたのカート");
      await page.waitForTimeout(NOTHING_HAPPENS_MS);
      expect(await isOpen(row)).toBe(true);
      expect(await hasFocus(rowTextBox(row))).toBe(true);
      expect(saves).toHaveLength(0);
      expect(await saved()).toEqual({});
      stop();

      const response = await saveRowDraft(page, row);
      expect(response.status()).toBe(200);
      await vi.waitFor(async () => {
        expect(await saved()).toEqual({ cart: { text: "あなたのカート", status: "draft" } });
      }, SAVED);
    },
  );

  // @journey home.ime > editor.type.keyboard
  it(
    "does not approve a translation whose last word is still being composed",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await provision();
      const { page, ime, saved } = world;
      await openJapaneseEditor(world);
      const row = await openTextBox(page, CART.sourceText);
      const { saves, stop } = recordSaves(page);

      await ime.compose("かーと");
      await ime.pressKey("Enter", { modifier: "Control" });
      await page.waitForTimeout(NOTHING_HAPPENS_MS);
      expect(saves).toHaveLength(0);
      expect(await isOpen(row)).toBe(true);
      stop();

      await ime.accept("カート");
      await page.keyboard.press("ControlOrMeta+Enter");
      await vi.waitFor(async () => {
        expect(await saved()).toEqual({ cart: { text: "カート", status: "approved" } });
      }, SAVED);
    },
  );

  // @journey home.ime
  it("drops only the word being composed on Escape", { timeout: TEST_TIMEOUT }, async () => {
    const world = await provision();
    const { page, ime } = world;
    await openJapaneseEditor(world);
    const row = await openTextBox(page, CART.sourceText);

    await ime.compose("あなたの");
    await ime.accept("あなたの");
    await ime.compose("かーと");
    await ime.cancel();

    expect(await rowText(row)).toBe("あなたの");
    expect(await isOpen(row)).toBe(true);
    expect(await hasFocus(rowTextBox(row))).toBe(true);
  });

  // @journey home.ime > editor.type.table
  it.each(ACCEPT)(
    "keeps a cell of the All languages table open while a word is composed, as in $browser",
    { timeout: TEST_TIMEOUT },
    async ({ accept }) => {
      const world = await provision();
      const { page, project, ime, saved } = world;
      await seedTranslations(project, JAPANESE, { cart: { text: "かご", status: "draft" } });
      await openJapaneseEditor(world);
      await applyLayoutPreset(page, "all-languages");
      await multilingualCell(page, "cart", JAPANESE).click({ timeout: UI_TIMEOUT });
      const cell = page.getByRole("textbox", {
        name: multilingualLabel("cart", JAPANESE),
        exact: true,
      });
      await cell.click({ timeout: UI_TIMEOUT });
      await page.keyboard.press("ControlOrMeta+a");

      await ime.compose("あなたの");
      await accept(ime, "あなたの");
      await page.waitForTimeout(NOTHING_HAPPENS_MS);
      expect(await saved()).toEqual({ cart: { text: "かご", status: "draft" } });
      expect(await hasFocus(cell)).toBe(true);

      await ime.compose("かーと");
      await ime.cancel();
      await page.waitForTimeout(NOTHING_HAPPENS_MS);
      expect(await saved()).toEqual({ cart: { text: "かご", status: "draft" } });
      expect(await hasFocus(cell)).toBe(true);

      await page.keyboard.press("ControlOrMeta+a");
      await ime.compose("かーと");
      await ime.accept("カート");
      await page.keyboard.press("Enter");
      await vi.waitFor(async () => {
        expect((await saved()).cart?.text.trim()).toBe("カート");
      }, SAVED);
    },
  );

  // @journey home.ime > editor.limit
  it(
    "counts the composed word against the character limit, not the letters typed for it",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await provision([{ ...CART, maxLength: 3 }, PAY]);
      const { page, ime, saved } = world;
      await openJapaneseEditor(world);
      const row = await openTextBox(page, CART.sourceText);

      await ime.compose("にほんご");
      await ime.accept("日本語");
      expect(await rowText(row)).toBe("日本語");
      await row
        .getByLabel(
          uiText(contentEditorTargetEditorMessages.characterCountAria, { count: 3, maxLength: 3 }),
        )
        .first()
        .waitFor({ timeout: UI_TIMEOUT });

      await page.keyboard.press("ControlOrMeta+Enter");
      await vi.waitFor(async () => {
        expect(await saved()).toEqual({ cart: { text: "日本語", status: "approved" } });
      }, SAVED);
    },
  );

  // @journey home.ime > editor.find.search > editor.find.tags
  it(
    "searches for the accepted word, and does not take a half-written tag",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await provision();
      const { page, project, ime } = world;
      await seedTranslations(project, JAPANESE, { pay: { text: "支払う", status: "draft" } });
      await openJapaneseEditor(world);
      await openRow(editorRow(page, PAY.sourceText));
      const search = page.getByLabel(uiText(contentEditorQueuePanelMessages.searchAria));
      await search.click();

      await ime.compose("しはらう");
      await ime.accept("支払う");
      expect(await search.inputValue()).toBe("支払う");
      await expectQueueRows(page, [PAY.sourceText]);

      await ime.compose("いま");
      await ime.cancel();
      expect(await search.inputValue()).toBe("支払う");

      // Chinese pinyin shows Latin letters until the word is chosen, and Enter keeps the letters.
      await search.fill("tag:");
      await ime.compose("anniu");
      await ime.accept("anniu");
      await page.waitForTimeout(NOTHING_HAPPENS_MS);
      expect(await search.inputValue()).toBe("tag:anniu");
      await page.keyboard.press("Enter");
      await removeFilterButton(page, contentEditorQueueFilterCategoryMessages.labels).waitFor({
        timeout: UI_TIMEOUT,
      });
    },
  );

  // @journey home.ime > query.comment
  it(
    "keeps a comment and a note for translators open while a word is composed",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await provision();
      const { page, ime } = world;
      await openJapaneseEditor(world);
      await openRow(editorRow(page, CART.sourceText));

      await openPanel(page, "comments");
      const comment = page.getByLabel(
        uiText(contentEditorCommentThreadsMessages.commentPlaceholder),
        { exact: true },
      );
      await comment.click({ timeout: UI_TIMEOUT });
      await ime.compose("ぼたん");
      await ime.pressKey("Enter", { modifier: "Control" });
      await ime.accept("ボタン");
      await ime.compose("ですか");
      await ime.cancel();
      expect((await comment.innerText()).trim()).toBe("ボタン");
      expect(await hasFocus(comment)).toBe(true);
      await page
        .getByRole("button", {
          name: uiText(contentEditorEditorPanelMessages.addComment),
          exact: true,
        })
        .click();
      await page
        .locator("[data-inspector-comments]")
        .getByRole("listitem")
        .filter({ hasText: "ボタン" })
        .waitFor({ timeout: UI_TIMEOUT });

      await openPanel(page, "key");
      await page
        .getByRole("button", {
          name: uiText(contentEditorKeyContextEditorMessages.addContext),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT });
      const note = page.getByRole("textbox", {
        name: uiText(contentEditorKeyContextEditorMessages.contextLabel),
      });
      await note.click();
      await ime.compose("ぼたん");
      await ime.accept("ボタン");
      await ime.compose("です");
      await ime.cancel();
      expect(await note.inputValue()).toBe("ボタン");
    },
  );

  // @journey home.ime
  it.each(ACCEPT)(
    "saves a job's title once Enter is pressed after the word, as in $browser",
    { timeout: TEST_TIMEOUT },
    async ({ accept }) => {
      const { page, project, file, ime } = await provision();
      const taskId = await seedStringsTask(project, {
        ownerUserId: project.userId,
        keyIds: Object.values(file.keyIds),
        title: "Checkout",
        targetLocales: [JAPANESE],
      });
      await openJobPage(page, project, taskId);
      const title = page.getByRole("textbox", {
        name: uiText(jobDetailEditableTitleMessages.titleAriaLabel),
        exact: true,
      });
      await title.click({ timeout: UI_TIMEOUT });
      await page.keyboard.press("ControlOrMeta+a");

      await ime.compose("けっさい");
      await accept(ime, "決済");
      await page.waitForTimeout(NOTHING_HAPPENS_MS);
      expect(await title.inputValue()).toBe("決済");
      expect(await hasFocus(title)).toBe(true);
      expect((await readJob(taskId)).title).toBe("Checkout");

      await ime.compose("がめん");
      await ime.cancel();
      expect(await title.inputValue()).toBe("決済");
      expect(await hasFocus(title)).toBe(true);

      await page.keyboard.press("Enter");
      await vi.waitFor(async () => {
        expect((await readJob(taskId)).title).toBe("決済");
      }, SAVED);
    },
  );
});
