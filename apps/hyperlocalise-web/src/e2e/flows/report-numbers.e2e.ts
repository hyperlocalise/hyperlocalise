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
import { describe, expect, it, vi } from "vite-plus/test";

import { jobDetailTaskViewMessages } from "@/packages/jobs/viewing-jobs/job-detail-task-view.messages";
import { activityTabMessages } from "@/packages/reports/reading-reports/activity-tab.messages";
import { contributorsTabMessages } from "@/packages/reports/reading-reports/contributors-tab.messages";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { reportFormatMessages } from "@/packages/reports/showing-figures/report-format.messages";
import { taskReportMessages } from "@/packages/reports/reporting-on-tasks/task-report.messages";
import { wordCountsTabMessages } from "@/packages/reports/reading-reports/word-counts-tab.messages";
import { timeTabMessages } from "@/packages/reports/reading-reports/time-tab.messages";
import { logTimeDialogMessages } from "@/packages/reports/logging-time/log-time-dialog.messages";

import {
  getE2ePage,
  loginAsIdentity,
  loginWithRole,
  openDialog,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  saveDraft,
  SAVED,
  seedSourceFile,
} from "../helpers/content-editor-fixture";
import { toggleFilter } from "../helpers/filter-menu";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { openJobPage } from "../helpers/job-page-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { attachMemory, localIds, seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import {
  choosePreference,
  openPreferences,
  waitForPreferences,
} from "../helpers/preferences-fixture";
import { openMembersPage, removeMember } from "../helpers/members";
import { requestAs } from "../helpers/person-task-fixture";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import {
  captureWork,
  downloadPeople,
  downloadRows,
  downloadTime,
  downloadWords,
  expectFigure,
  moveWorkBack,
  openReport,
  peopleOf,
  readPeopleTable,
  readSavesAgain,
  readTimeTable,
  readWordsTable,
  seedSaves,
  seedTranslateTask,
  startReporting,
  timeOf,
  utcDay,
  utcTime,
  wordsOf,
  type PersonLine,
  type ReportAnswer,
  type WordLine,
} from "../helpers/reporting-fixture";
import { chooseProperty } from "../helpers/property-menu";
import { uiText } from "../helpers/ui-text";

/**
 * People are paid from the numbers in Reports, so each number here is compared with one counted by
 * hand from the seeded strings, whose words are written beside them. The scheduled job that records
 * the work covers every workspace, so this flow runs on its own (`SERIAL_FLOWS`).
 */

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const TIMEOUT = 300_000;
const SHOWN = { timeout: 30_000, interval: 250 };
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const ANA = { firstName: "Ana", lastName: "Silva" };
const BEN = { firstName: "Ben", lastName: "Okoro" };

async function openWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginWithRole(page, "admin");
  const project = await provisionNativeProjectFixture(admin, "Reports", {
    targetLocales: [FRENCH, GERMAN],
  });
  await startReporting(project.organizationId);
  return { page, admin, project };
}

async function signInAgain(page: Page, identity: EmulatorIdentity) {
  await page.context().clearCookies();
  await loginAsIdentity(page, identity);
}

/** The dates button. Its name goes on with the dates chosen. */
function datesButton(page: Page) {
  return page.getByRole("button", { name: new RegExp(`^${uiText(reportsFiltersMessages.dates)}`) });
}

/** One of go-svc's reports, read as this person. */
async function reportAs<Report extends "activity" | "contributors" | "time">(
  person: { identity: EmulatorIdentity },
  path: string,
) {
  const { status, body } = await requestAs(person, "GET", `/reports/${path}`);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as unknown as ReportAnswer<Report>;
}

describe.skipIf(!REPORTS_ENABLED)("report numbers", () => {
  useE2eBrowser();

  // @journey report.words
  it(
    "counts the words a translator finished and a reviewer approved in the editor",
    async () => {
      const { page, admin, project } = await openWorkspace();
      const translator = await addTeammate(admin, project.organizationId, "translator", ANA);
      const reviewer = await addTeammate(admin, project.organizationId, "reviewer", BEN);
      const file = await seedSourceFile(project, "locales/shop.json", [
        { key: "save", sourceText: "Save your changes" }, // 3 words
        { key: "address", sourceText: "Choose a delivery address" }, // 4 words
        { key: "thanks", sourceText: "Thank you" }, // 2 words, never translated
      ]);
      await seedTranslateTask(project, {
        ownerUserId: translator.userId,
        keyIds: Object.values(file.keyIds),
        title: "Translate the shop",
      });

      await switchTo(page, translator);
      await openContentEditor(page, project, file.sourcePath);
      const drafts = {
        save: ["Save your changes", "Enregistrez vos modifications"],
        address: ["Choose a delivery address", "Choisissez une adresse de livraison"],
      } as const;
      for (const [key, [source, text]] of Object.entries(drafts)) {
        await saveDraft(page, editorRow(page, source), text);
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId))[key]).toEqual({
            text,
            status: "draft",
          });
        }, SAVED);
      }

      await switchTo(page, reviewer);
      await openContentEditor(page, project, file.sourcePath);
      await approveTranslation(editorRow(page, "Save your changes"));
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).save?.status).toBe("approved");
      }, SAVED);

      await moveWorkBack(project, { at: utcTime(utcDay(1)), approvals: 1 });
      await captureWork();

      await signInAgain(page, admin);
      await openReport(page, project.organizationSlug, "activity");
      await expectFigure(page, uiText(activityTabMessages.wordsFinished), "7");
      await expectFigure(page, uiText(activityTabMessages.wordsToTranslate), "7");
      await expectFigure(page, uiText(activityTabMessages.wordsReviewed), "3");
      await expectFigure(page, uiText(activityTabMessages.sourceWords), "7");

      for (const [step, total] of [
        ["translation", 7],
        ["review", 3],
      ] as const) {
        await openReport(page, project.organizationSlug, "words", { step, mode: "finished" });
        await expect
          .poll(async () => (await readWordsTable(page)).map((line) => line.total), SHOWN)
          .toEqual([total]);
      }

      const translated: PersonLine = {
        person: translator.displayName,
        languages: [FRENCH],
        finished: 7,
        unchanged: 0,
        minutes: 0,
      };
      // The reviewer kept the translator's text.
      const reviewed: PersonLine = {
        ...translated,
        person: reviewer.displayName,
        finished: 3,
        unchanged: 3,
      };
      // The report opens on everybody's work, and narrows to a step.
      for (const [query, people] of [
        [{}, [translated, reviewed]],
        [{ step: "translation" }, [translated]],
        [{ step: "review" }, [reviewed]],
      ] as const) {
        await openReport(page, project.organizationSlug, "contributors", query);
        await expect.poll(() => readPeopleTable(page), SHOWN).toEqual(people);
      }
    },
    TIMEOUT,
  );

  // @journey report.words.match > dev.report
  it(
    "puts strings in their match bands, and shows the same numbers on the page, in the CSV and in the API",
    async () => {
      const { page, admin, project: shop } = await openWorkspace();
      const manual = await provisionNativeProjectFixture(admin, "Manual");
      const ana = await addTeammate(admin, shop.organizationId, "translator", ANA);
      const ben = await addTeammate(admin, shop.organizationId, "translator", BEN);
      const memory = await seedMemory(shop.organizationId);
      await seedMemoryEntries(memory.id, {
        "Save your changes": "Enregistrez vos modifications",
        // Four of the 21 characters of "Print the blue ticket" differ: an 81% match.
        "Print the grey ticket": "Imprimez le billet gris",
      });
      await attachMemory(shop, memory.id);
      const shopFile = await seedSourceFile(shop, "locales/shop.json", [
        { key: "exact", sourceText: "Save your changes" }, // 3 words
        { key: "fuzzy", sourceText: "Print the blue ticket" }, // 4 words
        { key: "new", sourceText: "Weather looks wonderful in the mountains" }, // 6 words
        { key: "repeated", sourceText: "Weather looks wonderful in the mountains" }, // 6 words
        { key: "german", sourceText: "Bring a warm coat for the evening" }, // 7 words
      ]);
      const manualFile = await seedSourceFile(manual, "locales/manual.json", [
        // 11 words
        {
          key: "guide",
          sourceText: "Please read the whole guide before you start the new machine",
        },
      ]);
      const old = utcTime(utcDay(10));
      const recent = utcTime(utcDay(1));
      await seedSaves(shop, [
        { userId: ana.userId, keyId: shopFile.keyIds.exact!, at: old },
        { userId: ana.userId, keyId: shopFile.keyIds.fuzzy!, at: old },
        { userId: ana.userId, keyId: shopFile.keyIds.new!, at: old },
        { userId: ana.userId, keyId: shopFile.keyIds.repeated!, at: recent },
        { userId: ben.userId, keyId: shopFile.keyIds.german!, at: recent, locale: GERMAN },
      ]);
      await seedSaves(manual, [
        { userId: ana.userId, keyId: manualFile.keyIds.guide!, at: recent },
      ]);
      await captureWork();
      const { secret } = await createApiKey(page, admin, ["reports:read"]);

      const shopFrench: WordLine = {
        project: shop.projectName,
        locale: FRENCH,
        bands: { "100": 3, "75-84": 4, new: 6, repetition: 6 },
        total: 19,
      };
      const shopGerman: WordLine = {
        project: shop.projectName,
        locale: GERMAN,
        bands: { new: 7 },
        total: 7,
      };
      const manualFrench: WordLine = {
        project: manual.projectName,
        locale: FRENCH,
        bands: { new: 11 },
        total: 11,
      };
      const expectWords = async (lines: WordLine[], query: Record<string, string>) => {
        await expect.poll(() => readWordsTable(page), SHOWN).toEqual(lines);
        expect(await downloadWords(page)).toEqual(lines);
        const answer = await publicApiJson<ReportAnswer<"wordCounts">>(
          secret,
          `/v1/reports/words?${new URLSearchParams(query)}`,
        );
        expect(wordsOf(answer)).toEqual(lines);
      };

      await openReport(page, shop.organizationSlug, "words");
      await expectWords([manualFrench, shopGerman, shopFrench], {});

      await toggleFilter(page, uiText(reportsFiltersMessages.project), shop.projectName);
      await expectWords([shopGerman, shopFrench], { projectId: shop.projectId });

      await toggleFilter(page, uiText(reportsFiltersMessages.language), new RegExp(FRENCH));
      await expectWords([shopFrench], { projectId: shop.projectId, targetLocale: FRENCH });

      await datesButton(page).click();
      await page
        .getByRole("button", {
          name: uiText(reportsFiltersMessages.presetLastDays, { days: 7 }),
          exact: true,
        })
        .click();
      // Of the French work in the shop, only the repeated string is from the last seven days.
      await expectWords([{ ...shopFrench, bands: { repetition: 6 }, total: 6 }], {
        projectId: shop.projectId,
        targetLocale: FRENCH,
        from: utcDay(6),
        to: utcDay(0),
      });

      const people: PersonLine[] = [
        { person: ana.displayName, languages: [FRENCH], finished: 30, unchanged: 0, minutes: 0 },
        { person: ben.displayName, languages: [GERMAN], finished: 7, unchanged: 0, minutes: 0 },
      ];
      await openReport(page, shop.organizationSlug, "contributors");
      await expect.poll(() => readPeopleTable(page), SHOWN).toEqual(people);
      expect(await downloadPeople(page)).toEqual(people);
      expect(
        peopleOf(
          await publicApiJson<ReportAnswer<"contributors">>(secret, "/v1/reports/contributors"),
        ),
      ).toEqual(people);

      // Strings count, not different texts: the repeated string's words are in every figure.
      const { activity } = await publicApiJson<ReportAnswer<"activity">>(
        secret,
        "/v1/reports/activity",
      );
      expect(activity.current).toMatchObject({
        finished: 37,
        arrived: 37,
        reviewed: 0,
        source: 37,
      });
      await openReport(page, shop.organizationSlug, "activity");
      await expectFigure(page, uiText(activityTabMessages.wordsFinished), "37");
      await expectFigure(page, uiText(activityTabMessages.wordsToTranslate), "37");
      await expectFigure(page, uiText(activityTabMessages.sourceWords), "37");
    },
    TIMEOUT,
  );

  // @journey report.time > dev.report
  it(
    "shows logged time on the Time report and the task, and a translator only their own numbers",
    async () => {
      const { page, admin, project } = await openWorkspace();
      const ana = await addTeammate(admin, project.organizationId, "translator", ANA);
      const ben = await addTeammate(admin, project.organizationId, "translator", BEN);
      const file = await seedSourceFile(project, "locales/shop.json", [
        { key: "ana", sourceText: "Save your changes" }, // 3 words
        { key: "ben", sourceText: "Print the blue ticket" }, // 4 words
      ]);
      const title = "Translate the shop";
      const taskId = await seedTranslateTask(project, {
        ownerUserId: ana.userId,
        keyIds: [file.keyIds.ana!],
        title,
      });
      const at = utcTime(utcDay(1));
      await seedSaves(project, [
        { userId: ana.userId, keyId: file.keyIds.ana!, at },
        { userId: ben.userId, keyId: file.keyIds.ben!, at },
      ]);
      await captureWork();
      const { secret } = await createApiKey(page, admin, ["reports:read"]);

      await switchTo(page, ana);
      await openReport(page, project.organizationSlug, "time");
      const dialog = await openDialog(
        page,
        page.getByRole("button", { name: uiText(timeTabMessages.logTime), exact: true }),
        uiText(logTimeDialogMessages.dialogTitle),
      );
      await dialog
        .getByRole("combobox", { name: uiText(reportsFiltersMessages.task), exact: true })
        .click();
      await page.getByRole("option").filter({ hasText: title }).click();
      await chooseProperty(dialog, uiText(logTimeDialogMessages.languageColumn), FRENCH);
      await dialog
        .getByRole("textbox", { name: uiText(logTimeDialogMessages.time), exact: true })
        .fill("1h 30m");
      await dialog
        .getByRole("button", { name: uiText(logTimeDialogMessages.save), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: 30_000 });
      const logged = [{ task: title, locale: FRENCH, minutes: 90, people: 1 }];
      await expect.poll(() => readTimeTable(page), SHOWN).toEqual(logged);

      const anaLine: PersonLine = {
        person: ana.displayName,
        languages: [FRENCH],
        finished: 3,
        unchanged: 0,
        minutes: 90,
      };
      const benLine: PersonLine = {
        ...anaLine,
        person: ben.displayName,
        finished: 4,
        minutes: 0,
      };
      await openReport(page, project.organizationSlug, "contributors");
      await page
        .getByText(uiText(contributorsTabMessages.ownWorkOnly))
        .waitFor({ state: "visible", timeout: 30_000 });
      await expect.poll(() => readPeopleTable(page), SHOWN).toEqual([anaLine]);

      // The API the page reads gives them no more, whoever they ask about.
      for (const query of ["", `?person=${ben.userId}`]) {
        const own = await reportAs<"contributors">(ana, `contributors${query}`);
        expect(peopleOf(own), query).toEqual([anaLine]);
      }
      const bens = await reportAs<"time">(ben, "time");
      expect(timeOf(bens)).toEqual([]);
      for (const report of ["activity", "words"]) {
        expect(await requestAs(ana, "GET", `/reports/${report}`), report).toMatchObject({
          status: 403,
          body: { error: "report_costs_forbidden" },
        });
      }

      await signInAgain(page, admin);
      await openReport(page, project.organizationSlug, "time");
      await expect.poll(() => readTimeTable(page), SHOWN).toEqual(logged);
      expect(await downloadTime(page)).toEqual(logged);
      expect(timeOf(await publicApiJson<ReportAnswer<"time">>(secret, "/v1/reports/time"))).toEqual(
        logged,
      );
      expect(peopleOf(await reportAs<"contributors">({ identity: admin }, "contributors"))).toEqual(
        [anaLine, benLine],
      );

      await openJobPage(page, project, taskId);
      await page
        .getByRole("tab", { name: uiText(jobDetailTaskViewMessages.reportTab), exact: true })
        .click();
      const duration = uiText(reportFormatMessages.duration, { hours: 1, minutes: 30 });
      const entry = page
        .getByRole("table", { name: uiText(taskReportMessages.timeLabel), exact: true })
        .getByRole("row")
        .filter({ hasText: ana.displayName });
      await entry
        .getByRole("cell", { name: duration, exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      await page
        .getByText(
          uiText(taskReportMessages.timeSummary, {
            duration,
            people: uiText(taskReportMessages.peopleCount, { count: 1 }),
          }),
          { exact: true },
        )
        .waitFor({ state: "visible" });
    },
    TIMEOUT,
  );

  // @journey home.week > report.words.volume
  it(
    "counts a Sunday's and a Monday's work in weeks that start on the day the person chose",
    async () => {
      const { page, admin, project } = await openWorkspace();
      const { userId } = await localIds(admin);
      const ana = await addTeammate(admin, project.organizationId, "translator", ANA);
      const file = await seedSourceFile(project, "locales/shop.json", [
        { key: "sunday", sourceText: "Close the window" }, // 3 words
        { key: "monday", sourceText: "Open the front door" }, // 4 words
      ]);
      // The last Sunday whose Monday is over too: 2 to 8 days ago.
      const sundayAgo = utcTime(utcDay(2)).getUTCDay() + 2;
      const [sunday, monday] = [utcDay(sundayAgo), utcDay(sundayAgo - 1)];
      await seedSaves(project, [
        { userId: ana.userId, keyId: file.keyIds.sunday!, at: utcTime(sunday) },
        { userId: ana.userId, keyId: file.keyIds.monday!, at: utcTime(monday) },
      ]);
      await captureWork();

      const weekOf = (day: string) =>
        uiText(wordCountsTabMessages.weekOf, {
          date: new Intl.DateTimeFormat("en", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }).format(utcTime(day)),
        });
      const expectWeeks = async (
        weekday: string,
        weeks: readonly [day: string, words: number][],
      ) => {
        await openReport(page, project.organizationSlug, "words", {
          mode: "finished",
          group: "week",
          per: "week",
        });
        await page
          .getByText(uiText(wordCountsTabMessages.chartWeeks, { weekday }))
          .waitFor({ state: "visible", timeout: SHOWN.timeout });
        const table = page.getByRole("table", {
          name: uiText(wordCountsTabMessages.tableLabel),
          exact: true,
        });
        for (const [day, words] of weeks) {
          await table
            .getByRole("row")
            .filter({ hasText: weekOf(day) })
            .getByRole("cell", { name: String(words), exact: true })
            .first()
            .waitFor({ state: "visible", timeout: SHOWN.timeout });
        }
        expect(await table.getByText(/^Week of /).count()).toBe(weeks.length);
      };

      // Without a choice the weeks of Reports start on Monday, though English calendars do not.
      await expectWeeks("Monday", [
        [monday, 4],
        [utcDay(sundayAgo + 6), 3],
      ]);

      await openPreferences(page, project.organizationSlug);
      await choosePreference(page, "weekStartLabel", "Sunday");
      await waitForPreferences(userId, { weekStart: "sunday" });
      await expectWeeks("Sunday", [[sunday, 7]]);
      const rows = await downloadRows(page);
      expect(rows.map((row) => row.week)).toEqual([sunday]);
    },
    TIMEOUT,
  );

  // @journey report.words
  it(
    "counts work once, on its UTC day, and keeps the numbers of a removed member",
    async () => {
      const { page, admin, project } = await openWorkspace();
      const ana = await addTeammate(admin, project.organizationId, "translator", ANA);
      const ben = await addTeammate(admin, project.organizationId, "translator", BEN);
      const file = await seedSourceFile(project, "locales/shop.json", [
        { key: "before", sourceText: "Close the window" }, // 3 words
        { key: "after", sourceText: "Open the front door" }, // 4 words
        { key: "later", sourceText: "Good morning" }, // 2 words
      ]);
      const [firstDay, secondDay] = [utcDay(2), utcDay(1)];
      await seedSaves(project, [
        { userId: ana.userId, keyId: file.keyIds.before!, at: utcTime(firstDay, "23:59:30") },
        { userId: ana.userId, keyId: file.keyIds.after!, at: utcTime(secondDay, "00:00:30") },
      ]);
      await captureWork();

      const finishedOn = async (from: string, to: string) => {
        const { activity } = await reportAs<"activity">(
          { identity: admin },
          `activity?${new URLSearchParams({ from, to })}`,
        );
        return activity.current.finished;
      };
      const expectDays = async (first: number, second: number) => {
        expect(await finishedOn(firstDay, firstDay)).toBe(first);
        expect(await finishedOn(secondDay, secondDay)).toBe(second);
        expect(await finishedOn(firstDay, secondDay)).toBe(first + second);
      };
      for (const [day, words] of [
        [firstDay, "3"],
        [secondDay, "4"],
      ] as const) {
        await openReport(page, project.organizationSlug, "activity", {
          range: "custom",
          from: day,
          to: day,
        });
        await expectFigure(page, uiText(activityTabMessages.wordsFinished), words);
      }
      await expectDays(3, 4);

      // A second run finds nothing new, and one that reads the same saves again adds nothing.
      await captureWork();
      await expectDays(3, 4);
      await readSavesAgain(project.organizationId);
      await captureWork();
      await expectDays(3, 4);

      // A string the same person changes again still counts once, on the day of the last change.
      await seedSaves(project, [
        { userId: ana.userId, keyId: file.keyIds.before!, at: utcTime(secondDay) },
      ]);
      await readSavesAgain(project.organizationId);
      await captureWork();
      await expectDays(0, 7);

      const anaLine: PersonLine = {
        person: ana.displayName,
        languages: [FRENCH],
        finished: 7,
        unchanged: 0,
        minutes: 0,
      };
      await openMembersPage(page, admin);
      await removeMember(page, ana.identity.email);
      await openReport(page, project.organizationSlug, "contributors");
      await expect.poll(() => readPeopleTable(page), SHOWN).toEqual([anaLine]);

      // More work on that day makes the job build the day's numbers again, without the member.
      await seedSaves(project, [
        { userId: ben.userId, keyId: file.keyIds.later!, at: utcTime(secondDay, "15:00:00") },
      ]);
      await readSavesAgain(project.organizationId);
      await captureWork();
      await openReport(page, project.organizationSlug, "contributors");
      await expect
        .poll(() => readPeopleTable(page), SHOWN)
        .toEqual([anaLine, { ...anaLine, person: ben.displayName, finished: 2 }]);
    },
    TIMEOUT,
  );
});
