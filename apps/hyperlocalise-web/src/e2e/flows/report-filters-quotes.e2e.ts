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
import type { Page, Route } from "playwright";
import { describe, expect, it } from "vite-plus/test";
import * as XLSX from "xlsx";

import { costEstimateTabMessages } from "@/packages/reports/reading-reports/cost-estimate-tab.messages";
import { quoteDialogMessages } from "@/packages/reports/pricing-work/quote-dialog.messages";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { reportFormatMessages } from "@/packages/reports/showing-figures/report-format.messages";
import { reportNamesMessages } from "@/packages/reports/filtering-reports/report-names.messages";
import { reportSectionMessages } from "@/packages/reports/showing-figures/report-section.messages";
import { wordCountsTabMessages } from "@/packages/reports/reading-reports/word-counts-tab.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";

import { getE2ePage, loginWithRole, openDialog, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { toggleFilter } from "../helpers/filter-menu";
import { downloadWith } from "../helpers/glossary-interchange-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate } from "../helpers/job-template-fixture";
import {
  captureWork,
  openReport,
  seedSaves,
  seedTranslateTask,
  startReporting,
  utcDay,
  utcTime,
} from "../helpers/reporting-fixture";
import { pickViewIcon, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import { uiText } from "../helpers/ui-text";

/**
 * What people send clients from Reports, and the filters that choose what a report covers. The
 * scheduled job that records the work covers every workspace, so this flow runs on its own
 * (`SERIAL_FLOWS`).
 */

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const TIMEOUT = 300_000;
const SHOWN = { timeout: 30_000, interval: 250 };
const VISIBLE = { state: "visible", timeout: 30_000 } as const;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const TASK = "Translate the shop";
/** Longer than the app keeps a report without reading it again. */
const REPORT_IS_OLD_MS = 60_000;

/**
 * A shop in French and German with one French task, which Reports has counted, and a manual in
 * French alone.
 */
async function openWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginWithRole(page, "admin");
  const shop = await provisionNativeProjectFixture(admin, "Shop", {
    targetLocales: [FRENCH, GERMAN],
  });
  const manual = await provisionNativeProjectFixture(admin, "Manual", { targetLocales: [FRENCH] });
  await startReporting(shop.organizationId);
  const ana = await addTeammate(admin, shop.organizationId, "translator", {
    firstName: "Ana",
    lastName: "Silva",
  });
  // 3 words, 17 characters with spaces and 15 without.
  const file = await seedSourceFile(shop, "locales/shop.json", [
    { key: "save", sourceText: "Save your changes" },
  ]);
  const taskId = await seedTranslateTask(shop, {
    ownerUserId: ana.userId,
    keyIds: Object.values(file.keyIds),
    title: TASK,
  });
  await seedSaves(shop, [{ userId: ana.userId, keyId: file.keyIds.save!, at: utcTime(utcDay(1)) }]);
  await captureWork();
  return { page, shop, manual, taskId };
}

/** Answers every read of one of go-svc's reports with this failure until it is stopped. */
async function failReport(page: Page, report: string, status: number, error: string) {
  const matches = (url: URL) => url.pathname.endsWith(`/reports/${report}`);
  const handler = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({
      status,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": (await route.request().headerValue("origin")) ?? "*",
      },
      body: JSON.stringify({ error, message: "Refused by the test" }),
    });
  };
  await page.route(matches, handler);
  return () => page.unroute(matches, handler);
}

const chooseProject = (page: Page, name: string) =>
  toggleFilter(page, uiText(reportsFiltersMessages.project), name);

const searchParam = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);

describe.skipIf(!REPORTS_ENABLED)("report filters and quotes", () => {
  useE2eBrowser();

  // @journey report.quote
  it(
    "names the unit in a printed quote as in Excel, and quotes nothing go-svc now refuses",
    async () => {
      const { page, shop, taskId } = await openWorkspace();
      await openReport(page, shop.organizationSlug, "estimate", {
        tasks: taskId,
        unit: "characters_with_spaces",
      });
      const estimate = page.getByRole("table", {
        name: uiText(costEstimateTabMessages.tableLabel),
      });
      await estimate.waitFor(VISIBLE);
      const createQuote = page.getByRole("button", {
        name: uiText(quoteDialogMessages.openQuote),
      });
      const dialog = await openDialog(page, createQuote, uiText(quoteDialogMessages.title));

      const [printed] = await Promise.all([
        page.waitForEvent("popup", { timeout: 30_000 }),
        dialog.getByRole("button", { name: uiText(quoteDialogMessages.printPdf) }).click(),
      ]);
      const unit = uiText(reportFormatMessages.unitCharactersWithSpaces);
      await printed.getByRole("columnheader", { name: unit, exact: true }).waitFor(VISIBLE);
      const french = printed.getByRole("row").filter({ hasText: "French (France)" });
      expect((await french.getByRole("cell").allTextContents())[2]).toBe("17");
      await printed.close();

      const { body } = await downloadWith(
        page,
        dialog.getByRole("button", { name: uiText(quoteDialogMessages.downloadExcel) }),
      );
      const book = XLSX.read(body, { type: "buffer" });
      const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]!]!, {
        header: 1,
      });
      expect(rows).toContainEqual(["Units", "characters_with_spaces"]);
      const header = rows.find((row) => row[0] === "Language")!;
      const line = rows.find((row) => row[0] === FRENCH)!;
      expect(line[header.indexOf("Units")]).toBe(17);
      await dialog.getByRole("button", { name: uiText(formDialogMessages.cancel) }).click();
      await dialog.waitFor({ state: "hidden" });

      // Back on the estimate later, it is read again behind the figures loaded before.
      const report = (name: string) => page.getByRole("radio", { name, exact: true });
      await report(uiText(reportNamesMessages.tabCosts)).click();
      await estimate.waitFor({ state: "hidden" });
      const allow = await failReport(page, "cost-estimate", 403, "report_costs_forbidden");
      await page.clock.setFixedTime(Date.now() + REPORT_IS_OLD_MS);
      await report(uiText(reportNamesMessages.tabEstimate)).click();
      await page.getByText(uiText(reportSectionMessages.loadFailed)).waitFor(VISIBLE);
      expect(await createQuote.isDisabled()).toBe(true);
      expect(await estimate.count()).toBe(0);

      await allow();
      await page.getByRole("button", { name: uiText(reportSectionMessages.retry) }).click();
      await estimate.waitFor(VISIBLE);
      expect(await createQuote.isEnabled()).toBe(true);
    },
    TIMEOUT,
  );

  // @journey report.filter
  it(
    "drops a language the newly chosen project does not have, and keeps one it has",
    async () => {
      const { page, shop, manual } = await openWorkspace();
      await openReport(page, shop.organizationSlug, "words", {
        project: shop.projectId,
        language: GERMAN,
      });
      await chooseProject(page, manual.projectName);
      await expect.poll(() => searchParam(page, "project"), SHOWN).toBe(manual.projectId);
      expect(searchParam(page, "language")).toBeNull();

      await openReport(page, shop.organizationSlug, "words", {
        project: manual.projectId,
        language: FRENCH,
      });
      await chooseProject(page, shop.projectName);
      await expect.poll(() => searchParam(page, "project"), SHOWN).toBe(shop.projectId);
      expect(searchParam(page, "language")).toBe(FRENCH);
    },
    TIMEOUT,
  );

  // @journey report.filter.save
  // @journey home.jobs.same
  it(
    "saves a report with its dates and filters as a view, and opens it from another report",
    async () => {
      const { page, shop } = await openWorkspace();
      await openReport(page, shop.organizationSlug, "words", { range: "90", language: FRENCH });
      await chooseProject(page, shop.projectName);
      await expect.poll(() => searchParam(page, "project"), SHOWN).toBe(shop.projectId);

      await saveViewButton(page).click();
      const newView = viewForm(page);
      await newView.name.fill("French shop");
      await pickViewIcon(page, { icon: "translate", color: "Periwinkle" });
      await newView.create.click();
      await savedView(page, "French shop", { open: true }).waitFor(VISIBLE);

      await openReport(page, shop.organizationSlug, "time", { range: "7", language: GERMAN });
      await savedView(page, "French shop", { open: false }).click();
      await savedView(page, "French shop", { open: true }).waitFor(VISIBLE);
      expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
        tab: "words",
        range: "90",
        project: shop.projectId,
        language: FRENCH,
      });
      await page
        .getByRole("table", { name: uiText(wordCountsTabMessages.tableLabel) })
        .waitFor(VISIBLE);
    },
    TIMEOUT,
  );

  // @journey report.filter
  it(
    "says that a task search failed, and finds the task once it is tried again",
    async () => {
      const { page, shop, taskId } = await openWorkspace();
      const recover = await failReport(page, "jobs", 503, "reports_busy");
      await openReport(page, shop.organizationSlug, "estimate");
      const failure = page
        .getByRole("alert")
        .filter({ hasText: uiText(reportsFiltersMessages.tasksLoadFailed) });
      await failure.waitFor(VISIBLE);
      expect(await page.getByText(uiText(reportsFiltersMessages.noTasks)).count()).toBe(0);

      await recover();
      await failure.getByRole("button", { name: uiText(loadErrorMessages.retry) }).click();
      await failure.waitFor({ state: "hidden" });
      const box = page.getByRole("combobox", { name: uiText(reportsFiltersMessages.tasks) });
      await box.fill("no such task");
      await page.getByText(uiText(reportsFiltersMessages.noTasks)).waitFor(VISIBLE);
      await box.fill("the shop");
      await page.getByRole("option", { name: new RegExp(`^${TASK}`) }).click();
      await expect.poll(() => searchParam(page, "tasks"), SHOWN).toBe(taskId);
    },
    TIMEOUT,
  );
});
