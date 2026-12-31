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
 * The screen of one picture in the editor: every language beside it, more room for it with one key,
 * and the agent that changes its words. The AI mock writes the text of an image into the file
 * (helpers/image-file.ts), and the agent calls the tool that a message names.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { SUGGEST_PICTURE_WORDS_TOOL_NAME } from "@/lib/agent-contracts/picture-words";
import { pictureLanguagesMessages } from "@/packages/content-editor/arranging-pictures/picture-languages.messages";
import { pictureStudioMessages as studioMessages } from "@/packages/content-editor/arranging-pictures/picture-studio.messages";
import { askAgentMessages } from "@/packages/content-editor/asking-the-agent/ask-agent.messages";
import { imageTextListMessages } from "@/packages/content-editor/editing-images/image-text-list.messages";
import { imageViewerMessages } from "@/packages/content-editor/editing-images/image-viewer.messages";
import { savedStatusMessages } from "@/packages/strings/describing-strings/saved-status.messages";

import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import { openContentEditor, SAVED } from "../helpers/content-editor-fixture";
import { startFileJob, waitForFileJob } from "../helpers/file-job-fixture";
import { provisionImage, provisionTranslatedImage, readVariant } from "../helpers/image-fixture";
import { button } from "../helpers/screenshot-fixture";
import { languageNameText, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
/** Time for the agent to read a message, answer it and call its tool. */
const AGENT_ANSWER = { timeout: 90_000, interval: 250 };
const ENGLISH = "en-US";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const JAPANESE = "ja-JP";

/** The words beside the open image. */
function wordsPanel(page: Page) {
  return page.getByRole("complementary", {
    name: uiText(imageViewerMessages.layers),
    exact: true,
  });
}

/** The French words of one text, by its number in the list. */
function frenchWords(page: Page, index: number) {
  return wordsPanel(page).getByLabel(
    uiText(imageTextListMessages.replacement, { index, locale: FRENCH }),
    { exact: true },
  );
}

/** Reads the texts of the open image, and waits until they are listed. */
async function readTexts(page: Page) {
  await button(wordsPanel(page), imageViewerMessages.extract).click({ timeout: UI_TIMEOUT_MS });
  await frenchWords(page, 1).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function expectFrenchWords(page: Page, first: string, second: string) {
  await vi.waitFor(
    async () =>
      expect([
        await frenchWords(page, 1).inputValue(),
        await frenchWords(page, 2).inputValue(),
      ]).toEqual([first, second]),
    SAVED,
  );
}

describe("the screen of one picture", () => {
  useE2eBrowser();

  // @journey document.image.languages
  it(
    "lists an image in every language with where each stands, and opens the one a person picks",
    async () => {
      const image = await provisionImage("Spring sale", [FRENCH, GERMAN, JAPANESE], {
        width: 320,
        height: 180,
        color: [38, 92, 160],
      });
      const page = getE2ePage();
      const { projectId } = image;
      const job = await waitForFileJob(
        await startFileJob({ ...image, targetLocales: [FRENCH, GERMAN] }),
      );
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      const german = await readVariant(projectId, GERMAN);

      await openContentEditor(page, image.project, image.sourcePath);
      const editor = page.getByTestId("content-editor-workspace:center");
      const languages = editor.getByRole("list", {
        name: uiText(pictureLanguagesMessages.title),
        exact: true,
      });
      const language = (locale: string) =>
        languages.getByRole("button").filter({ hasText: languageNameText(locale) });
      /** The languages from top to bottom, with where each stands. */
      const expectStates = async (french: string) => {
        const expected = [
          [ENGLISH, uiText(pictureLanguagesMessages.original)],
          [FRENCH, french],
          [GERMAN, uiText(savedStatusMessages.statusNeedsReview)],
          [JAPANESE, uiText(pictureLanguagesMessages.missing)],
        ] as const;
        for (const [locale, state] of expected) {
          await language(locale)
            .getByText(state, { exact: true })
            .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        }
        expect(await languages.getByRole("button").count()).toBe(expected.length);
      };
      const expectCurrent = (locale: string) =>
        vi.waitFor(async () => {
          expect(await language(locale).getAttribute("aria-current")).toBe("true");
          expect(await languages.locator("[aria-current]").count()).toBe(1);
        }, SAVED);

      await expectStates(uiText(savedStatusMessages.statusNeedsReview));
      await expectCurrent(FRENCH);
      await button(editor, contentEditorFileViewMessages.approve).click();
      await vi.waitFor(
        async () =>
          expect(await readVariant(projectId, FRENCH)).toMatchObject({ status: "approved" }),
        SAVED,
      );
      await expectStates(uiText(savedStatusMessages.approved));

      await language(GERMAN).click();
      await expectCurrent(GERMAN);
      const localised = editor.getByRole("img", {
        name: uiText(imageViewerMessages.targetAlt),
        exact: true,
      });
      await vi.waitFor(
        async () => expect(await localised.getAttribute("src")).toContain(german.fileId),
        SAVED,
      );

      await language(ENGLISH).click();
      await expectCurrent(ENGLISH);
      await editor
        .getByRole("img", { name: uiText(imageViewerMessages.sourceAlt), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await localised.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      // Back to the language that was open.
      await language(GERMAN).click();
      await expectCurrent(GERMAN);
      await localised.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.wide
  it(
    "gives the picture more room with F and shows it alone with H, but not while someone types",
    async () => {
      const image = await provisionTranslatedImage("Spring sale", [FRENCH]);
      const { page } = image;
      await openContentEditor(page, image.project, image.sourcePath);
      const panel = wordsPanel(page);
      const wide = button(page, studioMessages.wide);
      const showPanels = page.getByRole("button", { name: uiText(studioMessages.showPanels) });
      const expectView = (view: "studio" | "wide" | "picture") =>
        vi.waitFor(async () => {
          const isAlone = view === "picture";
          expect(await panel.isVisible()).toBe(!isAlone);
          expect(await showPanels.isVisible()).toBe(isAlone);
          if (!isAlone) {
            expect(await wide.getAttribute("aria-pressed")).toBe(String(view === "wide"));
          }
        }, SAVED);
      await wide.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await readTexts(page);

      // The same letters in a field are only text.
      await frenchWords(page, 1).fill("");
      await frenchWords(page, 1).pressSequentially("fh");
      expect(await frenchWords(page, 1).inputValue()).toBe("fh");
      await expectView("studio");
      // Escape leaves the field.
      await page.keyboard.press("Escape");

      await page.keyboard.press("f");
      await expectView("wide");
      await page.keyboard.press("h");
      await expectView("picture");
      await page.keyboard.press("Escape");
      await expectView("wide");
      await page.keyboard.press("f");
      await expectView("studio");

      // The buttons do the same, and what was typed is still there.
      await button(page, studioMessages.onlyPicture).click();
      await expectView("picture");
      await showPanels.click();
      await expectView("wide");
      await wide.click();
      await expectView("studio");
      expect(await frenchWords(page, 1).inputValue()).toBe("fh");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.ask
  it(
    "asks the agent for other words, and keeps one and undoes the other before saving",
    async () => {
      const image = await provisionTranslatedImage("Sign out\nSee you soon", [FRENCH]);
      const { page } = image;
      const id = randomUUID().slice(0, 8);
      const typed = [`Se déconnecter ${id}`, `À très bientôt ${id}`] as const;
      const suggested = [`Quitter ${id}`, `Salut ${id}`] as const;
      const before = await readVariant(image.projectId, FRENCH);

      await openContentEditor(page, image.project, image.sourcePath);
      const panel = wordsPanel(page);
      await readTexts(page);
      await frenchWords(page, 1).fill(typed[0]);
      await frenchWords(page, 2).fill(typed[1]);

      const words = suggested.map((text, index) => ({ number: index + 1, text }));
      await panel
        .getByRole("textbox", { name: uiText(askAgentMessages.label), exact: true })
        .fill(
          `Make them shorter. MOCK_AI_CALL_TOOL ${SUGGEST_PICTURE_WORDS_TOOL_NAME} ${JSON.stringify({ words })}`,
        );
      await button(panel, askAgentMessages.send).click();
      await panel
        .getByText(uiText(askAgentMessages.changed, { count: 2 }), { exact: true })
        .waitFor({ state: "visible", timeout: AGENT_ANSWER.timeout });
      await expectFrenchWords(page, ...suggested);

      const choose = (action: "keep" | "undo", number: number) =>
        button(panel, askAgentMessages.forText, {
          action: uiText(askAgentMessages[action]),
          number,
        });
      await choose("keep", 1).click();
      await choose("undo", 2).click();
      await expectFrenchWords(page, suggested[0], typed[1]);
      await panel
        .getByText(uiText(askAgentMessages.byAgent), { exact: true })
        .first()
        .waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      // The agent changed a draft only: the person saves it, and the image stays as it was.
      await button(panel, imageViewerMessages.save).click();
      await panel
        .getByText(uiText(imageViewerMessages.previewOutdated), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readVariant(image.projectId, FRENCH)).toEqual(before);
      await openContentEditor(page, image.project, image.sourcePath);
      await frenchWords(page, 1).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectFrenchWords(page, suggested[0], typed[1]);
    },
    TEST_TIMEOUT_MS,
  );
});
