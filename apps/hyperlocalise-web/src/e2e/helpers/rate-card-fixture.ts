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
import type { Page } from "playwright";

import { jobDetailTaskViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-task-view.messages";
import { manageRatesSheetMessages as sheetMessages } from "@/components/reports/manage-rates-sheet.messages";
import { reportsPageMessages } from "@/components/reports/reports-page.messages";
import { taskReportMessages } from "@/components/reports/task-report.messages";
import type { MatchBucket } from "@/lib/reporting/word-analysis";

import { openDialog } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { expectToast, openJobPage } from "./job-page-fixture";
import { chooseOption } from "./job-template-fixture";
import { openReport } from "./reporting-fixture";
import { uiText } from "./ui-text";

export type RateCard = {
  name: string;
  /** What a word of a post-edit or proofread task pays, in US dollars, as typed. */
  ratePerWord: string;
};

/** The step post-edit and proofread tasks are priced as. */
const REVIEW = () => uiText(reportsPageMessages.stepReview);

/**
 * Adds rate cards with one line each, for a post-edit or proofread, in Reports as an admin. Each
 * card pays `paidPercent` of the rate for the match bands named, and the full rate for the rest.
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
  await openReport(page, organizationSlug, "estimate");
  const sheet = await openDialog(
    page,
    page.getByRole("button", { name: uiText(reportsPageMessages.manageRates), exact: true }),
    uiText(sheetMessages.manageTitle),
  );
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
      const label = uiText(reportsPageMessages[`band_${band as MatchBucket}`]);
      await sheet
        .getByLabel(uiText(sheetMessages.percentLabel, { band: label }), { exact: true })
        .fill(String(percent));
    }
    await sheet.getByRole("button", { name: uiText(sheetMessages.addLine), exact: true }).click();
    await chooseOption(page, select(uiText(sheetMessages.sourceColumn)), input.languages.source);
    await chooseOption(page, select(uiText(sheetMessages.targetColumn)), input.languages.target);
    await chooseOption(page, select(uiText(sheetMessages.stepColumn)), REVIEW());
    await sheet
      .getByRole("textbox", { name: uiText(sheetMessages.rateColumn), exact: true })
      .fill(card.ratePerWord);
    await sheet.getByRole("button", { name: uiText(sheetMessages.save), exact: true }).click();
    // Once saved, the card is one of the list, and the panel shows it.
    await select(uiText(sheetMessages.rateCard))
      .filter({ hasText: card.name })
      .waitFor({ state: "visible", timeout: 30_000 });
  }
  await sheet
    .getByRole("button", { name: uiText(sheetMessages.cancel), exact: true })
    .last()
    .click();
  await sheet.waitFor({ state: "hidden" });
}

/** Opens the Report tab of a task, which people who see money have. */
export async function openTaskReport(page: Page, project: NativeProjectFixture, taskId: string) {
  await openJobPage(page, project, taskId);
  await page
    .getByRole("tab", { name: uiText(jobDetailTaskViewMessages.reportTab), exact: true })
    .click();
}

/** Prices a post-edit or proofread task on its Report tab: with a rate card, or for a fixed fee. */
export async function priceTask(
  page: Page,
  project: NativeProjectFixture,
  taskId: string,
  pricing: { cardName: string } | { fixedFee: string },
) {
  await openTaskReport(page, project, taskId);
  const dialog = await openDialog(
    page,
    page.getByRole("button", {
      name: uiText(taskReportMessages.setPricingLabel, { step: REVIEW() }),
      exact: true,
    }),
    uiText(taskReportMessages.pricingTitle, { step: REVIEW() }),
  );
  if ("cardName" in pricing) {
    const field = uiText(taskReportMessages.rateCardField);
    await chooseOption(
      page,
      dialog.getByRole("combobox", { name: field, exact: true }),
      pricing.cardName,
    );
  } else {
    await dialog
      .getByLabel(uiText(taskReportMessages.feeField), { exact: true })
      .fill(pricing.fixedFee);
  }
  await dialog
    .getByRole("button", { name: uiText(taskReportMessages.savePricing), exact: true })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await expectToast(page, uiText(taskReportMessages.pricingSaved));
}
