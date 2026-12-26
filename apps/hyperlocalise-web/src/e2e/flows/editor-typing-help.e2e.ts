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
 * Help while typing a translation: the list of keyboard shortcuts, characters a keyboard lacks,
 * characters that can't be seen, speaking instead of typing, switching between small and capital
 * letters, and inserting the tags, placeholders and numbers of the source.
 */
import type { Locator } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { formatUnicodeCodePoint } from "@/packages/content-editor/inserting-characters/unicode-characters";
import { contentEditorShortcutsDialogMessages } from "../../packages/content-editor/using-shortcuts/keyboard-shortcuts.messages";
import { dictateButtonMessages } from "../../packages/content-editor/dictating-translations/dictate-button.messages";
import { contentEditorUnicodePanelMessages as characterMessages } from "../../packages/content-editor/inserting-characters/unicode-panel.messages";
import { contentEditorRowSizeMessages } from "../../packages/content-editor/choosing-row-size/row-size.messages";
import type { HiddenCharacterKind } from "../../packages/strings/showing-messages/hidden-characters";
import { hiddenCharacterMessages } from "../../packages/strings/showing-messages/hidden-characters.messages";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  SAVED,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  rowText,
  rowTextBox,
  setDisplaySwitch,
  saveRowDraft,
} from "../helpers/content-editor-fixture";
import { openPanel } from "../helpers/editor-actions";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
const UI = { timeout: 30_000 };
const SOURCE = "Really?";

async function openString(sourceText = SOURCE) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const { project, file } = await provisionEditorFixture(await loginAsAdmin(page), [
    { key: "really", sourceText },
  ]);
  await openContentEditor(page, project, file.sourcePath);
  const row = editorRow(page, sourceText);
  await openRow(row);
  return { page, project, row };
}

describe("help while typing", () => {
  useE2eBrowser();

  // @journey editor.type.shortcuts
  it(
    "finds a shortcut in the list without leaving the text, and the shortcut works",
    async () => {
      const { page, project, row } = await openString();
      await rowTextBox(row).click();
      await page.keyboard.type("Vraiment");

      await page.keyboard.press("ControlOrMeta+/");
      const list = page.getByRole("dialog", { name: uiText(shortcutsMessages.title), exact: true });
      const shortcut = (message: Parameters<typeof uiText>[0]) =>
        list.getByRole("term").filter({ hasText: uiText(message) });
      await shortcut(contentEditorShortcutsDialogMessages.saveDraft).waitFor(UI);
      await shortcut(contentEditorShortcutsDialogMessages.approve).waitFor(UI);

      const search = list.getByRole("searchbox", { name: uiText(shortcutsMessages.search) });
      await search.fill("no such shortcut");
      await list
        .getByText(uiText(shortcutsMessages.noResults, { query: "no such shortcut" }))
        .waitFor(UI);
      // By its keys, for someone who remembers those and not what they do.
      await search.fill("ctrl shift v");
      await shortcut(contentEditorShortcutsDialogMessages.copySource).waitFor(UI);
      expect(await shortcut(contentEditorShortcutsDialogMessages.saveDraft).count()).toBe(0);

      await page.keyboard.press("ControlOrMeta+/");
      await list.waitFor({ state: "hidden", ...UI });
      // Back in the text, where the shortcut that was looked up saves it.
      await page.keyboard.type(" ?");
      await page.keyboard.press("ControlOrMeta+s");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).really).toEqual({
          text: "Vraiment ?",
          status: "draft",
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.type.characters
  it(
    "puts a character from the list where the cursor is, also one that can't be seen",
    async () => {
      const { page, project, row } = await openString();
      await rowTextBox(row).click();
      await page.keyboard.type("Vraiment?");
      await page.keyboard.press("ArrowLeft");

      await openPanel(page, "unicode");
      const search = page.getByRole("searchbox", { name: uiText(characterMessages.searchAria) });
      const character = (name: string, codePoint: number) =>
        page.getByRole("button", {
          name: uiText(characterMessages.insertAria, {
            name,
            code: formatUnicodeCodePoint(codePoint),
          }),
          exact: true,
        });
      await search.fill("zzz");
      await page.getByText(uiText(characterMessages.emptySearch, { query: "zzz" })).waitFor(UI);
      // French has a narrow space that doesn't break before a question mark.
      await search.fill("french");
      await character("NARROW NO-BREAK SPACE, NNBSP", 0x202f).click();
      await expect.poll(() => rowText(row), SAVED).toBe("Vraiment\u202f?");

      await search.fill("trademark");
      await character("TRADE MARK SIGN, ™", 0x2122).click();
      await expect.poll(() => rowText(row), SAVED).toBe("Vraiment\u202f™?");

      expect((await saveRowDraft(page, row)).status()).toBe(200);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).really).toEqual({
          text: "Vraiment\u202f™?",
          status: "draft",
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.type.hidden
  it(
    "marks characters that can't be seen while typing, and every space when asked",
    async () => {
      const { page, project, row } = await openString("Walk 10\u00a0km");
      const marks = (scope: Locator, kind: HiddenCharacterKind) =>
        scope.locator(`[data-hidden-character="${kind}"]`);
      const box = rowTextBox(row);
      // The source has one already, and pointing at it says what it is.
      const inSource = marks(row, "noBreakSpace");
      await inSource.waitFor(UI);
      await inSource.hover();
      await page
        .getByRole("tooltip")
        .filter({ hasText: uiText(hiddenCharacterMessages.noBreakSpace) })
        .waitFor(UI);

      await box.click();
      await page.keyboard.type("Marchez 10");
      expect(await marks(box, "noBreakSpace").count()).toBe(0);
      await page.keyboard.insertText("\u00a0");
      await marks(box, "noBreakSpace").waitFor(UI);
      await page.keyboard.type("kilo");
      await page.keyboard.insertText("\u200b");
      await page.keyboard.type("mètres");
      await marks(box, "zeroWidthSpace").waitFor(UI);
      // An ordinary space isn't marked until somebody asks for it.
      expect(await marks(box, "space").count()).toBe(0);

      const spaces = contentEditorRowSizeMessages.showSpaces;
      await setDisplaySwitch(page, spaces, true);
      await marks(box, "space").waitFor(UI);

      // The marks are only drawn: what is saved has the characters and nothing else.
      const translation = "Marchez 10\u00a0kilo\u200bmètres";
      expect((await saveRowDraft(page, row)).status()).toBe(200);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).really).toEqual({
          text: translation,
          status: "draft",
        });
      }, SAVED);

      // This browser remembers the choice.
      await page.reload();
      await marks(row, "space").first().waitFor(UI);
      await setDisplaySwitch(page, spaces, false);
      await expect.poll(() => marks(row, "space").count(), UI).toBe(0);
      expect(await marks(row, "noBreakSpace").count()).toBe(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.type.dictate
  it(
    "writes down a spoken translation where the cursor is, and saves it only when asked",
    async () => {
      // A tone for a microphone. It starts to sound with the click that starts the recording.
      await getE2ePage().addInitScript(() => {
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
          value: async () => {
            const context = new AudioContext();
            const output = context.createMediaStreamDestination();
            const tone = context.createOscillator();
            tone.connect(output);
            tone.start();
            await context.resume();
            return output.stream;
          },
        });
      });
      const { page, project, row } = await openString();
      await rowTextBox(row).click();
      await page.keyboard.type("Vraiment?");
      await page.keyboard.press("ArrowLeft");

      await row.getByRole("button", { name: uiText(dictateButtonMessages.dictate) }).click();
      const stop = row.getByRole("button", { name: uiText(dictateButtonMessages.stop) });
      await stop.waitFor(UI);
      await page.waitForTimeout(1_000);
      await stop.click();
      // The source is a question, so the model's full stop goes.
      const dictated = "Vraiment [fr] spoken translation?";
      await expect.poll(() => rowText(row), SAVED).toBe(dictated);
      expect((await readTranslations(project.projectId)).really).toBeUndefined();

      expect((await saveRowDraft(page, row)).status()).toBe(200);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).really).toEqual({
          text: dictated,
          status: "draft",
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.type.case
  it(
    "switches the letter case of a word and of a selection, and saves what is on screen",
    async () => {
      const { page, project, row } = await openString();
      await rowTextBox(row).click();
      await page.keyboard.type("mon iPhone {name}");
      const cursorToStart = async () => {
        // For 50 ms after its own changes, the editor doesn't hear that the cursor moved. Nobody
        // presses keys that fast.
        for (const key of ["ControlOrMeta+a", "ArrowLeft"]) {
          await page.waitForTimeout(100);
          await page.keyboard.press(key);
        }
        await page.waitForTimeout(100);
      };
      const text = () => expect.poll(() => rowText(row), SAVED);

      // Nothing is selected: only the word at the cursor changes, and the cursor stays in it.
      await cursorToStart();
      await page.keyboard.press("Shift+F3");
      await text().toBe("Mon iPhone {name}");
      await page.keyboard.press("Shift+F3");
      await text().toBe("MON iPhone {name}");
      await page.keyboard.press("Shift+F3");
      await text().toBe("mon iPhone {name}");

      // The whole text goes through every step and comes back as it was. The placeholder never changes.
      await page.keyboard.press("ControlOrMeta+a");
      for (const step of [
        "mon iphone {name}",
        "Mon iphone {name}",
        "Mon Iphone {name}",
        "MON IPHONE {name}",
        "mon iPhone {name}",
      ]) {
        await page.keyboard.press("Shift+F3");
        await text().toBe(step);
      }

      // The keys for a Mac, where F3 opens Mission Control. Undo takes back one press.
      await cursorToStart();
      await page.keyboard.press("Meta+Shift+U");
      await text().toBe("Mon iPhone {name}");
      await page.keyboard.press("Meta+Shift+U");
      await text().toBe("MON iPhone {name}");
      await page.keyboard.press("ControlOrMeta+z");
      await text().toBe("Mon iPhone {name}");

      expect((await saveRowDraft(page, row)).status()).toBe(200);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).really).toEqual({
          text: "Mon iPhone {name}",
          status: "draft",
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.type.tags
  // @journey editor.type.tags-all
  it(
    "inserts the source's tags, placeholders and numbers with one key, and all tags at once",
    async () => {
      const { page, project, row } = await openString("<b>{name}</b> bought 3 seats for {event}");
      const text = () => expect.poll(() => rowText(row), SAVED);
      await rowTextBox(row).click();

      // Each press inserts what comes next in the source.
      await page.keyboard.press("F8");
      await page.keyboard.press("F8");
      await page.keyboard.press("F8");
      await text().toBe("<b>{name}</b>");
      await page.keyboard.type(" a acheté trois ");
      // The number is written out: undo takes the 3 back, and the next press goes past it.
      await page.keyboard.press("F8");
      await text().toBe("<b>{name}</b> a acheté trois 3");
      await page.keyboard.press("ControlOrMeta+z");
      await text().toBe("<b>{name}</b> a acheté trois ");
      // The keys for a Mac, where F8 is Play/Pause.
      await page.keyboard.press("Alt+Shift+T");
      await text().toBe("<b>{name}</b> a acheté trois {event}");

      const button = (message: { defaultMessage: string; id: string }) =>
        row.getByRole("button", { name: uiText(message), exact: true });
      await button(contentEditorTargetEditorMessages.removeAllTagsAria).click();
      await text().toBe("a acheté trois ");

      // With words selected, the tags go around them.
      await page.waitForTimeout(100);
      await page.keyboard.press("ControlOrMeta+a");
      await page.waitForTimeout(100);
      await page.keyboard.press("F8");
      await text().toBe("<b>a acheté trois </b>");
      await page.keyboard.press("ControlOrMeta+Shift+F8");
      const translation = "<b>a acheté trois </b>{name}{event}";
      await text().toBe(translation);

      expect((await saveRowDraft(page, row)).status()).toBe(200);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).really).toEqual({
          text: translation,
          status: "draft",
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );
});
