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
import type { Locator, Page } from "playwright";

import { jobDetailTaskViewMessages } from "@/packages/jobs/viewing-jobs/job-detail-task-view.messages";
import { budgetsTabMessages } from "@/packages/reports/reading-reports/budgets-tab.messages";
import { setBudgetDialogMessages } from "@/packages/reports/pricing-work/set-budget-dialog.messages";
import { manageRatesSheetMessages as sheetMessages } from "@/packages/reports/pricing-work/manage-rates-sheet.messages";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { reportFormatMessages } from "@/packages/reports/showing-figures/report-format.messages";
import { taskReportMessages } from "@/packages/reports/reporting-on-tasks/task-report.messages";
import { taskPricingDialogMessages } from "@/packages/reports/pricing-work/task-pricing-dialog.messages";
import type { ReportStep } from "@/packages/reports/measuring-work/report-units";
import type { MatchBucket } from "@/packages/reports/measuring-work/match-bands";

import { waitForDone } from "./done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { openDialog } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { openJobPage } from "./job-page-fixture";
import { chooseOption } from "./job-template-fixture";
import { openReport } from "./reporting-fixture";
import { uiText } from "./ui-text";

export type RateCard = {
  name: string;
  /** What a word pays, in US dollars, as typed: a word of a post-edit or proofread task, unless `step` is named. */
  ratePerWord: string;
  /** Translation tasks, or post-edit and proofread tasks (when left out). */
  step?: ReportStep;
  /** Pay by the hour: `ratePerWord` is then what an hour pays. */
  hourly?: boolean;
  /** Which band a line's shares go by: the memory match when left out. */
  sharesBy?: "memory_match" | "post_edit";
};

/** What Reports calls a step. Post-edit and proofread tasks are priced as one step. */
const stepName = (step: ReportStep = "review") =>
  uiText(
    step === "review" ? reportFormatMessages.stepReview : reportFormatMessages.stepTranslation,
  );

/** Opens Manage rates in Reports as an admin. */
async function openManageRates(page: Page, organizationSlug: string) {
  await openReport(page, organizationSlug, "estimate");
  return openDialog(
    page,
    page.getByRole("button", { name: uiText(reportsFiltersMessages.manageRates), exact: true }),
    uiText(sheetMessages.manageTitle),
  );
}

async function closeManageRates(sheet: Locator) {
  await sheet
    .getByRole("button", { name: uiText(sheetMessages.cancel), exact: true })
    .last()
    .click();
  await sheet.waitFor({ state: "hidden" });
}

/** Changes what the only line of the workspace's only rate card pays, in Reports as an admin. */
export async function changeRate(page: Page, organizationSlug: string, rate: string) {
  const sheet = await openManageRates(page, organizationSlug);
  await sheet
    .getByRole("textbox", { name: uiText(sheetMessages.rateColumn), exact: true })
    .fill(rate);
  await sheet.getByRole("button", { name: uiText(sheetMessages.save), exact: true }).click();
  await waitForDone(page, doneMarkMessages.saved);
  await closeManageRates(sheet);
}

/**
 * Adds rate cards with one line each in Reports as an admin. Each card pays `paidPercent` of the rate for the match bands named, and the full rate for the rest.
 * The workspace must have no rate cards yet.
 */
export async function addRateCards(
  page: Page,
  organizationSlug: string,
  input: {
    cards: readonly RateCard[];
    languages: { source: string; target: string };
    paidPercent: Partial<Record<MatchBucket, number>>;
  },
) {
  const sheet = await openManageRates(page, organizationSlug);
  const select = (label: string) => sheet.getByRole("combobox", { name: label, exact: true });
  for (const [index, card] of input.cards.entries()) {
    // The panel starts on a new card only while the workspace has none.
    if (index > 0) {
      await chooseOption(
        page,
        select(uiText(sheetMessages.rateCard)),
        uiText(sheetMessages.newCard),
      );
    }
    await sheet
      .getByRole("textbox", { name: uiText(sheetMessages.cardName), exact: true })
      .fill(card.name);
    for (const [band, percent] of Object.entries(input.paidPercent)) {
      const label = uiText(reportFormatMessages[`band_${band as MatchBucket}`]);
      await sheet
        .getByLabel(uiText(sheetMessages.percentLabel, { band: label }), { exact: true })
        .fill(String(percent));
    }
    await sheet.getByRole("button", { name: uiText(sheetMessages.addLine), exact: true }).click();
    await chooseOption(page, select(uiText(sheetMessages.sourceColumn)), input.languages.source);
    await chooseOption(page, select(uiText(sheetMessages.targetColumn)), input.languages.target);
    await chooseOption(page, select(uiText(sheetMessages.stepColumn)), stepName(card.step));
    if (card.hourly) {
      await chooseOption(
        page,
        select(uiText(sheetMessages.basisColumn)),
        uiText(sheetMessages.basis_hour),
      );
    }
    if (card.sharesBy === "post_edit") {
      await chooseOption(
        page,
        select(uiText(sheetMessages.pricingColumn)),
        uiText(sheetMessages.pricing_post_edit),
      );
    }
    await sheet
      .getByRole("textbox", { name: uiText(sheetMessages.rateColumn), exact: true })
      .fill(card.ratePerWord);
    await sheet.getByRole("button", { name: uiText(sheetMessages.save), exact: true }).click();
    // Once saved, the card is one of the list, and the panel shows it.
    await select(uiText(sheetMessages.rateCard))
      .filter({ hasText: card.name })
      .waitFor({ state: "visible", timeout: 30_000 });
  }
  await closeManageRates(sheet);
}

/** Opens the Report tab of a task, which people who see money have. */
export async function openTaskReport(page: Page, project: NativeProjectFixture, taskId: string) {
  await openJobPage(page, project, taskId);
  await page
    .getByRole("tab", { name: uiText(jobDetailTaskViewMessages.reportTab), exact: true })
    .click();
}

/** What a task pays instead of its project budget's card. What is left out stays as it was. */
export type TaskPricing = {
  cardName?: string;
  /** How long the work should take, in minutes. */
  minutes?: number;
  /** A fixed fee for the step, in US dollars. */
  fee?: number;
};

/** Prices a step of a task, a post-edit or proofread unless named, on the task's Report tab. */
export async function setTaskPricing(
  page: Page,
  project: NativeProjectFixture,
  taskId: string,
  pricing: TaskPricing,
  taskStep?: ReportStep,
) {
  const step = stepName(taskStep);
  await openTaskReport(page, project, taskId);
  const dialog = await openDialog(
    page,
    page.getByRole("button", {
      name: uiText(taskReportMessages.setPricingLabel, { step }),
      exact: true,
    }),
    uiText(taskPricingDialogMessages.pricingTitle, { step }),
  );
  if (pricing.cardName) {
    await chooseOption(
      page,
      dialog.getByRole("combobox", {
        name: uiText(taskPricingDialogMessages.rateCardField),
        exact: true,
      }),
      pricing.cardName,
    );
  }
  for (const [label, value] of [
    [taskPricingDialogMessages.estimateField, pricing.minutes],
    [taskPricingDialogMessages.feeField, pricing.fee],
  ] as const) {
    if (value === undefined) continue;
    await dialog.getByRole("textbox", { name: uiText(label), exact: true }).fill(String(value));
  }
  await dialog
    .getByRole("button", { name: uiText(taskPricingDialogMessages.savePricing), exact: true })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await waitForDone(page, doneMarkMessages.saved);
}

/** Prices a post-edit or proofread task with a rate card, on the task's Report tab. */
export async function priceTask(
  page: Page,
  project: NativeProjectFixture,
  taskId: string,
  cardName: string,
) {
  await setTaskPricing(page, project, taskId, { cardName });
}

/** What the open Report tab says about the pricing of a task's step. */
export async function readTaskPricing(page: Page, step: ReportStep) {
  const row = page
    .getByRole("table", { name: uiText(taskReportMessages.pricingLabel), exact: true })
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: stepName(step), exact: true }) });
  const [, card, estimate, fee, action] = await row.getByRole("cell").allTextContents();
  return { card, estimate, fee, action };
}

// ---------------------------------------------------------------------------------------------
// Budgets
// ---------------------------------------------------------------------------------------------

/** Sets a project's budget in Reports as an admin. A card left out stays as it was. */
export async function setBudget(
  page: Page,
  project: NativeProjectFixture,
  { amount, cardName }: { amount: number; cardName?: string },
) {
  await openReport(page, project.organizationSlug, "budgets", { project: project.projectId });
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(budgetsTabMessages.setBudget), exact: true }),
    uiText(setBudgetDialogMessages.dialogTitle),
  );
  // The dialog fills in the project's budget once it has read it, and only then can be typed in.
  await dialog
    .getByRole("textbox", { name: uiText(setBudgetDialogMessages.amount), exact: true })
    .fill(String(amount));
  if (cardName) {
    await chooseOption(
      page,
      dialog.getByRole("combobox", { name: uiText(setBudgetDialogMessages.rateCard), exact: true }),
      cardName,
    );
  }
  await dialog
    .getByRole("button", { name: uiText(setBudgetDialogMessages.save), exact: true })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await waitForDone(page, doneMarkMessages.saved);
}
