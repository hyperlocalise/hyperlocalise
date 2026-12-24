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

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { translationMemoryDetailPageContentMessages as memoryPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";
import { tmAnalysisPageMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/analysis/_components/tm-analysis-page.messages";

import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile, signInMember } from "../helpers/content-editor-fixture";
import { failRequests } from "../helpers/failing-requests";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { chooseMenuItem, seedMemory } from "../helpers/library-fixture";
import { attachMemoryWithRole } from "../helpers/memory-role-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import {
  memoryMenuButton,
  memoryPath,
  openMemoryPage,
  seedEntries,
  snapshotEntries,
} from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 60_000;
const FRENCH = "French (France)";
const GERMAN = "German (Germany)";

/**
 * A file of five strings and 16 words, in a project into French and German, and two memories the
 * project uses. French has a match in context, an exact one and a near one; German has none.
 */
async function provisionWorld(role: "localization_manager" | "reviewer") {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const suffix = randomUUID().slice(0, 8);
  const project = await provisionNativeProjectFixture(owner, `Analysis ${suffix}`, {
    targetLocales: ["fr-FR", "de-DE"],
  });
  const file = await seedSourceFile(project, `locales/analysis-${suffix}.json`, [
    { key: "save", sourceText: "Save your changes" },
    { key: "save.again", sourceText: "Save your changes" },
    { key: "close", sourceText: "Close" },
    { key: "delete", sourceText: "Delete this files" },
    { key: "new", sourceText: "Nothing in memory looks like this" },
  ]);
  const memory = await seedMemory(project.organizationId, `Analysis memory ${suffix}`);
  const second = await seedMemory(project.organizationId, `Second memory ${suffix}`);
  await attachMemoryWithRole(project, memory.id, "working", { priority: 0 });
  await attachMemoryWithRole(project, second.id, "reference", { priority: 1 });
  await seedEntries(memory.id, [
    { sourceText: "Save your changes", targetText: "Enregistrer les modifications" },
    { sourceText: "Close", targetText: "Fermer", stringKey: "close" },
  ]);
  await seedEntries(second.id, [
    { sourceText: "Delete this file", targetText: "Supprimer ce fichier" },
  ]);
  await signInMember(page, owner, role);
  return { page, slug: project.organizationSlug, project, file, memory, second };
}

type World = Awaited<ReturnType<typeof provisionWorld>>;

/** Opens the analysis from the memory's menu and chooses the file. */
async function analyseFile({ page, slug, memory, file }: World) {
  await openMemoryPage(page, slug, memory.id);
  await chooseMenuItem(page, memoryMenuButton(page), uiText(memoryPageMessages.analysisAction));
  const analysis = page.getByTestId("page-translation-memory-analysis");
  // The memory's only project is chosen already.
  const picker = analysis.getByRole("combobox", { name: uiText(messages.file), exact: true });
  await picker.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await picker.click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("option", { name: file.sourcePath, exact: true }).click();
  return analysis;
}

/** The cells of a band's row, after its name: what translators do, segments, words, share. */
async function bandCells(page: Page, language: string, band: string) {
  const table = page.getByRole("table", {
    name: uiText(messages.breakdownTitle, { language }),
    exact: true,
  });
  await table.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const cells = await table
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: band, exact: true }) })
    .getByRole("cell")
    .allTextContents();
  return cells.slice(-3);
}

describe("translation memory match analysis", () => {
  useE2eBrowser();

  // @journey tm.analysis
  it(
    "HL-1638: compares a file with memory by language, and exports the same numbers",
    async () => {
      const world = await provisionWorld("localization_manager");
      const { page, file, memory, second } = world;
      const entries = await snapshotEntries(memory.id);
      const analysis = await analyseFile(world);

      expect(await bandCells(page, FRENCH, uiText(messages.band101))).toEqual(["1", "1", "6%"]);
      expect(await bandCells(page, FRENCH, uiText(messages.band100))).toEqual(["1", "3", "19%"]);
      expect(await bandCells(page, FRENCH, uiText(messages.band85))).toEqual(["1", "3", "19%"]);
      expect(await bandCells(page, FRENCH, uiText(messages.bandRepetition))).toEqual([
        "1",
        "3",
        "19%",
      ]);
      expect(await bandCells(page, FRENCH, uiText(messages.bandNew))).toEqual(["1", "6", "38%"]);
      expect(await bandCells(page, FRENCH, uiText(messages.total))).toEqual(["5", "16", "100%"]);
      for (const name of [memory.name, second.name]) {
        await analysis.getByText(name, { exact: true }).last().waitFor({ state: "visible" });
      }

      const download = page.waitForEvent("download");
      await analysis.getByRole("button", { name: uiText(messages.export), exact: true }).click();
      const csv = (await readPlaywrightDownload(await download)).toString("utf8");
      const lines = csv.trim().split("\n");
      expect(lines[1]).toContain(`"${file.sourcePath}","fr-FR"`);
      expect(lines[1]).toContain(`"${memory.name}; ${second.name}","Context match 101%","1","1"`);
      expect(lines.at(-1)).toContain('"Total","5","16","100.0%"');

      // German has nothing in memory: only new and repeated text.
      await analysis
        .getByRole("combobox", { name: uiText(messages.language), exact: true })
        .click();
      await page.getByRole("option", { name: GERMAN, exact: true }).click();
      expect(await bandCells(page, GERMAN, uiText(messages.band100))).toEqual(["0", "0", "0%"]);
      expect(await bandCells(page, GERMAN, uiText(messages.bandNew))).toEqual(["4", "13", "81%"]);
      await analysis
        .getByText(uiText(messages.noMatches, { language: GERMAN }))
        .waitFor({ state: "visible" });

      // Looking changes nothing.
      expect(await snapshotEntries(memory.id)).toEqual(entries);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.analysis.failed
  it(
    "HL-1638: a language that could not be compared says so, and works when tried again",
    async () => {
      const world = await provisionWorld("reviewer");
      const { page } = world;
      const requests = await failRequests(
        page,
        "GET",
        (url) =>
          url.pathname.endsWith("/match-analysis") &&
          url.searchParams.get("targetLocale") === "de-DE",
      );
      const analysis = await analyseFile(world);
      expect(await bandCells(page, FRENCH, uiText(messages.total))).toEqual(["5", "16", "100%"]);
      const retry = analysis.getByRole("button", { name: uiText(messages.retry), exact: true });
      await retry.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(requests.failed()).toBeGreaterThan(0);

      requests.recover();
      await retry.click();
      await analysis
        .getByText(uiText(messages.reusedOf, { share: "0%", words: 16 }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await retry.count()).toBe(0);
      await requests.stop();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.analysis.empty
  it(
    "HL-1638: a memory that no project uses has nothing to analyse",
    async () => {
      const { page, slug, project } = await provisionWorld("localization_manager");
      const unused = await seedMemory(project.organizationId, "Unused memory");
      await openPage(
        page,
        memoryPath(slug, `${unused.id}/analysis`),
        "page-translation-memory-analysis",
      );
      await page
        .getByText(uiText(messages.noProjectsTitle), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );
});
