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
 * A query about a string can be asked for all languages: it then shows beside the string in each of
 * them, and one answer closes it everywhere.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { contentEditorEditorIssuesSectionMessages as panelMessages } from "@/packages/content-editor/linking-queries/queries-panel.messages";
import { issueDetailPanelMessages } from "@/packages/queries/answering-queries/issue-detail-panel.messages";
import { issueSheetCreateIssueDialogMessages as formMessages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";
import { issueLabelMessages } from "@/packages/queries/tracking-queries/issue-labels.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
} from "../helpers/content-editor-fixture";
import { openPanel } from "../helpers/editor-actions";
import { chooseOption } from "../helpers/job-template-fixture";
import { openQuery, queryField, setQueryField } from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const VISIBLE = { state: "visible", timeout: UI_TIMEOUT_MS } as const;
const TEST_TIMEOUT_MS = 300_000;
const LAUNCH = "Launch";
const ALL_LANGUAGES = uiText(issueLabelMessages.allLanguages);

/** Asks a query about the open string, for the open language unless `forAll`. */
async function askQuery(page: Page, title: string, forAll: boolean) {
  await page.getByRole("button", { name: uiText(panelMessages.createIssue), exact: true }).click();
  const form = page.getByRole("dialog", { name: uiText(formMessages.title), exact: true });
  await form
    .getByRole("textbox", { name: uiText(formMessages.titleLabel), exact: true })
    .fill(title);
  const language = form.getByRole("combobox", {
    name: uiText(formMessages.localeLabel),
    exact: true,
  });
  await language.filter({ hasText: "French" }).waitFor(VISIBLE);
  if (forAll) {
    await chooseOption(page, language, ALL_LANGUAGES);
  }
  await form.getByRole("button", { name: uiText(formMessages.submit) }).click();
  await form.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  await page.getByRole("link").filter({ hasText: title }).waitFor(VISIBLE);
}

describe("a query for all languages", () => {
  useE2eBrowser();

  // @journey query.raise > query.raise.languages
  it(
    "shows beside the string in every language until one answer closes it",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(
        admin,
        [{ key: "home.cta", sourceText: LAUNCH }],
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      const forAll = "Is this a verb or a noun?";
      const forFrench = "Formal or informal?";

      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, LAUNCH));
      await openPanel(page, "queries");
      await askQuery(page, forAll, true);
      await askQuery(page, forFrench, false);

      const saved = await db
        .select({
          id: schema.issueSheetIssues.id,
          title: schema.issueSheetIssues.title,
          targetLocale: schema.issueSheetIssues.targetLocale,
          translationKeyId: schema.issueSheetIssues.translationKeyId,
        })
        .from(schema.issueSheetIssues)
        .where(eq(schema.issueSheetIssues.projectId, project.projectId));
      const translationKeyId = file.keyIds["home.cta"]!;
      expect(saved).toHaveLength(2);
      expect(saved).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ title: forAll, targetLocale: null, translationKeyId }),
          expect.objectContaining({ title: forFrench, targetLocale: "fr-FR", translationKeyId }),
        ]),
      );

      // German has the one for all languages, and not the French one.
      const openGerman = async () => {
        await openContentEditor(page, project, file.sourcePath, undefined, "de-DE");
        await openRow(editorRow(page, LAUNCH));
        await openPanel(page, "queries");
      };
      await openGerman();
      const inGerman = page.getByRole("link").filter({ hasText: forAll });
      await inGerman.waitFor(VISIBLE);
      expect(await page.getByRole("link").filter({ hasText: forFrench }).count()).toBe(0);

      // Its page says so, and resolving it there closes it for every language.
      const id = saved.find(({ title }) => title === forAll)!.id;
      await openQuery(page, project, { id, title: forAll });
      await queryField(page, issueDetailPanelMessages.fieldLocale)
        .filter({ hasText: ALL_LANGUAGES })
        .waitFor(VISIBLE);
      await setQueryField(
        page,
        issueDetailPanelMessages.fieldStatus,
        uiText(issueLabelMessages.statusResolved),
      );
      await openGerman();
      await page
        .getByRole("button", { name: uiText(issueLabelMessages.statusResolved) })
        .waitFor(VISIBLE);
    },
    TEST_TIMEOUT_MS,
  );
});
