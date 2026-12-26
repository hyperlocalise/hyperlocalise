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
import { describe, expect, it } from "vite-plus/test";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate } from "../helpers/job-template-fixture";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import {
  asCsvRows,
  captureWork,
  readRawCsv,
  readRawReport,
  readSavesAgain,
  seedReportTask,
  seedSaves,
  startReporting,
  utcDay,
  utcTime,
} from "../helpers/reporting-fixture";
import { makeVendorTeamManager } from "../helpers/vendor-task-fixture";

/**
 * Teams that work out their own numbers read these rows from the public API, so each number here
 * is compared with one counted by hand from the seeded strings, whose words and characters are
 * written beside them. The scheduled job that records the work covers every workspace, so this
 * flow runs on its own (`SERIAL_FLOWS`).
 */

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const TIMEOUT = 300_000;
const HOUR_MS = 3_600_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const ANA = { firstName: "Ana", lastName: "Silva" };
const BEN = { firstName: "Ben", lastName: "Okoro" };

/** Just before and just after a UTC midnight, where one day, week or month becomes the next. */
const DAY_END = "23:59:30";
const DAY_START = "00:00:30";

/** A workspace with a member, Ana, and a vendor's translator, Ben. */
async function openWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginWithRole(page, "admin");
  const project = await provisionNativeProjectFixture(admin, "Raw reports", {
    targetLocales: [FRENCH, GERMAN],
  });
  await startReporting(project.organizationId);
  const ana = await addTeammate(admin, project.organizationId, "translator", ANA);
  const ben = await addTeammate(admin, project.organizationId, "translator", BEN);
  const vendor = await makeVendorTeamManager(ben.identity);
  const { secret } = await createApiKey(page, admin, ["reports:read"]);
  return { page, admin, project, ana, ben, vendor, secret };
}

/** How many days ago the latest Friday before today was. */
function daysSinceFriday() {
  const friday = 5;
  const yesterday = utcTime(utcDay(1)).getUTCDay();
  return 1 + ((yesterday - friday + 7) % 7);
}

describe.skipIf(!REPORTS_ENABLED)("raw report data", () => {
  useE2eBrowser();

  // @journey report.words.volume
  it(
    "gives the volume of each week from Friday, and weighted words for each person and vendor",
    async () => {
      const { page, project, ana, ben, vendor, secret } = await openWorkspace();
      const file = await seedSourceFile(project, "locales/shop.json", [
        { key: "save", sourceText: "Save your changes" }, // 3 words
        { key: "address", sourceText: "Choose a delivery address" }, // 4 words
        { key: "coat", sourceText: "Bring a warm coat for the evening" }, // 7 words
        // 11 words
        {
          key: "guide",
          sourceText: "Please read the whole guide before you start the new machine",
        },
        { key: "morning", sourceText: "Good morning" }, // 2 words
        { key: "weather", sourceText: "Weather looks wonderful in the mountains" }, // 6 words
      ]);
      const keys = file.keyIds;
      await seedReportTask(project, {
        ownerUserId: ana.userId,
        keyIds: [keys.save!, keys.address!, keys.coat!],
        title: "Post-edit the shop",
        step: "post_edit",
        targetLocales: [FRENCH, GERMAN],
      });
      await seedReportTask(project, {
        ownerUserId: ben.userId,
        ownerTeamId: vendor.teamId,
        keyIds: [keys.guide!, keys.morning!, keys.weather!],
        title: "Proofread the shop",
        step: "proofread",
      });

      const lastFriday = daysSinceFriday();
      const [week1, week2, week3] = [lastFriday + 14, lastFriday + 7, lastFriday];
      const by = (userId: string, keyId: string | undefined, locale: string, at: Date) => ({
        userId,
        keyId: keyId!,
        locale,
        at,
      });
      const [monday1, thursday1] = [utcDay(week1 - 3), utcDay(week1 - 6)];
      const [friday2, thursday2, friday3] = [utcDay(week2), utcDay(week2 - 6), utcDay(week3)];
      await seedSaves(project, [
        by(ana.userId, keys.save, FRENCH, utcTime(monday1)),
        by(ben.userId, keys.guide, FRENCH, utcTime(monday1)),
        by(ana.userId, keys.address, FRENCH, utcTime(thursday1, DAY_END)),
        by(ana.userId, keys.save, GERMAN, utcTime(friday2, DAY_START)),
        by(ana.userId, keys.address, GERMAN, utcTime(thursday2, DAY_END)),
        by(ben.userId, keys.morning, FRENCH, utcTime(thursday2, DAY_END)),
        by(ana.userId, keys.coat, FRENCH, utcTime(friday3, DAY_START)),
        by(ana.userId, keys.coat, GERMAN, utcTime(friday3, DAY_START)),
        by(ben.userId, keys.weather, FRENCH, utcTime(friday3, DAY_START)),
      ]);
      await captureWork();

      const dates = { from: utcDay(week1), to: utcDay(0) };
      const weekly = {
        ...dates,
        interval: "week",
        weekStart: "friday",
        groupBy: "targetLocale",
      };
      const byWeek = await readRawReport(secret, "volume", weekly);
      const week = (start: number, targetLocale: string, words: number, strings: number) =>
        expect.objectContaining({ start: utcDay(start), targetLocale, words, strings });
      expect(byWeek.rows).toEqual([
        week(week1, FRENCH, 3 + 11 + 4, 3),
        week(week2, GERMAN, 3 + 4, 2),
        week(week2, FRENCH, 2, 1),
        week(week3, GERMAN, 7, 1),
        week(week3, FRENCH, 7 + 6, 2),
      ]);
      for (const { start } of byWeek.rows) {
        expect(utcTime(String(start)).getUTCDay(), `${start} is a Friday`).toBe(5);
      }
      expect(byWeek.totals).toMatchObject({ words: 47, strings: 9 });
      expect(await readRawCsv(secret, "volume", weekly)).toEqual(asCsvRows(byWeek.rows));

      // Ana's task is in two languages, so each of her three strings counts in both.
      const weighted = {
        ...dates,
        interval: "period",
        groupBy: "taskStep,person,vendor",
        stepWeights: "post_edit:1,proofread:0.5",
      };
      const byPerson = await readRawReport(secret, "volume", weighted);
      expect(byPerson.rows).toEqual([
        expect.objectContaining({
          start: dates.from,
          taskStep: "post_edit",
          person: ana.userId,
          personName: ana.displayName,
          vendor: null,
          vendorName: null,
          words: 28,
          weightedWords: 28,
        }),
        expect.objectContaining({
          start: dates.from,
          taskStep: "proofread",
          person: ben.userId,
          personName: ben.displayName,
          vendor: vendor.teamId,
          vendorName: vendor.name,
          words: 19,
          weightedWords: 9.5,
        }),
      ]);
      expect(byPerson.totals).toMatchObject({ words: 47, weightedWords: 37.5 });
      expect(await readRawCsv(secret, "volume", weighted)).toEqual(asCsvRows(byPerson.rows));

      // A second run finds nothing new, and one that reads the same saves again adds nothing.
      await captureWork();
      expect(await readRawReport(secret, "volume", weekly)).toEqual(byWeek);
      await readSavesAgain(project.organizationId);
      await captureWork();
      expect(await readRawReport(secret, "volume", weekly)).toEqual(byWeek);

      // The client is named by a project field, so it cannot be a breakdown without one.
      expect(await publicApiJson(secret, "/v1/reports/volume?groupBy=client", 400)).toMatchObject({
        error: "invalid_report_query",
      });

      // Another workspace's key sees none of this work, whichever project it asks for.
      await page.context().clearCookies();
      const stranger = await loginWithRole(page, "admin");
      const other = await createApiKey(page, stranger, ["reports:read"]);
      for (const query of [weekly, { ...weekly, projectId: project.projectId }]) {
        const { rows, totals } = await readRawReport(other.secret, "volume", query);
        expect(rows).toEqual([]);
        expect(totals).toMatchObject({ words: 0, strings: 0 });
      }
    },
    TIMEOUT,
  );

  // @journey report.late
  it(
    "counts tasks delivered on time, late, overdue and pending, and lists each with its times",
    async () => {
      const { page, admin, project, ana, ben, vendor, secret } = await openWorkspace();
      const file = await seedSourceFile(project, "locales/shop.json", [
        { key: "save", sourceText: "Save your changes" },
      ]);
      const keyIds = [file.keyIds.save!];
      const anas = { ownerUserId: ana.userId, keyIds, step: "post_edit" } as const;
      const bens = {
        ownerUserId: ben.userId,
        ownerTeamId: vendor.teamId,
        keyIds,
        step: "proofread",
      } as const;
      const due = (daysAgo: number) => utcTime(utcDay(daysAgo));
      const after = (date: Date, hours: number) => new Date(date.getTime() + hours * HOUR_MS);

      const early = await seedReportTask(project, {
        ...anas,
        title: "Done early, in two languages",
        targetLocales: [FRENCH, GERMAN],
        dueAt: due(9),
        completedAt: after(due(9), -2),
      });
      const exact = await seedReportTask(project, {
        ...bens,
        title: "Done as it was due",
        dueAt: due(8),
        completedAt: due(8),
      });
      const late = await seedReportTask(project, {
        ...bens,
        title: "Done late",
        dueAt: due(7),
        completedAt: after(due(7), 1.5),
      });
      const overdue = await seedReportTask(project, {
        ...anas,
        title: "Not done",
        targetLocales: [GERMAN],
        dueAt: due(2),
      });
      const pending = await seedReportTask(project, {
        ...bens,
        title: "Still has time",
        dueAt: due(-3),
      });
      await seedReportTask(project, {
        ...anas,
        title: "No due date",
        completedAt: due(3),
      });

      const query = {
        from: utcDay(10),
        // Three days from now: tasks still to come are in the report too.
        to: utcDay(-3),
        interval: "period",
        groupBy: "targetLocale,taskStep",
      };
      const askedAt = Date.now();
      const { groups, totals, jobs } = await readRawReport(secret, "delivery", query);
      const answeredAt = Date.now();

      // Ana's early task counts in both of its languages.
      expect(groups).toHaveLength(3);
      expect(groups).toEqual(
        expect.arrayContaining([
          {
            start: query.from,
            taskStep: "post_edit",
            targetLocale: FRENCH,
            onTime: 1,
            late: 0,
            overdue: 0,
            pending: 0,
            onTimeRate: 1,
          },
          {
            start: query.from,
            taskStep: "post_edit",
            targetLocale: GERMAN,
            onTime: 1,
            late: 0,
            overdue: 1,
            pending: 0,
            onTimeRate: 0.5,
          },
          {
            start: query.from,
            taskStep: "proofread",
            targetLocale: FRENCH,
            onTime: 1,
            late: 1,
            overdue: 0,
            pending: 1,
            onTimeRate: 0.5,
          },
        ]),
      );
      // The task in two languages is one task in the totals.
      expect(totals).toEqual({ onTime: 2, late: 1, overdue: 1, pending: 1, onTimeRate: 0.5 });

      const anasJob = { taskStep: "post_edit", personName: ana.displayName, vendorName: null };
      const bensJob = {
        taskStep: "proofread",
        personName: ben.displayName,
        vendorName: vendor.name,
        targetLocales: [FRENCH],
      };
      expect(jobs).toHaveLength(5);
      const hoursOverdue = jobs[3]!.hoursLate!;
      expect(
        jobs.map((job) => ({ ...job, dueAt: new Date(job.dueAt).toISOString() })),
      ).toMatchObject([
        {
          ...anasJob,
          jobId: early,
          targetLocales: [GERMAN, FRENCH],
          dueAt: due(9).toISOString(),
          completedAt: after(due(9), -2).toISOString(),
          delivery: "on_time",
          hoursLate: null,
        },
        {
          ...bensJob,
          jobId: exact,
          dueAt: due(8).toISOString(),
          completedAt: due(8).toISOString(),
          delivery: "on_time",
          hoursLate: null,
        },
        {
          ...bensJob,
          jobId: late,
          dueAt: due(7).toISOString(),
          completedAt: after(due(7), 1.5).toISOString(),
          delivery: "late",
          hoursLate: 1.5,
        },
        {
          ...anasJob,
          jobId: overdue,
          targetLocales: [GERMAN],
          dueAt: due(2).toISOString(),
          completedAt: null,
          delivery: "overdue",
          hoursLate: hoursOverdue,
        },
        {
          ...bensJob,
          jobId: pending,
          dueAt: due(-3).toISOString(),
          completedAt: null,
          delivery: "pending",
          hoursLate: null,
        },
      ]);
      // An overdue task is as late as it is now. The report rounds to a hundredth of an hour, and
      // its clock may differ a little from this one.
      const hoursSinceDue = (now: number) => (now - due(2).getTime()) / HOUR_MS;
      expect(hoursOverdue).toBeGreaterThan(hoursSinceDue(askedAt) - 0.05);
      expect(hoursOverdue).toBeLessThan(hoursSinceDue(answeredAt) + 0.05);

      expect(await readRawCsv(secret, "delivery", { ...query, table: "groups" })).toEqual(
        asCsvRows(groups),
      );
      const listed = await readRawCsv(secret, "delivery", query);
      expect(listed.map(({ hoursLate: _, ...row }) => row)).toEqual(
        jobs.map((job) =>
          expect.objectContaining({
            jobId: job.jobId,
            title: job.title,
            taskStep: job.taskStep,
            targetLocales: job.targetLocales.join(" "),
            personName: job.personName,
            vendorName: job.vendorName ?? "",
            dueAt: new Date(job.dueAt).toISOString(),
            completedAt: job.completedAt ?? "",
            delivery: job.delivery,
          }),
        ),
      );
      // The overdue task's hours go on between the two answers.
      expect(listed.map(({ hoursLate }) => hoursLate !== "")).toEqual(
        jobs.map(({ hoursLate }) => hoursLate !== null),
      );
      expect(listed[2]!.hoursLate).toBe("1.5");

      // A key needs `reports:read`, whoever made it.
      const files = await createApiKey(page, admin, ["files:read"]);
      for (const report of ["volume", "delivery", "mt-usage"]) {
        expect(await publicApiJson(files.secret, `/v1/reports/${report}`, 403)).toMatchObject({
          error: "forbidden",
        });
      }
    },
    TIMEOUT,
  );

  // @journey report.words.machine
  it(
    "splits each month's finished words of a language pair into machine and human",
    async () => {
      const { project, ana, secret } = await openWorkspace();
      const file = await seedSourceFile(project, "locales/shop.json", [
        { key: "save", sourceText: "Save your changes" }, // 3 words, 15 characters without spaces
        { key: "address", sourceText: "Choose a delivery address" }, // 4 words, 22 characters
        { key: "morning", sourceText: "Good morning" }, // 2 words, 11 characters
        { key: "coat", sourceText: "Bring a warm coat for the evening" }, // 7 words, 27 characters
      ]);
      const keys = file.keyIds;
      // The month of yesterday, whose first day is past, and the month before it.
      const month = `${utcDay(1).slice(0, 7)}-01`;
      const lastDayBefore = new Date(utcTime(month).getTime() - 24 * HOUR_MS)
        .toISOString()
        .slice(0, 10);
      const monthBefore = `${lastDayBefore.slice(0, 7)}-01`;
      const before = utcTime(lastDayBefore, DAY_END);
      const during = utcTime(month, DAY_START);
      const userId = ana.userId;
      await seedSaves(project, [
        { userId, keyId: keys.save!, at: before, work: "agent" },
        { userId, keyId: keys.address!, at: before },
        { userId, keyId: keys.morning!, at: during, work: "kept_machine_text" },
        { userId, keyId: keys.coat!, at: during },
        { userId, keyId: keys.save!, at: during, locale: GERMAN, work: "agent" },
      ]);
      await captureWork();

      const query = {
        from: monthBefore,
        to: utcDay(0),
        interval: "month",
        groupBy: "sourceLocale,targetLocale",
      };
      const usage = await readRawReport(secret, "mt-usage", query);
      const pair = { sourceLocale: "en-US" };
      expect(usage.rows).toEqual([
        expect.objectContaining({
          ...pair,
          start: monthBefore,
          targetLocale: FRENCH,
          mtCharacters: 15,
          translatedCharacters: 15 + 22,
          mtWords: 3,
          machineWords: 3,
          humanWords: 4,
          finishedWords: 7,
        }),
        expect.objectContaining({
          ...pair,
          start: month,
          targetLocale: GERMAN,
          mtCharacters: 15,
          translatedCharacters: 15,
          mtWords: 3,
          machineWords: 3,
          humanWords: 0,
          finishedWords: 3,
        }),
        // Machine text a person kept is machine translated, and finished by a person.
        expect.objectContaining({
          ...pair,
          start: month,
          targetLocale: FRENCH,
          mtCharacters: 11,
          translatedCharacters: 11 + 27,
          mtWords: 2,
          machineWords: 0,
          humanWords: 9,
          finishedWords: 9,
        }),
      ]);
      expect(usage.totals).toMatchObject({
        mtCharacters: 41,
        translatedCharacters: 90,
        mtWords: 8,
        machineWords: 6,
        humanWords: 13,
        finishedWords: 19,
      });
      expect(await readRawCsv(secret, "mt-usage", query)).toEqual(asCsvRows(usage.rows));

      await captureWork();
      expect(await readRawReport(secret, "mt-usage", query)).toEqual(usage);
    },
    TIMEOUT,
  );
});
