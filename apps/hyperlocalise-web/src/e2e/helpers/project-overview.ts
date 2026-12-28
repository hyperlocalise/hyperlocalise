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
/** A project's overview page, and the progress the database says it must show. */
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { projectOverviewHeaderMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-header.messages";
import { projectOverviewLanguagesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-languages.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const MAIN = "main";
const PAGE_TIMEOUT_MS = 60_000;
const UI_TIMEOUT_MS = 30_000;

/** The name the app shows for a language. */
export function languageName(locale: string) {
  return formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, locale);
}

/** Opens the overview of a project with strings, which starts on `main`, and shows this branch. */
export async function openOverview(page: Page, project: NativeProjectFixture, branch = MAIN) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}`),
    "page-project-overview",
  );
  const switcher = (name: string) =>
    page.getByRole("button", {
      name: uiText(projectOverviewHeaderMessages.switchBranchLabel, { branch: name }),
      exact: true,
    });
  await switcher(MAIN).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  // The switcher does not open before the page hydrates.
  await waitForSettledPage(page);
  if (branch !== MAIN) {
    await switcher(MAIN).click();
    await page.getByRole("listitem").getByRole("button").filter({ hasText: branch }).click();
    await switcher(branch).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
    await waitForSettledPage(page);
  }
}

/** Waits until the overview suggests this as the next step. */
export async function expectNextStep(page: Page, message: MessageDescriptor) {
  await page
    .getByRole("heading", { name: uiText(message), exact: true, level: 2 })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** A button of the page or of a dialog, not of the sidebar, which has a **Review** section. */
export function overviewButton(page: Page, message: MessageDescriptor) {
  const scope = page.getByTestId("page-project-overview").or(page.getByRole("dialog"));
  const options = { name: uiText(message), exact: true };
  // Some of the page's buttons open another page, so they are links.
  return scope.getByRole("button", options).or(scope.getByRole("link", options));
}

/** Checks that the overview, once it has loaded, does not have these buttons. */
export async function expectNoOverviewButtons(page: Page, ...messages: MessageDescriptor[]) {
  await waitForSettledPage(page);
  for (const message of messages) {
    expect(await overviewButton(page, message).count(), uiText(message)).toBe(0);
  }
}

export function languagesTable(page: Page) {
  return page.getByRole("table", {
    name: uiText(projectOverviewLanguagesMessages.title),
    exact: true,
  });
}

/** A language's row in the overview's table. */
export function languageRow(page: Page, locale: string) {
  const progressBar = page.getByRole("meter", {
    name: uiText(projectOverviewLanguagesMessages.progressLabel, {
      language: languageName(locale),
    }),
    exact: true,
  });
  return languagesTable(page).getByRole("row").filter({ has: progressBar });
}

/** The languages the table lists, by name, from the top. */
export async function readLanguageOrder(page: Page) {
  const rows = await languagesTable(page)
    .getByRole("row")
    .filter({ has: page.getByRole("meter") })
    .all();
  return Promise.all(
    // The name is between the flag and the code of the language.
    rows.map(async (row) =>
      (await row.getByRole("rowheader").innerText())
        .split("\n")
        .filter((line) => line.trim())
        .at(-2)!
        .trim(),
    ),
  );
}

export type LanguageProgress = { translated: number | "<1"; approved: number | "<1" };

/** Waits until a language's row shows these percentages and this status. */
export async function expectLanguageRow(
  page: Page,
  locale: string,
  expected: LanguageProgress & { status?: string },
  timing: { timeout: number; interval: number } = { timeout: 30_000, interval: 250 },
) {
  const percent = (value: number | "<1") =>
    uiText(projectOverviewLanguagesMessages.percent, { percent: value });
  const cells = languageRow(page, locale).getByRole("cell");
  await vi.waitFor(async () => {
    // Status, progress bar, translated, approved, action. The language is the row's header.
    const texts = await cells.allInnerTexts();
    expect({ translated: texts[2]?.trim(), approved: texts[3]?.trim() }).toEqual({
      translated: percent(expected.translated),
      approved: percent(expected.approved),
    });
    if (expected.status !== undefined) {
      expect(texts[0]?.trim()).toBe(expected.status);
    }
  }, timing);
}

/** A share of words as the page shows it, rounded down. Only complete work is 100, only none is 0. */
function percentOf(words: number, total: number) {
  if (words === 0 || total === 0) return 0;
  if (words === total) return 100;
  return Math.floor((words * 100) / total) || "<1";
}

/**
 * A language's progress on one branch, worked out from the word counts and translations in the
 * database. Hidden strings do not count. go-svc fills in the word counts when the overview first
 * asks for progress, so open the page before.
 */
export async function readProgressFromDatabase(
  projectId: string,
  locale: string,
  branch = MAIN,
): Promise<LanguageProgress & { words: number }> {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  const rows = await db
    .select({
      key: keys.key,
      words: keys.sourceWordCount,
      text: translations.text,
      status: translations.status,
    })
    .from(keys)
    .leftJoin(
      translations,
      and(eq(translations.translationKeyId, keys.id), eq(translations.targetLocale, locale)),
    )
    .where(
      and(eq(keys.projectId, projectId), eq(keys.branchName, branch), eq(keys.isHidden, false)),
    );
  const uncounted = rows.filter(({ words }) => words === null).map(({ key }) => key);
  if (uncounted.length > 0) {
    throw new Error(`The words of these strings are not counted yet: ${uncounted.join(", ")}`);
  }
  const sumWords = (counted: typeof rows) =>
    counted.reduce((sum, { words }) => sum + (words ?? 0), 0);
  const translated = rows.filter(({ text, status }) => text?.trim() && status !== "rejected");
  const words = sumWords(rows);
  return {
    words,
    translated: percentOf(sumWords(translated), words),
    approved: percentOf(sumWords(translated.filter(({ status }) => status === "approved")), words),
  };
}
