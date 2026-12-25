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
 * HL-2032: AI writing help in a Markdown document in File view. A translator asks about a passage
 * they selected, or has a block or the whole document translated, sees what would change, and
 * keeps or refuses it. Only what they keep is saved.
 */
import type { MessageDescriptor } from "react-intl";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorConflictNoticeMessages as conflictMessages } from "@/packages/content-editor/working-together/conflict-notice.messages";
import { contentEditorDocumentPaneMessages as paneMessages } from "@/packages/content-editor/editing-text-files/document-pane.messages";
import { showingFilesMessages } from "../../packages/content-editor/showing-files/showing-files.messages";
import { documentEditorMessages as editorMessages } from "@/packages/documents/editing-documents/document-editor.messages";
import { markdownSelectionAiMessages as aiMessages } from "@/packages/ai/rewriting-with-ai/rewriting-with-ai.messages";

import { useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  openSecondEditor,
  readRevisions,
  readTranslations,
  SAVED,
  seedStringsTask,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import {
  markdownDocument,
  openUploadedDocument,
  type UploadedDocumentOptions,
} from "../helpers/document-fixture";
import { seedEditorGlossary } from "../helpers/editor-glossary-tm-fixture";
import {
  addColleague,
  clickParagraph,
  documentOn,
  download,
  draft,
  expectTranslations,
  keyOf,
  saveAsColleague,
  saveDocument,
  selectLine,
} from "../helpers/file-view-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI = { timeout: 30_000 };
/** The app asks a busy AI service three times, and waits longer each time. */
const AI = { timeout: 60_000 };
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const MD = ".md";

const WELCOME = "Welcome to the guide.";
const WELCOME_FR = "Bienvenue dans le guide.";
const TERMS = "Read the terms before you start.";
const TERMS_FR = "Lisez les conditions.";
const THANKS = "Thanks for reading.";
const THANKS_FR = "Merci de votre lecture.";
const PARAGRAPHS = [WELCOME, TERMS, THANKS];

/** What the AI mock answers for a passage of one line. */
const suggested = (text: string) => `[${FRENCH}] ${text}`;
/** The same text as it is stored: Markdown writes brackets with a backslash. */
const stored = (text: string) => `\\[${FRENCH}\\] ${text}`;
/** A downloaded document without those backslashes, to compare it with what a reader sees. */
const readable = (file: Buffer) => file.toString("utf8").replaceAll("\\", "");
/** Text as it is inside the JSON body of a request. */
const inJson = (text: string) => JSON.stringify(text).slice(1, -1);

const openGuide = (options: Partial<UploadedDocumentOptions> = {}) =>
  openUploadedDocument({
    namePrefix: "Document AI E2E",
    extension: MD,
    content: markdownDocument(PARAGRAPHS),
    segments: PARAGRAPHS,
    ...options,
  });

/** Translates the three paragraphs before the document opens. */
const translated: UploadedDocumentOptions["beforeOpen"] = (_page, { project, segments }) =>
  seedTranslations(project, FRENCH, {
    [keyOf(segments, WELCOME)]: draft(WELCOME_FR),
    [keyOf(segments, TERMS)]: draft(TERMS_FR),
    [keyOf(segments, THANKS)]: { text: THANKS_FR, status: "approved" },
  });

const SEEDED = {
  [WELCOME]: draft(WELCOME_FR),
  [TERMS]: draft(TERMS_FR),
  [THANKS]: { text: THANKS_FR, status: "approved" },
};

function idOf(segments: readonly { id: string; sourceText: string }[], sourceText: string) {
  return segments.find((segment) => segment.sourceText === sourceText)!.id;
}

// A selected passage.

const button = (page: Page, message: MessageDescriptor) =>
  page.getByRole("button", { name: uiText(message), exact: true });

const askButton = (page: Page) =>
  page
    .locator("[data-document-bubble-toolbar]")
    .getByRole("button", { name: uiText(aiMessages.ask), exact: true });

const popover = (page: Page) => page.locator("[data-markdown-bubble-menu]");

const popoverButton = (page: Page, message: MessageDescriptor) =>
  popover(page).getByRole("button", { name: uiText(message), exact: true });

/** Picks an AI action for the passage that is selected. */
async function ask(page: Page, action: MessageDescriptor) {
  await askButton(page).click(UI);
  await popoverButton(page, action).click(UI);
}

/** Waits for the suggestion, which shows in its own box while the document stays as it is. */
const seesSuggestion = (page: Page, text: string) =>
  popover(page)
    .getByText(text, { exact: true })
    .waitFor({ state: "visible", ...AI });

/** The translated side, which a person who may not edit sees too. */
const targetRegion = (page: Page) =>
  page.getByRole("region", {
    name: uiText(showingFilesMessages.targetHeading, { locale: FRENCH }),
    exact: true,
  });

const documentText = (page: Page) => documentOn(page, MD).textContent();

// Suggestions for whole blocks.

const cards = (page: Page) => documentOn(page, MD).locator("[data-suggestion-id]");
const cardOf = (page: Page, text: string) => cards(page).filter({ hasText: text });

const cardButton = (page: Page, text: string, message: MessageDescriptor) =>
  cardOf(page, text).getByRole("button", { name: uiText(message), exact: true });

/** Starts Translate document on its first choice, the blocks that have no translation. */
async function translateDocument(page: Page, blocks: number) {
  await button(page, editorMessages.translateDocument).click(UI);
  const dialog = page.getByRole("dialog", { name: uiText(editorMessages.translateDocument) });
  await dialog
    .getByText(uiText(editorMessages.translateScopeUntranslated, { count: blocks }))
    .first()
    .waitFor({ state: "visible", ...UI });
  await dialog
    .getByRole("button", { name: uiText(editorMessages.translateStart), exact: true })
    .click(UI);
}

const seesCards = (page: Page, count: number) =>
  vi.waitFor(async () => expect(await cards(page).count()).toBe(count), AI);

/** Picks Translate block in the menu beside a block. The menu's button shows on hover. */
async function translateBlock(page: Page, text: string) {
  await documentOn(page, MD).getByText(text).hover(UI);
  await button(page, editorMessages.blockMenu).click(UI);
  await page
    .getByRole("menuitem", { name: uiText(editorMessages.translateBlock), exact: true })
    .click(UI);
}

/** Puts the caret in a block, so the keyboard reaches the document, then saves. */
async function saveFrom(page: Page, text: string) {
  await documentOn(page, MD).getByText(text).first().click(UI);
  await saveDocument(page);
}

describe("asking AI about a selected passage", () => {
  useE2eBrowser();

  // @journey document.ai
  it(
    "shows a suggestion for each action, saves only the accepted one, and reopens an approved text",
    async () => {
      const uploaded = await openGuide({ beforeOpen: translated });
      const { page, project, segments, sourcePath } = uploaded;
      const actions: [MessageDescriptor, string][] = [
        [aiMessages.rewrite, "Rewrite the selected passage"],
        [aiMessages.shorten, "Shorten the selected passage"],
        [aiMessages.grammar, "Fix spelling, grammar, and punctuation"],
        [aiMessages.formal, "Make the selected passage more formal"],
      ];
      for (const [action, instruction] of actions) {
        await clickParagraph(page, MD, THANKS_FR);
        await selectLine(page);
        await ask(page, action);
        for (const locale of ["en-US", FRENCH]) {
          await popover(page)
            .getByText(locale, { exact: true })
            .waitFor({ state: "visible", ...UI });
        }
        await seesSuggestion(page, suggested(THANKS_FR));
        // The model was asked for this action, about this passage of this file.
        expect(
          await aiRequestsWithText(sourcePath, instruction, inJson(`Source text:\n\n${THANKS_FR}`)),
        ).toHaveLength(1);
        expect(await documentText(page)).not.toContain(FRENCH);
        if (action !== aiMessages.formal) {
          await popoverButton(page, aiMessages.dismiss).click();
          await popover(page).waitFor({ state: "hidden", ...UI });
        }
      }
      expect(await readTranslations(project.projectId)).toEqual(
        Object.fromEntries(
          Object.entries(SEEDED).map(([source, value]) => [keyOf(segments, source), value]),
        ),
      );

      await popoverButton(page, aiMessages.apply).click();
      await documentOn(page, MD)
        .getByText(suggested(THANKS_FR))
        .waitFor({ state: "visible", ...UI });
      await saveFrom(page, suggested(THANKS_FR));
      await expectTranslations(uploaded, { ...SEEDED, [THANKS]: draft(stored(THANKS_FR)) });
      expect(await readRevisions(idOf(segments, THANKS))).toEqual([
        { actorUserId: project.userId, text: stored(THANKS_FR), status: "draft" },
      ]);
      expect(await readRevisions(idOf(segments, TERMS))).toEqual([]);

      const file = readable(await download(uploaded));
      for (const text of [WELCOME_FR, TERMS_FR, suggested(THANKS_FR)]) expect(file).toContain(text);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai
  it(
    "replaces only what was selected: half a word, then two paragraphs",
    async () => {
      const uploaded = await openGuide({ beforeOpen: translated });
      const { page } = uploaded;
      await clickParagraph(page, MD, THANKS_FR);
      await page.keyboard.press("End");
      for (let i = 0; i < "ture.".length; i += 1) await page.keyboard.press("Shift+ArrowLeft");
      await ask(page, aiMessages.rewrite);
      await seesSuggestion(page, suggested("ture."));
      await popoverButton(page, aiMessages.apply).click();
      await saveFrom(page, "Merci de votre lec");
      const thanks = draft(`Merci de votre lec${stored("ture.")}`);
      await expectTranslations(uploaded, { ...SEEDED, [THANKS]: thanks });

      await clickParagraph(page, MD, WELCOME_FR);
      await selectLine(page, { next: true });
      await ask(page, aiMessages.rewrite);
      await popover(page)
        .getByText(suggested(TERMS_FR))
        .waitFor({ state: "visible", ...AI });
      await popoverButton(page, aiMessages.apply).click();
      await saveFrom(page, suggested(WELCOME_FR));
      await expectTranslations(uploaded, {
        [WELCOME]: draft(stored(WELCOME_FR)),
        [TERMS]: draft(stored(TERMS_FR)),
        [THANKS]: thanks,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai.terms
  it(
    "puts the approved term in with Use glossary",
    async () => {
      const source = "Open the workspace.";
      let termsLoaded: Promise<unknown> = Promise.resolve();
      const uploaded = await openGuide({
        content: markdownDocument([source]),
        segments: [source],
        beforeOpen: async (page, { project, segments }) => {
          await seedEditorGlossary(project, [
            {
              primaryTerm: "workspace",
              terms: [
                { locale: "en-US", term: "workspace" },
                { locale: FRENCH, term: "espace de travail" },
              ],
            },
          ]);
          await seedTranslations(project, FRENCH, {
            [keyOf(segments, source)]: draft("Ouvrez le workspace."),
          });
          // The editor loads the terms of the string it opens on.
          termsLoaded = page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname.endsWith("/files/detail/cat/concordance") &&
              response.ok(),
            { timeout: 120_000 },
          );
        },
      });
      const { page } = uploaded;
      await termsLoaded;
      await clickParagraph(page, MD, "Ouvrez le workspace.");
      await selectLine(page);
      await ask(page, aiMessages.glossary);
      await seesSuggestion(page, "Ouvrez le espace de travail.");
      await popoverButton(page, aiMessages.apply).click();
      await saveFrom(page, "Ouvrez le espace de travail.");
      await expectTranslations(uploaded, { [source]: draft("Ouvrez le espace de travail.") });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai.busy
  it(
    "says when AI is busy or refuses, keeps the text, and works on the next try",
    async () => {
      // In code, so that Markdown leaves the underscores alone.
      const busy = "Please wait `MOCK_AI_BUSY_3` a moment.";
      const refused = "Never answer `MOCK_AI_FAIL` this one.";
      const uploaded = await openGuide({
        content: markdownDocument([busy, refused]),
        segments: undefined,
      });
      const { page, segments, projectId } = uploaded;
      expect(segments).toHaveLength(2);
      const failed = popover(page)
        .getByRole("alert")
        .filter({ hasText: uiText(aiMessages.failed) });

      await clickParagraph(page, MD, "Never answer");
      await selectLine(page);
      await ask(page, aiMessages.rewrite);
      await failed.waitFor({ state: "visible", ...AI });
      expect(await popoverButton(page, aiMessages.apply).count()).toBe(0);
      await popoverButton(page, aiMessages.dismiss).click();
      expect(await documentText(page)).toContain("Never answer MOCK_AI_FAIL this one.");
      // The toolbar of the selection covers the paragraph above it, until the selection is gone.
      await clickParagraph(page, MD, "Never answer");

      // The app itself asks three times, and the third one is still turned away.
      await clickParagraph(page, MD, "Please wait");
      await selectLine(page);
      await ask(page, aiMessages.rewrite);
      await failed.waitFor({ state: "visible", ...AI });
      expect(await readTranslations(projectId)).toEqual({});
      await popoverButton(page, aiMessages.retry).click();
      await seesSuggestion(page, suggested(busy));
      await popoverButton(page, aiMessages.apply).click();
      await saveFrom(page, "Please wait");
      await vi.waitFor(
        async () =>
          expect(Object.keys(await readTranslations(projectId))).toEqual([segments[0]!.key]),
        SAVED,
      );
      const file = readable(await download(uploaded));
      expect(file).toContain(suggested(busy));
      expect(file).toContain(refused);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai.colleague
  it(
    "keeps the text a colleague saved while a suggestion was open",
    async () => {
      const uploaded = await openGuide();
      const { page } = uploaded;
      await clickParagraph(page, MD, THANKS);
      await selectLine(page);
      await ask(page, aiMessages.rewrite);
      await seesSuggestion(page, suggested(THANKS));
      await saveAsColleague(uploaded, THANKS, THANKS_FR);

      await popoverButton(page, aiMessages.apply).click();
      await saveFrom(page, suggested(THANKS));
      const notice = page.getByTestId("content-editor-stale-file-notice");
      await notice.waitFor({ state: "visible", ...UI });
      await expectTranslations(uploaded, { [THANKS]: draft(THANKS_FR) });
      await notice.getByRole("button", { name: uiText(conflictMessages.takeTheirs) }).click();
      await documentOn(page, MD)
        .getByText(THANKS_FR)
        .waitFor({ state: "visible", ...UI });
      expect(await documentText(page)).not.toContain(FRENCH);
      await expectTranslations(uploaded, { [THANKS]: draft(THANKS_FR) });
    },
    TEST_TIMEOUT_MS,
  );
});

describe("translating a document's blocks with AI", () => {
  useE2eBrowser();

  // @journey document.ai.accept
  it(
    "HL-2076: saves the accepted suggestion only, and loses the open ones when the person leaves",
    async () => {
      const uploaded = await openGuide();
      const { page, project, segments } = uploaded;
      await translateDocument(page, 3);
      await seesCards(page, 3);
      await page
        .getByText(uiText(paneMessages.reviewPendingSuggestions))
        .waitFor({ state: "visible", ...UI });
      // Each card says what would be added to the text, which is still above it.
      expect((await cardOf(page, WELCOME).locator("ins").allTextContents()).join("")).toContain(
        FRENCH,
      );
      expect(await readTranslations(project.projectId)).toEqual({});

      await cardButton(page, WELCOME, editorMessages.suggestionAccept).click();
      await cardButton(page, TERMS, editorMessages.suggestionReject).click();
      await seesCards(page, 1);
      await saveFrom(page, suggested(WELCOME));
      await expectTranslations(uploaded, { [WELCOME]: draft(stored(WELCOME)) });

      // An edit under an open suggestion makes it outdated: it can no longer be accepted.
      await documentOn(page, MD).getByText(THANKS).first().click(UI);
      await page.keyboard.press("End");
      await page.keyboard.type(" Bye.");
      await cardOf(page, THANKS)
        .getByText(uiText(editorMessages.suggestionOutdated))
        .waitFor({ state: "visible", ...UI });
      expect(await cardButton(page, THANKS, editorMessages.suggestionAccept).count()).toBe(0);
      await saveDocument(page);
      const saved = {
        [WELCOME]: draft(stored(WELCOME)),
        [THANKS]: draft(`${THANKS} Bye.`),
      };
      await expectTranslations(uploaded, saved);

      await page.reload({ waitUntil: "domcontentloaded" });
      await documentOn(page, MD)
        .getByText(`${THANKS} Bye.`)
        .waitFor({ state: "visible", ...AI });
      expect(await cards(page).count()).toBe(0);
      await expectTranslations(uploaded, saved);
      expect(await readRevisions(idOf(segments, TERMS))).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai.structure
  it(
    "keeps headings, bold, links, lists, tables and placeholders in the saved file",
    async () => {
      const lines = [
        "# Set up your project",
        "",
        "Open the **settings** page and read the [handbook](https://example.com/handbook).",
        "",
        "- Invite {name}",
        "- Pick a language",
        "",
        "| Plan | Price |",
        "| --- | --- |",
        "| Free | None |",
      ];
      const uploaded = await openGuide({ content: `${lines.join("\n")}\n`, segments: undefined });
      const { page, projectId, segments } = uploaded;
      await translateDocument(page, 4);
      await seesCards(page, 4);
      await button(page, editorMessages.acceptAll).click(UI);
      await seesCards(page, 0);
      await saveFrom(page, suggested("Set up your project"));

      const keys = segments.map(({ key }) => key).sort();
      await vi.waitFor(async () => {
        const translations = await readTranslations(projectId);
        expect(Object.keys(translations).sort()).toEqual(keys);
        for (const { text, status } of Object.values(translations)) {
          expect(status).toBe("draft");
          expect(text).toContain(FRENCH);
        }
      }, SAVED);
      const translations = Object.values(await readTranslations(projectId));
      expect(translations.filter(({ text }) => text.includes("{name}"))).toHaveLength(1);

      const file = readable(await download(uploaded));
      for (const text of [
        "# [fr-FR] Set up your project",
        "[fr-FR] Open the **settings** page and read the [handbook](https://example.com/handbook).",
        "- [fr-FR] Invite {name}",
        "- [fr-FR] Pick a language",
      ]) {
        expect(file).toContain(`${text}\n`);
      }
      expect(file).toMatch(/^\| \[fr-FR\] Plan +\| \[fr-FR\] Price +\|$/m);
      expect(file).toMatch(/^\| \[fr-FR\] Free +\| \[fr-FR\] None +\|$/m);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai.block
  it(
    "translates one block over a change made by hand, and undoes it",
    async () => {
      const uploaded = await openGuide({ beforeOpen: translated });
      const { page, sourcePath } = uploaded;
      await clickParagraph(page, MD, TERMS_FR);
      await selectLine(page);
      const byHand = "Lisez tout avant de commencer.";
      await page.keyboard.type(byHand);
      await saveDocument(page);
      await expectTranslations(uploaded, { ...SEEDED, [TERMS]: draft(byHand) });

      await translateBlock(page, byHand);
      await seesCards(page, 1);
      // The model translates the source again, and is given the text it would replace.
      expect(
        await aiRequestsWithText(
          sourcePath,
          inJson(`Source text:\n\n${TERMS}`),
          inJson(`Current target draft:\n${byHand}`),
        ),
      ).toHaveLength(1);
      await cards(page)
        .getByRole("button", { name: uiText(editorMessages.suggestionAccept), exact: true })
        .click();
      await saveFrom(page, suggested(TERMS));
      await expectTranslations(uploaded, { ...SEEDED, [TERMS]: draft(stored(TERMS)) });

      await page.keyboard.press("ControlOrMeta+z");
      await documentOn(page, MD)
        .getByText(byHand)
        .waitFor({ state: "visible", ...UI });
      await saveDocument(page);
      await expectTranslations(uploaded, { ...SEEDED, [TERMS]: draft(byHand) });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai.terms
  it(
    "HL-2077: gives each block its own glossary terms, and names how many blocks failed",
    async () => {
      const first = "Open the workspace.";
      const second = "Check the billing page.";
      const refused = "Never answer `MOCK_AI_FAIL` this one.";
      const uploaded = await openGuide({
        content: markdownDocument([first, second, refused]),
        segments: undefined,
        beforeOpen: async (_page, { project }) => {
          await seedEditorGlossary(
            project,
            [
              ["workspace", "espace de travail"],
              ["billing", "facturation"],
            ].map(([term, translation]) => ({
              primaryTerm: term!,
              terms: [
                { locale: "en-US", term: term! },
                { locale: FRENCH, term: translation! },
              ],
            })),
          );
        },
      });
      const { page, sourcePath } = uploaded;
      await translateDocument(page, 3);
      await page
        .getByText(uiText(editorMessages.translateFailed, { count: 1 }))
        .waitFor({ state: "visible", ...AI });
      await seesCards(page, 2);
      expect(await cardOf(page, "Never answer").count()).toBe(0);

      const requests = (block: string, term: string) =>
        aiRequestsWithText(sourcePath, inJson(`Source text:\n\n${block}`), `- ${term} -> `);
      expect(await requests(first, "workspace")).toHaveLength(1);
      expect(await requests(first, "billing")).toEqual([]);
      expect(await requests(second, "billing")).toHaveLength(1);
      expect(await requests(second, "workspace")).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("who gets AI writing help", () => {
  useE2eBrowser();

  // @journey document.ai.roles
  it.each([
    { name: "without an open task", taskLocale: null },
    { name: "whose task is in another language", taskLocale: GERMAN },
  ])(
    "offers none of it to a translator $name",
    async ({ taskLocale }) => {
      const uploaded = await openGuide({
        targetLocales: [FRENCH, GERMAN],
        beforeOpen: translated,
      });
      const { page, identity, project, segments, sourcePath } = uploaded;
      const translator = await addColleague(identity, project, "translator");
      if (taskLocale) {
        await seedStringsTask(project, {
          ownerUserId: translator.userId,
          keyIds: segments.map(({ id }) => id),
          targetLocales: [taskLocale],
        });
      }
      const second = await openSecondEditor(page, translator.identity, project, sourcePath);
      try {
        // Three clicks select the paragraph, also where it cannot be edited.
        await targetRegion(second.page)
          .getByText(TERMS_FR)
          .click({ clickCount: 3, ...UI });
        await vi.waitFor(
          async () =>
            expect(await second.page.evaluate(() => getSelection()?.toString())).toContain(
              TERMS_FR,
            ),
          UI,
        );
        expect(await askButton(second.page).count()).toBe(0);
        expect(await button(second.page, editorMessages.blockMenu).count()).toBe(0);
        expect(await button(second.page, editorMessages.translateDocument).count()).toBe(0);
        expect(await button(second.page, editorMessages.assistant).count()).toBe(0);
      } finally {
        await second.context.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.ai.roles
  it(
    "lets a translator accept a suggestion for a string of their open task",
    async () => {
      const uploaded = await openGuide({ beforeOpen: translated });
      const { page, identity, project, segments, sourcePath } = uploaded;
      const translator = await addColleague(identity, project, "translator");
      await seedStringsTask(project, {
        ownerUserId: translator.userId,
        keyIds: [idOf(segments, TERMS)],
      });
      const second = await openSecondEditor(page, translator.identity, project, sourcePath);
      try {
        // The document can be edited once the translator is on a string of their task.
        await targetRegion(second.page).getByText(TERMS_FR).click(UI);
        await clickParagraph(second.page, MD, TERMS_FR);
        await selectLine(second.page);
        await ask(second.page, aiMessages.formal);
        await seesSuggestion(second.page, suggested(TERMS_FR));
        await popoverButton(second.page, aiMessages.apply).click();
        await saveFrom(second.page, suggested(TERMS_FR));
        await expectTranslations(uploaded, { ...SEEDED, [TERMS]: draft(stored(TERMS_FR)) });
      } finally {
        await second.context.close();
      }
      expect(await readRevisions(idOf(segments, TERMS))).toEqual([
        { actorUserId: translator.userId, text: stored(TERMS_FR), status: "draft" },
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
