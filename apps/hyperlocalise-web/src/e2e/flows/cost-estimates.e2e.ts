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
 * What an estimate says work will cost, counted by hand from the seeded strings, and the quote made
 * from it. The scheduled job that records the work covers every workspace, so this flow runs on its
 * own (`SERIAL_FLOWS`).
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";
import * as XLSX from "xlsx";

import { costEstimateTabMessages as messages } from "@/packages/reports/reading-reports/cost-estimate-tab.messages";
import { rateTextMessages } from "@/packages/reports/pricing-work/rate-text.messages";
import { reportFormatMessages } from "@/packages/reports/showing-figures/report-format.messages";
import { quoteDialogMessages } from "@/packages/reports/pricing-work/quote-dialog.messages";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { db, schema } from "@/lib/database/client";
import { analyseTaskLanguage } from "@/lib/reporting/task-analysis";

import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { downloadWith } from "../helpers/glossary-interchange-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { toggleFilter } from "../helpers/filter-menu";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { attachMemory, seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { addRateCards, setTaskPricing } from "../helpers/rate-card-fixture";
import {
  captureWork,
  expectEstimate,
  expectFigure,
  openReport,
  readEstimateRows,
  seedReportTask,
  startReporting,
} from "../helpers/reporting-fixture";
import { uiText } from "../helpers/ui-text";

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const TIMEOUT = 420_000;
const SHOWN = { timeout: 30_000, interval: 250 };
const VISIBLE = { state: "visible", timeout: 30_000 } as const;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
/** What a word of a review pays, and the shares the cards pay for matched words. */
const STANDARD = { name: "Standard", ratePerWord: "0.20" };
const RUSH = { name: "Rush", ratePerWord: "0.40" };
const PAID_PERCENT = { "100": 10, "75-84": 50 };
const FEE_TASK = "Check the cover";

const chosenHere = (card: { name: string }) =>
  uiText(messages.pricedByCell, { card: card.name, sources: uiText(messages.pricedBy_chosen) });
const NO_LINE = { weighted: "—", rate: uiText(rateTextMessages.noRate), cost: "—" };

/**
 * A workspace with two rate cards that price French reviews, and a project with a memory and three
 * tasks that Reports has counted: a French one, a German one, and a French one for one string.
 */
async function openWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Estimates E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  const { organizationId } = project;
  await startReporting(organizationId);
  const add = (firstName: string, role: "localization_manager" | "translator") =>
    addTeammate(admin, organizationId, role, { firstName, lastName: "Costtest" });
  const manager = await add("Lou", "localization_manager");
  const translator = await add("Tess", "translator");

  const memory = await seedMemory(organizationId);
  await seedMemoryEntries(memory.id, {
    "Save your changes": "Enregistrez vos modifications",
    // Four of the 21 characters of "Print the blue ticket" differ: an 81% match.
    "Print the grey ticket": "Imprimez le billet gris",
  });
  await attachMemory(project, memory.id);
  const { keyIds } = await seedSourceFile(project, "locales/shop.json", [
    { key: "exact", sourceText: "Save your changes" }, // 3 words
    { key: "fuzzy", sourceText: "Print the blue ticket" }, // 4 words
    { key: "new", sourceText: "Weather looks wonderful in the mountains" }, // 6 words
    { key: "cover", sourceText: "Annual report" }, // 2 words
    { key: "unmatched", sourceText: "Bring one warm coat tonight" }, // 5 words
  ]);

  /** Gives the translator a task, and counts its strings as the workflow of a new task does. */
  const addTask = async (
    title: string,
    keys: readonly string[],
    { targetLocale = FRENCH, withoutMemory = false } = {},
  ) => {
    const jobId = await seedReportTask(project, {
      ownerUserId: translator.userId,
      keyIds: keys.map((key) => keyIds[key]!),
      title,
      step: "proofread",
      targetLocales: [targetLocale],
    });
    await analyseTaskLanguage({
      organizationId,
      projectId: project.projectId,
      jobId,
      step: "review",
      sourceLocale: "en-US",
      targetLocale,
      repositorySourceFileId: null,
      withoutMemory,
    });
    return jobId;
  };
  const tasks = {
    french: await addTask("Review the shop", ["exact", "fuzzy", "new"]),
    german: await addTask("Review the shop in German", ["new"], { targetLocale: GERMAN }),
    cover: await addTask(FEE_TASK, ["cover"]),
  };
  return { page, admin, project, manager, translator, tasks, addTask };
}

async function addCards(page: Page, organizationSlug: string) {
  await addRateCards(page, organizationSlug, {
    cards: [STANDARD, RUSH],
    languages: { source: "en-US", target: FRENCH },
    paidPercent: PAID_PERCENT,
  });
}

/** How many rates, priced tasks, budgets and costs the workspace has stored. */
async function countMoney(organizationId: string) {
  const { reportingRates, reportingTaskRates, reportingBudgets, reportingCosts } = schema;
  return {
    rates: await db.$count(reportingRates, eq(reportingRates.organizationId, organizationId)),
    taskRates: await db.$count(
      reportingTaskRates,
      eq(reportingTaskRates.organizationId, organizationId),
    ),
    budgets: await db.$count(reportingBudgets, eq(reportingBudgets.organizationId, organizationId)),
    costs: await db.$count(reportingCosts, eq(reportingCosts.organizationId, organizationId)),
  };
}

/** Picks the card that prices what no task or budget prices, in the report's filters. */
const chooseCard = (page: Page, name: string) =>
  toggleFilter(page, uiText(reportsFiltersMessages.rateCard), name);

/** Creates a quote from the open estimate and reads its Excel file, by the headings of its lines. */
async function downloadQuote(page: Page) {
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(quoteDialogMessages.openQuote) }),
    uiText(quoteDialogMessages.title),
  );
  const { body } = await downloadWith(
    page,
    dialog.getByRole("button", { name: uiText(quoteDialogMessages.downloadExcel) }),
  );
  await dialog.getByRole("button", { name: uiText(formDialogMessages.cancel) }).click();
  const book = XLSX.read(body, { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(book.Sheets[book.SheetNames[0]!]!, {
    header: 1,
    defval: "",
    blankrows: false,
  });
  const start = rows.findIndex(([first]) => first === "Language");
  const end = rows.findIndex((row) => row.includes("Total"));
  const heading = rows[start]!;
  const columns = ["Language", "Rate card", "Basis", "Rate", "Units", "Weighted units", "Amount"];
  return {
    lines: rows
      .slice(start + 1, end)
      .map((row) => columns.map((column) => row[heading.indexOf(column)])),
    total: rows[end]!.at(-1),
    notes: rows.slice(end + 1).map(([first]) => first),
  };
}

describe.skipIf(!REPORTS_ENABLED)("cost estimates", () => {
  useE2eBrowser();

  // @journey report.quote
  it(
    "estimates a whole project with the card chosen, and says what has no rate",
    async () => {
      const { page, project, addTask } = await openWorkspace();
      // The memory could not be read for this one, so nobody knows how well it matches.
      await addTask("Review the news", ["unmatched"], { withoutMemory: true });
      await captureWork();
      await addCards(page, project.organizationSlug);

      await openReport(page, project.organizationSlug, "estimate", { project: project.projectId });
      await page.getByText(uiText(messages.wholeProjectNote), { exact: true }).waitFor(VISIBLE);
      // French has 20 words: 3 at 10%, 4 at 50%, and 13 in full, the 5 not matched among them. That
      // is 15.3 weighted words of 20, so the memory saves 23.5%.
      const german = { language: GERMAN, words: "6", ...NO_LINE };
      for (const [card, rate, cost] of [
        [STANDARD, "$0.20", "$3.06"],
        [RUSH, "$0.40", "$6.12"],
      ] as const) {
        await chooseCard(page, card.name);
        await expect
          .poll(() => readEstimateRows(page), SHOWN)
          .toEqual([
            { ...german, pricedBy: chosenHere(card) },
            {
              language: FRENCH,
              words: "20",
              weighted: "15",
              rate: uiText(reportFormatMessages.perBasis_word, { rate }),
              pricedBy: chosenHere(card),
              cost: `~${cost}`,
            },
          ]);
        await expectEstimate(page, uiText(messages.estimatedCost), cost);
        await expectFigure(page, uiText(messages.memorySavings), "24%");
        await expectFigure(
          page,
          uiText(messages.weighted, { basis: uiText(messages.basis_word) }),
          "15",
        );
        await page
          .getByText(
            uiText(messages.noRateNote, { languages: GERMAN, count: 1, card: card.name }),
            { exact: true },
          )
          .waitFor(VISIBLE);
      }
      await page.getByText(uiText(messages.incomplete), { exact: true }).waitFor(VISIBLE);

      // The language with no line has no amount in the quote, which is not the same as zero.
      expect(await downloadQuote(page)).toEqual({
        lines: [
          [GERMAN, RUSH.name, "no rate", "", 6, "", ""],
          [FRENCH, RUSH.name, "per word", 0.4, 20, 15.3, 6.12],
        ],
        total: 6.12,
        notes: [
          "6 units have no rate and are not in the total.",
          "5 units could not be matched against translation memory and are priced as new work.",
        ],
      });

      // An estimate is only a calculation: looking at it prices, budgets and charges nothing.
      expect(await countMoney(project.organizationId)).toEqual({
        rates: 2,
        taskRates: 0,
        budgets: 0,
        costs: 0,
      });
    },
    TIMEOUT,
  );

  // @journey report.quote
  it(
    "adds a task's fixed fee to an estimate, which a manager can read and a translator cannot",
    async () => {
      const { page, project, manager, translator, tasks } = await openWorkspace();
      await captureWork();
      const { organizationSlug } = project;
      await addCards(page, organizationSlug);
      await setTaskPricing(page, project, tasks.cover, { fee: 50 });

      await switchTo(page, manager);
      const query = { tasks: `${tasks.french},${tasks.cover}`, card: STANDARD.name };
      await openReport(page, organizationSlug, "estimate", query);
      // 13 words, 8.3 of them weighted, are $1.66. The cover's two words are paid by its fee.
      await expect
        .poll(() => readEstimateRows(page), SHOWN)
        .toEqual([
          {
            language: FRENCH,
            words: "13",
            weighted: "8",
            rate: uiText(reportFormatMessages.perBasis_word, { rate: "$0.20" }),
            pricedBy: chosenHere(STANDARD),
            cost: "~$1.66",
          },
          {
            language: FRENCH,
            words: "2",
            weighted: "—",
            rate: uiText(rateTextMessages.fixedFee),
            pricedBy: "—",
            cost: "—",
          },
        ]);
      await expectEstimate(page, uiText(messages.estimatedCost), "$51.66");
      expect(await downloadQuote(page)).toEqual({
        lines: [
          [FRENCH, STANDARD.name, "per word", 0.2, 13, 8.3, 1.66],
          [FRENCH, "", "fixed fee", "", 2, "", ""],
          [`Fixed fee: ${FEE_TASK}`, "", "", "", "", "", 50],
        ],
        total: 51.66,
        notes: [],
      });

      // The manager may look at the rate cards but not change them.
      await page
        .getByRole("button", { name: uiText(reportsFiltersMessages.viewRates), exact: true })
        .waitFor(VISIBLE);
      expect(
        await page
          .getByRole("button", { name: uiText(reportsFiltersMessages.manageRates), exact: true })
          .count(),
      ).toBe(0);
      const estimate = `/reports/cost-estimate?jobIds=${tasks.french}`;
      const refused = { status: 403, body: { error: "report_costs_forbidden" } };
      const card = { name: STANDARD.name, defaultBasis: "word", lines: [] };
      expect((await requestAs(manager, "GET", estimate)).status).toBe(200);
      for (const person of [manager, translator]) {
        expect(await requestAs(person, "PUT", "/reports/rate-cards", card)).toMatchObject(refused);
      }
      for (const path of [estimate, "/reports/rate-cards"]) {
        expect(await requestAs(translator, "GET", path)).toMatchObject(refused);
      }
      expect((await countMoney(project.organizationId)).rates).toBe(2);
    },
    TIMEOUT,
  );
});
