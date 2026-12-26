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
 * "Your first strings": a translator's first visit to the editor shows four things to do on the real
 * strings, and ticks each one when it has happened. There is no tour before them.
 */
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { firstStringsMessages } from "@/packages/content-editor/starting-first-strings/first-strings.messages";
import { translationActionsMessages } from "@/packages/content-editor/writing-translations/translation-actions.messages";
import { issueSheetCreateIssueDialogMessages as queryMessages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import {
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  seedTaskForFile,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { blockingQaBadge } from "../helpers/editor-actions";
import {
  qaChecks,
  seedEditorMemory,
  SHOWN,
  targetBox,
  targetText,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import { readProjectQueries } from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const VISIBLE = { state: "visible", timeout: UI_TIMEOUT_MS } as const;

const CHECKOUT = "Go to checkout";
const CHECKOUT_IN_FRENCH = "Passer la commande";
const WELCOME = "Welcome back, {name}";
/** The saved translation lost the placeholder, which is a QA problem to fix. */
const WELCOME_BROKEN = "Bon retour";
const WELCOME_FIXED = "Bon retour, {name}";
const QUESTION = "Is this the button or the page title?";

describe("a translator's first strings", () => {
  useE2eBrowser();

  // @journey editor.open.first
  it(
    "ticks the four steps as they are done on real strings, with no tour, and stays closed after",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, [
        { key: "first.checkout", sourceText: CHECKOUT },
        { key: "first.welcome", sourceText: WELCOME, text: WELCOME_BROKEN, status: "draft" },
      ]);
      await seedEditorMemory(project, { [CHECKOUT]: CHECKOUT_IN_FRENCH });
      const translator = await signInMember(page, owner, "translator");
      await seedTaskForFile(project, translator.userId, file);

      const bar = page.getByRole("region", {
        name: uiText(firstStringsMessages.title),
        exact: true,
      });
      const step = (message: MessageDescriptor) =>
        bar.getByRole("listitem").filter({ hasText: uiText(message) });
      const openStep = (message: MessageDescriptor) =>
        step(message).getByRole("button").click({ timeout: UI_TIMEOUT_MS });
      const expectDone = async (done: MessageDescriptor[]) => {
        await bar
          .getByText(uiText(firstStringsMessages.progress, { done: done.length, total: 4 }), {
            exact: true,
          })
          .waitFor(VISIBLE);
        for (const message of done) {
          await step(message)
            .getByText(uiText(firstStringsMessages.done), { exact: true })
            .waitFor(VISIBLE);
        }
      };

      await openContentEditor(page, project, file.sourcePath);
      await expectDone([]);
      for (const title of [
        contentEditorLayoutOnboardingMessages.pickerTitle,
        contentEditorLayoutOnboardingMessages.tourCenterTitle,
      ]) {
        expect(await page.getByText(uiText(title)).count(), uiText(title)).toBe(0);
      }

      // 1. Use a memory match. The step opens the panel that has it.
      const checkout = editorRow(page, CHECKOUT);
      await openRow(checkout);
      await openStep(firstStringsMessages.memoryMatch);
      await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
      await targetBox(checkout).click();
      await page.keyboard.press("Alt+Digit1");
      await vi.waitFor(
        async () => expect(await targetText(checkout)).toBe(CHECKOUT_IN_FRENCH),
        SHOWN,
      );
      await expectDone([firstStringsMessages.memoryMatch]);

      // 2. Save it as a draft.
      await chooseStringAction(page, checkout, translationActionsMessages.draftAction);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["first.checkout"]).toEqual({
          text: CHECKOUT_IN_FRENCH,
          status: "draft",
        });
      }, SAVED);
      const halfway = [firstStringsMessages.memoryMatch, firstStringsMessages.draft];
      await expectDone(halfway);

      // The next visit goes on from there.
      await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
      await expectDone(halfway);

      // 3. Fix a problem in the saved translation.
      const welcome = editorRow(page, WELCOME);
      await openRow(welcome);
      await blockingQaBadge(welcome).waitFor(VISIBLE);
      await openStep(firstStringsMessages.qaCheck);
      await qaChecks(page).first().waitFor(VISIBLE);
      await expectDone(halfway);
      await typeTranslation(page, welcome, WELCOME_FIXED);
      const three = [...halfway, firstStringsMessages.qaCheck];
      await expectDone(three);

      // 4. Ask a query.
      await openStep(firstStringsMessages.query);
      const form = page.getByRole("dialog", { name: uiText(queryMessages.title), exact: true });
      await form
        .getByRole("textbox", { name: uiText(queryMessages.titleLabel), exact: true })
        .fill(QUESTION);
      await form.getByRole("button", { name: uiText(queryMessages.submit) }).click();
      await form.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect((await readProjectQueries(project.projectId)).map(({ title }) => title)).toEqual([
        QUESTION,
      ]);
      await expectDone([...three, firstStringsMessages.query]);

      // All four stay in view until the bar is closed, and it does not come back.
      await bar
        .getByRole("button", { name: uiText(firstStringsMessages.close), exact: true })
        .click();
      await bar.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      // The unsaved fix would make the browser ask before leaving.
      await chooseStringAction(page, welcome, translationActionsMessages.draftAction);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["first.welcome"]?.text).toBe(
          WELCOME_FIXED,
        );
      }, SAVED);
      await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
      await editorRow(page, CHECKOUT).waitFor(VISIBLE);
      await waitForSettledPage(page);
      expect(await bar.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
