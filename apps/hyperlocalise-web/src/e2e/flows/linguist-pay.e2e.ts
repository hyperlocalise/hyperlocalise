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
import { describe, expect, it } from "vite-plus/test";

import { estimateMessages } from "@/components/ui/estimate.messages";
import { budgetsTabMessages } from "@/packages/reports/reading-reports/budgets-tab.messages";
import { contributorsTabMessages } from "@/packages/reports/reading-reports/contributors-tab.messages";
import { manageRatesSheetMessages } from "@/packages/reports/pricing-work/manage-rates-sheet.messages";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { taskReportMessages } from "@/packages/reports/reporting-on-tasks/task-report.messages";
import type { ReportStep } from "@/packages/reports/measuring-work/report-units";

import {
  getE2ePage,
  loginAsIdentity,
  loginWithRole,
  openDialog,
  useE2eBrowser,
} from "../fixtures/browser";
import { seedSourceFile, type SeededFile } from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { attachMemory, seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import { requestAs, saveTranslationAs } from "../helpers/person-task-fixture";
import {
  addRateCards,
  changeRate,
  openTaskReport,
  readTaskPricing,
  setBudget,
  setTaskPricing,
} from "../helpers/rate-card-fixture";
import {
  captureWork,
  downloadPaid,
  downloadPeople,
  downloadPostEdit,
  expectEstimate,
  moveTodayTo,
  openReport,
  readBudget,
  readPaidTable,
  readPeopleTable,
  readPostEditTable,
  readSavesSince,
  seedReportTask,
  seedSaves,
  startReporting,
  utcDay,
  waitForTaskAnalysis,
  type PostEditLines,
} from "../helpers/reporting-fixture";
import { uiText } from "../helpers/ui-text";

/**
 * What linguists are paid: by how much they changed the text they were given, by the hour, by a
 * fixed fee, and what that leaves of a project's budget. Each amount is compared with one worked
 * out by hand from the seeded strings, whose words are written beside them. The scheduled job that
 * records the work covers every workspace, so this flow runs on its own (`SERIAL_FLOWS`).
 */

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const TIMEOUT = 300_000;
const SHOWN = { timeout: 30_000, interval: 250 };
const VISIBLE = { state: "visible", timeout: 30_000 } as const;
const ENGLISH = "en-US";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const ANA = { firstName: "Ana", lastName: "Silva" };
const BEN = { firstName: "Ben", lastName: "Okoro" };
const CLEO = { firstName: "Cleo", lastName: "Lang" };

async function openWorkspace(targetLocales = [FRENCH]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginWithRole(page, "admin");
  const project = await provisionNativeProjectFixture(admin, "Shop", {
    sourceLocale: ENGLISH,
    targetLocales,
  });
  await startReporting(project.organizationId);
  return { page, admin, project };
}

const dollars = (amount: number) => `$${amount.toFixed(2)}`;

/** Gives a person a file to translate into French, as the New job dialog asks for it. */
async function createTranslateTask(
  admin: Parameters<typeof requestAs>[0],
  project: NativeProjectFixture,
  { file, owner, title }: { file: SeededFile; owner: Teammate; title: string },
) {
  const { status, body } = await requestAs(admin, "POST", `/projects/${project.projectId}/jobs`, {
    kind: "translation",
    title,
    fileIds: [file.storedFileId],
    targetLocales: [FRENCH],
    assigneeUserIds: [owner.userId],
  });
  expect(status, JSON.stringify(body)).toBe(201);
  return (body as unknown as { jobs: { id: string }[] }).jobs[0]!.id;
}

/** Saves a French translation of each of these strings as this person. */
async function translate(
  person: Teammate,
  project: NativeProjectFixture,
  file: SeededFile,
  keys: readonly string[],
) {
  for (const key of keys) {
    await saveTranslationAs(person, project, file, {
      key,
      targetLocale: FRENCH,
      text: `${key} en français`,
    });
  }
}

/** Reads one line of the Budgets report until it says this. */
async function expectBudget(
  page: Page,
  project: NativeProjectFixture,
  expected: Partial<Awaited<ReturnType<typeof readBudget>>>,
) {
  await openReport(page, project.organizationSlug, "budgets");
  await expect.poll(() => readBudget(page, project.projectName), SHOWN).toMatchObject(expected);
}

/** The amounts on one line of the open Budgets report, and which of them it marks as estimates. */
async function readBudgetAmounts(page: Page, projectName: string) {
  const table = page.getByRole("table", {
    name: uiText(budgetsTabMessages.tableLabel),
    exact: true,
  });
  await table.waitFor(VISIBLE);
  const headings = await table.getByRole("columnheader").allInnerTexts();
  const cells = table.getByRole("row").filter({ hasText: projectName }).getByRole("cell");
  const read = async (heading: (typeof budgetsTabMessages)["spentColumn"]) => {
    const cell = cells.nth(headings.findIndex((text) => text.trim() === uiText(heading)));
    // What a screen reader says in place of the sign, or the plain amount.
    const estimate = cell.locator('[data-slot="estimate"]');
    return (await estimate.count()) > 0
      ? await estimate.getAttribute("aria-label")
      : (await cell.innerText()).trim();
  };
  return {
    budget: await read(budgetsTabMessages.budgetColumn),
    spent: await read(budgetsTabMessages.spentColumn),
    toCome: await read(budgetsTabMessages.toComeColumn),
    forecast: await read(budgetsTabMessages.forecastColumn),
    remaining: await read(budgetsTabMessages.remainingColumn),
  };
}

describe.skipIf(!REPORTS_ENABLED)("what linguists are paid", () => {
  useE2eBrowser();

  // @journey report.cost.postedit
  // @journey report.filter
  it(
    "pays a post-editor by how much they changed the given text, and a proofreader by how much they changed the post-editor's",
    async () => {
      const { page, admin, project: shop } = await openWorkspace();
      const manual = await provisionNativeProjectFixture(admin, "Manual", {
        sourceLocale: ENGLISH,
        targetLocales: [GERMAN],
      });
      const { organizationId, organizationSlug } = shop;
      const ana = await addTeammate(admin, organizationId, "translator", ANA);
      const ben = await addTeammate(admin, organizationId, "reviewer", BEN);
      const cleo = await addTeammate(admin, organizationId, "translator", CLEO);
      const memory = await seedMemory(organizationId);
      // Three of the 20 characters of "Ask our support team" differ: an 85% match.
      await seedMemoryEntries(memory.id, {
        "Ask the support team": "Contactez l’équipe d’assistance",
      });
      await attachMemory(shop, memory.id);

      /** What the AI wrote, what the post-editor made of it, and how close that is in percent. */
      const strings = {
        // 3 words, left alone.
        kept: {
          source: "Save your changes",
          given: "Enregistrez vos modifications",
          saved: "Enregistrez vos modifications",
        },
        // 5 words. One character of 30 is new: 96%.
        order: {
          source: "Your order arrives on Monday",
          given: "Votre commande arrivera lundi",
          saved: "Votre commande arrivera lundi.",
        },
        // 4 words. Four characters of 35 differ: 88%.
        address: {
          source: "Choose a delivery address",
          given: "Choisir une adresse de livraison",
          saved: "Choisissez une adresse de livraison",
        },
        // 4 words. Four characters of 26 differ: 84%.
        ticket: {
          source: "Print the blue ticket",
          given: "Imprimez le billet bleu",
          saved: "Imprimez votre billet bleu",
        },
        // 4 words. Ten characters of 28 differ: 64%.
        payment: {
          source: "Your payment was refused",
          given: "Votre paiement a échoué hier",
          saved: "Votre paiement a été refusé",
        },
        // 6 words. 24 characters of 38 differ: 36%.
        patience: {
          source: "Thank you for waiting so long",
          given: "Merci d’avoir attendu",
          saved: "Nous vous remercions de votre patience",
        },
        // 4 words, which the AI left out.
        support: {
          source: "Ask our support team",
          given: null,
          saved: "Contactez notre équipe d’assistance",
        },
      };
      type Key = keyof typeof strings;
      const keys = Object.keys(strings) as Key[];
      const shopFile = await seedSourceFile(
        shop,
        "locales/shop.json",
        keys.map((key) => ({ key, sourceText: strings[key].source })),
      );
      const manualFile = await seedSourceFile(manual, "locales/manual.json", [
        { key: "morning", sourceText: "Good morning" }, // 2 words, given and left alone
        { key: "guide", sourceText: "Please read the whole guide" }, // 5 words, no text given
      ]);
      const postEdit = await seedReportTask(shop, {
        ownerUserId: ana.userId,
        keyIds: Object.values(shopFile.keyIds),
        title: "Post-edit the shop",
        step: "post_edit",
      });
      await seedReportTask(shop, {
        ownerUserId: ben.userId,
        keyIds: [shopFile.keyIds.patience!],
        title: "Proofread the shop",
        step: "proofread",
      });
      await seedReportTask(manual, {
        ownerUserId: ana.userId,
        keyIds: [manualFile.keyIds.morning!],
        title: "Post-edit the manual",
        step: "post_edit",
        targetLocales: [GERMAN],
      });
      await seedReportTask(manual, {
        ownerUserId: cleo.userId,
        keyIds: [manualFile.keyIds.guide!],
        title: "Translate the manual",
        step: "translate",
        targetLocales: [GERMAN],
      });

      // The admin pays a dollar a word, and less the less of the given text was changed.
      const card = { name: "By edit", ratePerWord: "1", sharesBy: "post_edit" } as const;
      await addRateCards(page, organizationSlug, {
        cards: [card],
        languages: { source: ENGLISH, target: FRENCH },
        paidPercent: { "100": 10, "95-99": 30, "85-94": 50, "75-84": 70, "50-74": 90 },
      });
      await setBudget(page, shop, { amount: 100, cardName: card.name });

      const given = new Date(Date.now() - 120_000);
      const kept = new Date(Date.now() - 60_000);
      await seedSaves(shop, [
        ...keys.flatMap((key) => {
          const text = strings[key].given;
          const keyId = shopFile.keyIds[key]!;
          return text === null
            ? []
            : [{ userId: shop.userId, keyId, text, at: given, work: "agent" as const }];
        }),
        {
          userId: ana.userId,
          keyId: shopFile.keyIds.kept!,
          text: strings.kept.saved,
          at: kept,
          work: "kept_machine_text",
        },
      ]);
      const morning = { keyId: manualFile.keyIds.morning!, locale: GERMAN, text: "Guten Morgen" };
      await seedSaves(manual, [
        { ...morning, userId: shop.userId, at: given, work: "agent" },
        { ...morning, userId: ana.userId, at: kept, work: "kept_machine_text" },
      ]);
      for (const key of keys.filter((name) => name !== "kept")) {
        await saveTranslationAs(ana, shop, shopFile, {
          key,
          targetLocale: FRENCH,
          text: strings[key].saved,
        });
      }
      // Four characters of 40 differ from the post-editor's text (90%), but most of the AI's.
      await saveTranslationAs(ben, shop, shopFile, {
        key: "patience",
        targetLocale: FRENCH,
        text: "Nous vous remercions pour votre patience",
      });
      await saveTranslationAs(cleo, manual, manualFile, {
        key: "guide",
        targetLocale: GERMAN,
        text: "Bitte lesen Sie die ganze Anleitung",
      });
      await moveTodayTo(organizationId, { daysAgo: 1, approvals: 0 });
      await captureWork();

      const anaShop: PostEditLines = {
        "100": 3,
        "95-99": 5,
        "85-94": 4,
        "75-84": 4,
        "50-74": 4,
        new: 6,
        "": 4,
      };
      // 3 x 10%, 5 x 30%, 4 x 50%, 4 x 70%, 4 x 90%, 6 in full, and the string without a given
      // text by its memory match, 4 x 50%.
      const ANA_PAY = 18.2;
      // 6 words at the 50% of a 90% match.
      const BEN_PAY = 3;
      type Line = {
        who: Teammate;
        languages: string[];
        bands: PostEditLines;
        spentUsd: number;
      };
      const bens: Line = {
        who: ben,
        languages: [FRENCH],
        bands: { "85-94": 6 },
        spentUsd: BEN_PAY,
      };
      const anasShop: Line = {
        who: ana,
        languages: [FRENCH],
        bands: anaShop,
        spentUsd: ANA_PAY,
      };
      // The manual has no rate card, so its work is listed and not paid.
      const anasManual: Line = { who: ana, languages: [GERMAN], bands: { "100": 2 }, spentUsd: 0 };
      const cleos: Line = { who: cleo, languages: [GERMAN], bands: { "": 5 }, spentUsd: 0 };
      const views: { step: ReportStep; query: Record<string, string>; lines: Line[] }[] = [
        {
          step: "review",
          query: {},
          lines: [
            { ...anasShop, languages: [GERMAN, FRENCH], bands: { ...anaShop, "100": 5 } },
            bens,
          ],
        },
        { step: "review", query: { project: shop.projectId }, lines: [anasShop, bens] },
        { step: "review", query: { language: GERMAN }, lines: [anasManual] },
        { step: "translation", query: {}, lines: [cleos] },
      ];
      const sum = (bands: PostEditLines) =>
        Object.values(bands).reduce((total, words) => total + words, 0);
      for (const { step, query, lines } of views) {
        const label = JSON.stringify({ step, ...query });
        await openReport(page, organizationSlug, "contributors", { step, ...query });
        const people = lines.map(({ who, languages, bands }) => ({
          person: who.displayName,
          languages,
          finished: sum(bands),
          unchanged: bands["100"] ?? 0,
          minutes: 0,
        }));
        const paid = lines.map(({ who, bands, spentUsd }) => ({
          person: who.displayName,
          finished: sum(bands),
          spentUsd,
        }));
        await expect
          .poll(() => readPeopleTable(page), { ...SHOWN, message: label })
          .toEqual(people);
        expect(await readPaidTable(page), label).toEqual(paid);
        const totals: PostEditLines = {};
        for (const { bands } of lines) {
          for (const [band, words] of Object.entries(bands)) {
            const bucket = band as keyof PostEditLines;
            totals[bucket] = (totals[bucket] ?? 0) + words;
          }
        }
        expect(await readPostEditTable(page), label).toEqual(totals);
        expect(await downloadPeople(page), label).toEqual(people);
        expect(await downloadPaid(page), label).toEqual(paid);
        expect(await downloadPostEdit(page), label).toEqual(
          Object.fromEntries(lines.map(({ who, bands }) => [who.displayName, bands])),
        );
      }
      await openReport(page, organizationSlug, "contributors", {
        step: "translation",
        project: shop.projectId,
      });
      await page.getByText(uiText(contributorsTabMessages.noContributors)).waitFor(VISIBLE);

      // Before the work is done nobody knows the edit, so the estimate goes by the memory: 26 new
      // words, and four at the 50% of an 85% match.
      await openTaskReport(page, shop, postEdit);
      await expectEstimate(page, uiText(taskReportMessages.estimatedCost), dollars(28));
    },
    TIMEOUT,
  );

  // @journey report.rates.task
  // @journey report.budget
  it(
    "prices tasks by the word, by the hour and by a fixed fee, and shows the budget run out",
    async () => {
      const { page, admin, project } = await openWorkspace();
      const ana = await addTeammate(admin, project.organizationId, "translator", ANA);
      const owner = { identity: admin };
      const files = {
        rush: await seedSourceFile(project, "locales/rush.json", [
          { key: "ticket", sourceText: "Print the blue ticket" }, // 4 words
          { key: "patience", sourceText: "Thank you for waiting so long" }, // 6 words
        ]),
        fee: await seedSourceFile(project, "locales/fee.json", [
          { key: "address", sourceText: "Choose a delivery address" }, // 4 words
          { key: "changes", sourceText: "Save your changes" }, // 3 words
        ]),
        hours: await seedSourceFile(project, "locales/hours.json", [
          { key: "door", sourceText: "Open the front door" }, // 4 words
          { key: "window", sourceText: "Close the window" }, // 3 words
        ]),
      };
      const createTask = (name: keyof typeof files) =>
        createTranslateTask(owner, project, {
          file: files[name],
          owner: ana,
          title: `Translate ${name}`,
        });
      const rush = await createTask("rush");
      const fee = await createTask("fee");
      const hours = await createTask("hours");
      await waitForTaskAnalysis([rush, fee, hours], 2);
      // Reports shows the strings of new tasks after its next scheduled run.
      await captureWork();

      const step = "translation";
      const RUSH_CARD = { name: "Rush", ratePerWord: "0.50", step } as const;
      const HOURLY_CARD = { name: "Hourly", ratePerWord: "30", step, hourly: true } as const;
      await addRateCards(page, project.organizationSlug, {
        cards: [RUSH_CARD, HOURLY_CARD],
        languages: { source: ENGLISH, target: FRENCH },
        paidPercent: {},
      });
      await setBudget(page, project, { amount: 200 });
      const onTrack = uiText(budgetsTabMessages.status_on_track);
      await expectBudget(page, project, {
        budget: 200,
        spent: 0,
        toCome: null,
        incomplete: true,
        forecast: 0,
        status: onTrack,
      });

      const expectCost = (cost: string) =>
        expectEstimate(page, uiText(taskReportMessages.estimatedCost), cost);
      await setTaskPricing(page, project, rush, { cardName: RUSH_CARD.name }, step);
      await expectCost(dollars(5));
      await setTaskPricing(page, project, fee, { fee: 40 }, step);
      await expectCost(dollars(40));
      // Without an estimate of the time, nobody can say what hours will cost.
      await setTaskPricing(page, project, hours, { cardName: HOURLY_CARD.name }, step);
      await expectCost(uiText(taskReportMessages.notPriced));
      await expectBudget(page, project, { spent: 0, toCome: 45, incomplete: true, forecast: 45 });
      await setTaskPricing(page, project, hours, { minutes: 90 }, step);
      await expectCost(dollars(45));
      await expectBudget(page, project, {
        spent: 0,
        toCome: 90,
        incomplete: false,
        forecast: 90,
        remaining: 200,
        status: onTrack,
      });

      await translate(ana, project, files.rush, ["ticket", "patience"]);
      await translate(ana, project, files.fee, ["address", "changes"]);
      const done = await requestAs(ana, "POST", `/jobs/${fee}/mark-done`);
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      const logged = await requestAs(ana, "POST", "/reports/time-entries", {
        jobId: hours,
        step,
        targetLocale: FRENCH,
        workDate: utcDay(1),
        minutes: 60,
      });
      expect(logged.status, JSON.stringify(logged.body)).toBe(201);
      await moveTodayTo(project.organizationId, { daysAgo: 1, approvals: 0 });
      // The run that counted the new tasks read the saves up to today.
      await readSavesSince(project.organizationId, 2);
      await captureWork();

      // $5 for ten words, $40 for the finished task and $30 for an hour. Half an hour is to come.
      const worked = { spent: 75, toCome: 15, incomplete: false, forecast: 90 };
      await expectBudget(page, project, {
        budget: 200,
        ...worked,
        remaining: 125,
        status: onTrack,
      });
      // The fixed fee belongs to the task, and not to the person.
      await openReport(page, project.organizationSlug, "contributors");
      await expect
        .poll(() => readPaidTable(page), SHOWN)
        .toEqual([{ person: ana.displayName, finished: 17, spentUsd: 35 }]);

      for (const [amount, remaining, status] of [
        [90, 15, budgetsTabMessages.status_over_80],
        [80, 5, budgetsTabMessages.status_forecast_over],
        [70, -5, budgetsTabMessages.status_over_budget],
      ] as const) {
        await setBudget(page, project, { amount });
        await expectBudget(page, project, {
          budget: amount,
          ...worked,
          remaining,
          status: uiText(status),
        });
      }

      // A price can change until work on it starts.
      for (const [taskId, action] of [
        [rush, taskReportMessages.locked],
        [hours, taskReportMessages.locked],
        [fee, taskReportMessages.ended],
      ] as const) {
        await openTaskReport(page, project, taskId);
        await expect
          .poll(async () => (await readTaskPricing(page, step)).action, SHOWN)
          .toBe(uiText(action));
        const refused = await requestAs(owner, "PUT", "/reports/task-rates", {
          jobId: taskId,
          step,
          rateCardName: null,
          estimatedMinutes: null,
          overrideUsd: "1",
        });
        expect(refused).toMatchObject({ status: 400, body: { error: "task_rate_locked" } });
      }
    },
    TIMEOUT,
  );

  // @journey report.words > report.words.estimated
  it(
    "marks the amounts that are estimates and says where they come from, until the work is done",
    async () => {
      const { page, admin, project } = await openWorkspace();
      const ana = await addTeammate(admin, project.organizationId, "translator", ANA);
      const file = await seedSourceFile(project, "locales/home.json", [
        { key: "door", sourceText: "Open the front door" }, // 4 words
        { key: "window", sourceText: "Close the window" }, // 3 words
      ]);
      const task = await createTranslateTask({ identity: admin }, project, {
        file,
        owner: ana,
        title: "Translate the home page",
      });
      await waitForTaskAnalysis([task], 2);
      await captureWork();
      const card = { name: "Rush", ratePerWord: "0.50", step: "translation" } as const;
      await addRateCards(page, project.organizationSlug, {
        cards: [card],
        languages: { source: ENGLISH, target: FRENCH },
        paidPercent: {},
      });
      await setBudget(page, project, { amount: 100, cardName: card.name });

      const about = (amount: number) => uiText(estimateMessages.about, { number: dollars(amount) });
      const expectAmounts = async (expected: Awaited<ReturnType<typeof readBudgetAmounts>>) => {
        await openReport(page, project.organizationSlug, "budgets");
        await expect
          .poll(() => readBudgetAmounts(page, project.projectName), SHOWN)
          .toEqual(expected);
      };
      // Seven words at 50 cents are to come. What was set and what was spent are known.
      await expectAmounts({
        budget: dollars(100),
        spent: dollars(0),
        toCome: about(3.5),
        forecast: about(3.5),
        remaining: dollars(100),
      });
      // People who see the page get the sign that the screen reader's word stands for.
      const signs = page.getByRole("table").locator('[data-slot="estimate"]');
      expect(await signs.allInnerTexts()).toEqual(["~$3.50", "~$3.50"]);
      await page
        .locator('[data-slot="number-source"]')
        .getByText(uiText(budgetsTabMessages.estimateSource), { exact: true })
        .waitFor(VISIBLE);
      await page.getByText(uiText(budgetsTabMessages.note), { exact: true }).waitFor(VISIBLE);

      await translate(ana, project, file, ["door", "window"]);
      const done = await requestAs(ana, "POST", `/jobs/${task}/mark-done`);
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      await moveTodayTo(project.organizationId, { daysAgo: 1, approvals: 0 });
      await readSavesSince(project.organizationId, 2);
      await captureWork();
      // Nothing is left to do, so the forecast is what was spent.
      await expectAmounts({
        budget: dollars(100),
        spent: dollars(3.5),
        toCome: dollars(0),
        forecast: dollars(3.5),
        remaining: dollars(96.5),
      });
    },
    TIMEOUT,
  );

  // @journey report.rates.change
  it(
    "keeps what finished work and a priced task cost when a rate goes up, which only an admin can do",
    async () => {
      const { page, admin, project } = await openWorkspace();
      const { organizationId, organizationSlug } = project;
      const ana = await addTeammate(admin, organizationId, "translator", ANA);
      const ben = await addTeammate(admin, organizationId, "translator", BEN);
      const cleo = await addTeammate(admin, organizationId, "localization_manager", CLEO);
      const owner = { identity: admin };
      const anas = await seedSourceFile(project, "locales/ana.json", [
        { key: "ticket", sourceText: "Print the blue ticket" }, // 4 words
        { key: "order", sourceText: "Your order arrives on Monday" }, // 5 words
      ]);
      const bens = await seedSourceFile(project, "locales/ben.json", [
        { key: "changes", sourceText: "Save your changes" }, // 3 words
        { key: "patience", sourceText: "Thank you for waiting so long" }, // 6 words
      ]);
      const pricedTask = await createTranslateTask(owner, project, {
        file: anas,
        owner: ana,
        title: "Translate with its own card",
      });
      const budgetTask = await createTranslateTask(owner, project, {
        file: bens,
        owner: ben,
        title: "Translate with the budget's card",
      });
      await waitForTaskAnalysis([pricedTask, budgetTask], 2);
      const step = "translation";
      const card = { name: "Standard", ratePerWord: "0.10", step } as const;
      await addRateCards(page, organizationSlug, {
        cards: [card],
        languages: { source: ENGLISH, target: FRENCH },
        paidPercent: {},
      });
      await setBudget(page, project, { amount: 50, cardName: card.name });
      await setTaskPricing(page, project, pricedTask, { cardName: card.name }, step);

      await translate(ana, project, anas, ["ticket"]);
      await translate(ben, project, bens, ["changes"]);
      await moveTodayTo(organizationId, { daysAgo: 2, approvals: 0 });
      await captureWork();
      const expectPaid = async (anaUsd: number, benUsd: number) => {
        await openReport(page, organizationSlug, "contributors");
        await expect
          .poll(
            async () =>
              (await readPaidTable(page)).map(({ person, spentUsd }) => [person, spentUsd]),
            SHOWN,
          )
          .toEqual([
            [ana.displayName, anaUsd],
            [ben.displayName, benUsd],
          ]);
      };
      await expectPaid(0.4, 0.3);

      await changeRate(page, organizationSlug, "0.25");
      await captureWork();
      await expectPaid(0.4, 0.3);

      await translate(ana, project, anas, ["order"]);
      await translate(ben, project, bens, ["patience"]);
      await moveTodayTo(organizationId, { daysAgo: 1, approvals: 0 });
      await readSavesSince(organizationId, 2);
      await captureWork();
      // Ana's task keeps the prices of the day it was priced; Ben's next six words cost $1.50.
      await expectPaid(0.9, 1.8);
      for (const [taskId, cost] of [
        [pricedTask, 0.9],
        [budgetTask, 2.25],
      ] as const) {
        await openTaskReport(page, project, taskId);
        await expectEstimate(page, uiText(taskReportMessages.estimatedCost), dollars(cost));
      }
      const spent = 2.7;
      await expectBudget(page, project, { budget: 50, spent, toCome: 0, forecast: spent });

      // A localization manager sees the money and cannot change what is paid.
      await switchTo(page, cleo);
      await expectPaid(0.9, 1.8);
      await expectBudget(page, project, { budget: 50, spent });
      expect(
        await page
          .getByRole("button", { name: uiText(budgetsTabMessages.setBudget), exact: true })
          .count(),
      ).toBe(0);
      await openReport(page, organizationSlug, "estimate");
      const rates = await openDialog(
        page,
        page.getByRole("button", { name: uiText(reportsFiltersMessages.viewRates), exact: true }),
        uiText(manageRatesSheetMessages.viewTitle),
      );
      await rates.getByText("$0.25").waitFor(VISIBLE);
      expect(await rates.getByRole("textbox").count()).toBe(0);
      const refused = await requestAs(cleo, "PUT", "/reports/budgets", {
        projectId: project.projectId,
        budget: "1",
        rateCardName: null,
      });
      expect(refused).toMatchObject({ status: 403, body: { error: "report_costs_forbidden" } });
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await expectBudget(page, project, { budget: 50, spent });
    },
    TIMEOUT,
  );
});
