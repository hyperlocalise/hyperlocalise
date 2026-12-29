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
 * What AI used for a string's translation, and what is left to check in it, in the "How it was
 * translated" panel and on the string's row. docker/ai-mock-e2e/server.mjs plays the model: its
 * translation is the source text after its language, so it never holds a glossary's French word.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorKeyTaskDialogMessages as dialogMessages } from "@/components/content-editor/project-file/content-editor-key-task-dialog.messages";
import { howTranslatedMessages as messages } from "@/packages/content-editor/explaining-translations/how-translated.messages";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  chooseAiTranslation,
  editorRow,
  openContentEditor,
  openKeyTaskDialog,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { seedEditorGlossary, seedEditorMemory } from "../helpers/editor-glossary-tm-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";

const CART = "Your cart is saved with Stripe for seven days";
const EMAIL = "We sent you an email";
const SIGN_OUT = "Sign out of this device";
const EMAIL_NOTE = "Shown after a new customer signs up";
const STRINGS: SeededString[] = [
  { key: "cart", sourceText: CART },
  { key: "email", sourceText: EMAIL, context: EMAIL_NOTE },
  { key: "signOut", sourceText: SIGN_OUT },
];
/** Close to the cart's text, but not close enough to be reused without the model. */
const CLOSE_MATCH = {
  source: "Your cart is saved for nine days",
  target: "Votre panier est conservé pendant neuf jours",
};
const MEMORY_NAME = "Shop memory E2E";

/**
 * Signs in as a localisation manager and has AI translate three strings. The cart has a term the
 * translation keeps (Stripe), one it misses (cart) and a close TM match. The email has a note. The
 * third string has nothing but its text.
 */
async function translateWithAi() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { project, file } = await provisionEditorFixture(identity, STRINGS, {
    targetLocales: [FRENCH],
  });
  const term = (source: string, target: string) => ({
    primaryTerm: source,
    terms: [
      { locale: "en-US", term: source },
      { locale: FRENCH, term: target },
    ],
  });
  await seedEditorGlossary(project, [term("cart", "panier"), term("Stripe", "Stripe")]);
  await seedEditorMemory(
    project,
    { [CLOSE_MATCH.source]: CLOSE_MATCH.target },
    { name: MEMORY_NAME },
  );
  await openContentEditor(page, project, file.sourcePath);

  const dialog = await openKeyTaskDialog(
    page,
    STRINGS.map(({ sourceText }) => sourceText),
  );
  await chooseAiTranslation(dialog);
  await dialog.getByRole("button", { name: uiText(dialogMessages.translate), exact: true }).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  await vi.waitFor(async () => {
    expect(await readTranslations(project.projectId)).toEqual(
      Object.fromEntries(
        STRINGS.map(({ key, sourceText }) => [
          key,
          { text: `[${FRENCH}] ${sourceText}`, status: "needs_review" },
        ]),
      ),
    );
  }, BACKGROUND_WORK);
  // What the model was given is kept just after its answer.
  await page.reload({ waitUntil: "domcontentloaded" });
  return { page, project };
}

/** The mark on a string's row that says AI wrote its translation. */
function aiMark(page: Page, sourceText: string, state: keyof typeof MARK_LABELS) {
  return editorRow(page, sourceText).getByRole("button", {
    name: uiText(MARK_LABELS[state]),
    exact: true,
  });
}

const MARK_LABELS = {
  plain: messages.openPanel,
  edited: messages.openPanelEdited,
  check: messages.openPanelCheck,
} as const;

function shows(page: Page, text: string | RegExp) {
  return page.getByText(text).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

describe("how AI translated a string", () => {
  useE2eBrowser();

  // @journey editor.suggest.ai > editor.suggest.ai.how
  it(
    "shows the terms, the TM match and the note that AI was given",
    async () => {
      const { page } = await translateWithAi();
      await openRow(editorRow(page, CART));
      await aiMark(page, CART, "check").click({ timeout: UI_TIMEOUT_MS });
      await shows(page, uiText(messages.termsUsed, { used: 1, total: 2 }));
      const terms = page.getByRole("listitem");
      await terms
        .filter({ hasText: "panier" })
        .filter({ hasText: uiText(messages.notInTranslation) })
        .waitFor({ state: "visible" });
      await terms
        .filter({ hasText: /Stripe.*Stripe/ })
        .filter({ hasText: uiText(messages.inTranslation) })
        .waitFor({ state: "visible" });
      const match = terms.filter({ hasText: MEMORY_NAME });
      await match.waitFor({ state: "visible" });
      const matchText = await match.innerText();
      expect(matchText).toContain(CLOSE_MATCH.source);
      expect(matchText).toContain(CLOSE_MATCH.target);
      expect(matchText).toMatch(/\d\d%/);

      // The panel follows the open string.
      await openRow(editorRow(page, EMAIL));
      await shows(page, uiText(messages.stringContext, { text: EMAIL_NOTE }));
      expect(await page.getByText(uiText(messages.termsUsed, { used: 1, total: 2 })).count()).toBe(
        0,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.suggest.ai > editor.suggest.ai.check
  it(
    "says which translations to check and why, until someone has corrected or approved them",
    async () => {
      const { page, project } = await translateWithAi();
      await aiMark(page, CART, "check").waitFor({ timeout: UI_TIMEOUT_MS });
      await aiMark(page, SIGN_OUT, "check").waitFor({ timeout: UI_TIMEOUT_MS });
      await aiMark(page, EMAIL, "plain").waitFor({ timeout: UI_TIMEOUT_MS });

      await openRow(editorRow(page, CART));
      await aiMark(page, CART, "check").click();
      const warning = page
        .locator('[data-slot="alert"]')
        .filter({ hasText: uiText(messages.checkTerm, { term: "cart" }) });
      await warning
        .getByText(uiText(messages.termMissing, { target: "panier" }))
        .waitFor({ timeout: UI_TIMEOUT_MS });

      await openRow(editorRow(page, SIGN_OUT));
      await shows(page, uiText(messages.textOnly));
      await shows(page, uiText(messages.textOnlyDescription));

      // Corrected by a person: AI's own text is still there to compare, and nothing is left to check.
      const corrected = "Votre panier est conservé avec Stripe pendant sept jours";
      await typeTranslation(page, editorRow(page, CART), corrected);
      await approveTranslation(editorRow(page, CART));
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).cart).toEqual({
          text: corrected,
          status: "approved",
        });
      }, SAVED);
      await aiMark(page, CART, "edited").waitFor({ timeout: UI_TIMEOUT_MS });
      await openRow(editorRow(page, CART));
      await shows(page, uiText(messages.termsUsed, { used: 2, total: 2 }));
      await shows(page, uiText(messages.originalText, { text: `[${FRENCH}] ${CART}` }));
      await shows(page, uiPattern(messages.changedBy));
      expect(await warning.count()).toBe(0);

      // Approved as it is, there is nothing left to check in it either.
      await approveTranslation(editorRow(page, SIGN_OUT));
      await aiMark(page, SIGN_OUT, "plain").waitFor({ timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );
});
