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
import { randomUUID } from "node:crypto";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { dictionaryDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-detail-page-content.messages";
import { dictionaryLocalePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-locale-picker.messages";
import { dictionaryProjectsPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/_components/dictionary-projects-panel.messages";
import { db, schema } from "@/lib/database/client";
import { normalizeSpellcheckWord } from "@/lib/spellcheck-dictionary/normalize-word";

import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, openPage, waitForSettledPage } from "../fixtures/browser";
import { openEditorTool } from "./editor-glossary-tm-fixture";
import { editorRow, openContentEditor, openRow, SAVED } from "./content-editor-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { runScan } from "./qa-findings-fixture";
import { uiPattern, uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;
/** Time for the editor's checks to load after a row opens. */
const CHECKED = { timeout: 30_000, interval: 500 };

export type SeededDictionaryWord = { locale: string; word: string; matchCase?: boolean };

/** Adds a dictionary with these words, assigned to these projects, as seeded data. */
export async function seedDictionary(
  organizationId: string,
  input: {
    words: readonly SeededDictionaryWord[];
    projects?: readonly NativeProjectFixture[];
    sharedLocales?: string[];
    name?: string;
  },
) {
  const name = input.name ?? `Dictionary ${randomUUID().slice(0, 8)}`;
  const [dictionary] = await db
    .insert(schema.spellcheckDictionaries)
    .values({ organizationId, name, sharedLocales: input.sharedLocales ?? [] })
    .returning({ id: schema.spellcheckDictionaries.id });
  const dictionaryId = dictionary!.id;
  await seedDictionaryWords(dictionaryId, input.words);
  for (const project of input.projects ?? []) {
    const attached = await db
      .select({ id: schema.projectSpellcheckDictionaries.id })
      .from(schema.projectSpellcheckDictionaries)
      .where(eq(schema.projectSpellcheckDictionaries.projectId, project.projectId));
    await db.insert(schema.projectSpellcheckDictionaries).values({
      organizationId,
      projectId: project.projectId,
      dictionaryId,
      priority: attached.length,
    });
  }
  return { id: dictionaryId, name };
}

/** Adds words to a dictionary, as another person would have. */
export async function seedDictionaryWords(
  dictionaryId: string,
  words: readonly SeededDictionaryWord[],
) {
  await db.insert(schema.spellcheckDictionaryWords).values(
    words.map(({ locale, word, matchCase }) => {
      const normalized = normalizeSpellcheckWord(word);
      if (!normalized) {
        throw new Error(`A dictionary cannot hold "${word}"`);
      }
      return { dictionaryId, locale, ...normalized, matchCase: matchCase ?? false };
    }),
  );
  // go-svc caches a dictionary's words by this version, which each change raises.
  await db
    .update(schema.spellcheckDictionaries)
    .set({ wordsVersion: sql`${schema.spellcheckDictionaries.wordsVersion} + 1` })
    .where(eq(schema.spellcheckDictionaries.id, dictionaryId));
}

/** Fills a dictionary with this many made-up words of a locale, `mot1` and up. */
export async function fillDictionary(dictionaryId: string, locale: string, count: number) {
  await db.execute(sql`
    INSERT INTO ${schema.spellcheckDictionaryWords} (library_id, locale, word, word_normalized)
    SELECT ${dictionaryId}, ${locale}, 'mot' || n, 'mot' || n FROM generate_series(1, ${count}::int) n
  `);
}

/** How many words a dictionary has. */
export async function countDictionaryWords(dictionaryId: string) {
  return db.$count(
    schema.spellcheckDictionaryWords,
    eq(schema.spellcheckDictionaryWords.dictionaryId, dictionaryId),
  );
}

/** What a workspace's dictionaries hold: each one's words, projects and shared locales, by name. */
export async function readDictionaries(organizationId: string) {
  const dictionaries = await db
    .select({
      id: schema.spellcheckDictionaries.id,
      name: schema.spellcheckDictionaries.name,
      status: schema.spellcheckDictionaries.status,
      sharedLocales: schema.spellcheckDictionaries.sharedLocales,
    })
    .from(schema.spellcheckDictionaries)
    .where(eq(schema.spellcheckDictionaries.organizationId, organizationId))
    .orderBy(asc(schema.spellcheckDictionaries.name));
  const ids = dictionaries.map(({ id }) => id);
  const words = await db
    .select({
      dictionaryId: schema.spellcheckDictionaryWords.dictionaryId,
      locale: schema.spellcheckDictionaryWords.locale,
      word: schema.spellcheckDictionaryWords.word,
      matchCase: schema.spellcheckDictionaryWords.matchCase,
      source: schema.spellcheckDictionaryWords.source,
    })
    .from(schema.spellcheckDictionaryWords)
    .where(inArray(schema.spellcheckDictionaryWords.dictionaryId, ids))
    .orderBy(
      asc(schema.spellcheckDictionaryWords.locale),
      asc(schema.spellcheckDictionaryWords.wordNormalized),
    );
  const projects = await db
    .select({
      dictionaryId: schema.projectSpellcheckDictionaries.dictionaryId,
      projectId: schema.projectSpellcheckDictionaries.projectId,
    })
    .from(schema.projectSpellcheckDictionaries)
    .where(eq(schema.projectSpellcheckDictionaries.organizationId, organizationId))
    .orderBy(asc(schema.projectSpellcheckDictionaries.projectId));
  return dictionaries.map(({ id, ...dictionary }) => ({
    ...dictionary,
    words: words
      .filter((word) => word.dictionaryId === id)
      .map(({ dictionaryId: _, ...word }) => word),
    projectIds: projects
      .filter((project) => project.dictionaryId === id)
      .map(({ projectId }) => projectId),
  }));
}

/** Waits until the workspace's only dictionary matches this. */
export async function waitForDictionary(organizationId: string, expected: object) {
  await vi.waitFor(async () => {
    expect(await readDictionaries(organizationId)).toEqual([expect.objectContaining(expected)]);
  }, SAVED);
}

export function dictionaryPath(organizationSlug: string, dictionaryId: string) {
  return organizationPath(organizationSlug, `/dictionaries/${dictionaryId}`);
}

/** Opens a dictionary's page and waits for its projects and words to load. */
export async function openDictionary(page: Page, organizationSlug: string, dictionaryId: string) {
  await openPage(page, dictionaryPath(organizationSlug, dictionaryId), "page-dictionary");
  await dismissUpdateAnnouncer(page, 1_000);
  await waitForSettledPage(page);
}

/** Shows the words of a locale on an open dictionary page, also one it has no words in yet. */
export async function chooseDictionaryLocale(page: Page, locale: string) {
  await page
    .getByRole("button", { name: uiPattern(dictionaryLocalePickerMessages.triggerLabel) })
    .click();
  await page.getByPlaceholder(uiText(dictionaryLocalePickerMessages.search)).fill(locale);
  await page.getByRole("option").filter({ hasText: locale }).click();
  await page
    .getByRole("button", { name: uiText(dictionaryLocalePickerMessages.triggerLabel, { locale }) })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Adds a word or phrase to the locale an open dictionary page shows. */
export async function addDictionaryWord(page: Page, word: string) {
  await page.getByLabel(uiText(dictionaryDetailMessages.wordLabel), { exact: true }).fill(word);
  await page
    .getByRole("button", { name: uiText(dictionaryDetailMessages.addWord), exact: true })
    .click();
}

/** Assigns a project on an open dictionary page. */
export async function assignDictionaryProject(page: Page, projectName: string) {
  await page
    .getByRole("button", { name: uiText(dictionaryProjectsPanelMessages.assign), exact: true })
    .click();
  await page.getByPlaceholder(uiText(dictionaryProjectsPanelMessages.search)).fill(projectName);
  await page.getByRole("option").filter({ hasText: projectName }).click();
}

/**
 * Opens a file in the editor, opens the string with this source text, and checks which words its
 * spelling checks flag. Give a word that is always misspelled as well: a panel that has not
 * loaded then never matches.
 */
export async function expectEditorFlags(
  page: Page,
  input: {
    project: NativeProjectFixture;
    sourcePath: string;
    sourceText: string;
    locale?: string;
  },
  words: readonly string[],
) {
  await openContentEditor(page, input.project, input.sourcePath, undefined, input.locale);
  await openRow(editorRow(page, input.sourceText));
  await openEditorChecks(page);
  await waitForFlaggedWords(page, words);
}

/** Shows the checks of the string that is open in the editor. */
export async function openEditorChecks(page: Page) {
  await openEditorTool(page, "qa");
  // The findings of the last scan load apart from the live checks, and join them in the panel.
  await waitForSettledPage(page);
  await editorChecks(page).waitFor({ state: "visible", timeout: 60_000 });
}

/** The checks of the string that is open in the editor. */
export function editorChecks(page: Page) {
  // The panel also lists the string's QA history, which keeps words that are accepted by now.
  return page.locator("[data-qa-details]").getByTestId("editor-format-checks");
}

/** Waits until the spelling checks of the open string flag exactly these words. */
export async function waitForFlaggedWords(page: Page, words: readonly string[]) {
  const checks = editorChecks(page);
  await vi.waitFor(async () => {
    expect(await checks.getAttribute("aria-busy")).toBe("false");
    // The message comes from go-svc: the app has none to import for it.
    const flagged = (await checks.innerText()).matchAll(/"([^"]+)" may be misspelled/g);
    expect([...new Set([...flagged].map(([, word]) => word))].sort()).toEqual([...words].sort());
  }, CHECKED);
}

/** Runs a QA scan on the project's QA page, and returns the words it flags, as `key locale word`. */
export async function scanForMisspellings(
  page: Page,
  project: NativeProjectFixture,
  checker?: Parameters<typeof runScan>[2],
) {
  const run = await runScan(page, project, checker);
  const findings = await db
    .select({
      key: schema.translationQaFindings.key,
      locale: schema.translationQaFindings.targetLocale,
      relatedTokens: schema.translationQaFindings.relatedTokens,
    })
    .from(schema.translationQaFindings)
    .where(
      and(
        eq(schema.translationQaFindings.runId, run.id),
        eq(schema.translationQaFindings.checkType, "spelling"),
      ),
    );
  return findings
    .map(({ key, locale, relatedTokens }) => `${key} ${locale} ${relatedTokens[0]}`)
    .sort();
}
