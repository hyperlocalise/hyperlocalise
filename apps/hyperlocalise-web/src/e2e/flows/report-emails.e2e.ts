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
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { reportEmailsMessages as messages } from "@/packages/reports/emailing-reports/report-emails.messages";
import { reportNamesMessages } from "@/packages/reports/filtering-reports/report-names.messages";
import { parseCsvRows } from "@/lib/csv/parse-csv-rows";
import { DEFAULT_APP_LOCALE } from "@/lib/app-i18n/locales";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginWithRole, openPage, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import { emailsTo } from "../helpers/emails";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { chooseOption } from "../helpers/job-template-fixture";
import {
  captureWork,
  openReport,
  readSavesAgain,
  seedSaves,
  seedTranslateTask,
  startReporting,
  utcDay,
  utcTime,
} from "../helpers/reporting-fixture";
import { uiText } from "../helpers/ui-text";

/**
 * A report by email on a schedule, from the Reports page to the Resend emulator. The scheduled jobs
 * cover every workspace, so this flow runs on its own (`SERIAL_FLOWS`).
 */

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";
const TIMEOUT = 300_000;

const sendReportEmails = () => runCron("report-emails");

describe.skipIf(!REPORTS_ENABLED)("report emails", () => {
  useE2eBrowser();

  // @journey report.email
  it(
    "sends a scheduled report with its filters and file, once, until it is stopped",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginWithRole(page, "admin");
      const shop = await provisionNativeProjectFixture(admin, "Shop", {
        targetLocales: ["fr-FR"],
      });
      await startReporting(shop.organizationId);
      const file = await seedSourceFile(shop, "locales/shop.json", [
        { key: "save", sourceText: "Save your changes" }, // 3 words
        { key: "address", sourceText: "Choose a delivery address" }, // 4 words
        { key: "old", sourceText: "Thank you" }, // 2 words, finished before the week
      ]);
      await seedTranslateTask(shop, {
        ownerUserId: shop.userId,
        keyIds: Object.values(file.keyIds),
        title: "Translate the shop",
      });
      await seedSaves(shop, [
        { userId: shop.userId, keyId: file.keyIds.old!, at: utcTime(utcDay(8)) },
        // The first and the last day of the week the email covers.
        { userId: shop.userId, keyId: file.keyIds.save!, at: utcTime(utcDay(7)) },
        { userId: shop.userId, keyId: file.keyIds.address!, at: utcTime(utcDay(1)) },
      ]);
      await readSavesAgain(shop.organizationId);
      await captureWork();

      // 7 January 2026 was a Wednesday.
      const wednesday = new Intl.DateTimeFormat(DEFAULT_APP_LOCALE, {
        weekday: "long",
        timeZone: "UTC",
      }).format(Date.UTC(2026, 0, 7));
      const scheduleName = uiText(messages.weekSchedule, {
        report: uiText(reportNamesMessages.tabActivity),
        weekday: wednesday,
      });
      const openButton = page.getByRole("button", { name: uiText(messages.open) });
      const dialog = page.getByRole("dialog", { name: uiText(messages.title) });
      await openReport(page, shop.organizationSlug, "activity", { project: shop.projectId });
      await openButton.click();
      const weekday = dialog.getByRole("combobox", { name: uiText(messages.weekday) });
      await chooseOption(page, weekday, wednesday);
      await dialog.getByRole("button", { name: uiText(messages.schedule) }).click();
      await dialog.waitFor({ state: "hidden" });

      // Nothing comes before its day.
      await sendReportEmails();
      expect(await emailsTo(admin.email)).toEqual([]);

      const emails = schema.reportingEmails;
      const mine = eq(emails.organizationId, shop.organizationId);
      const dueAt = utcTime(utcDay(0), "00:00:00");
      await db.update(emails).set({ nextRunAt: dueAt, tryAfter: dueAt }).where(mine);
      await sendReportEmails();
      await sendReportEmails();

      const sent = await emailsTo(admin.email);
      expect(sent).toHaveLength(1);
      const [email] = sent;
      expect(email!.subject).toMatch(/^Activity for /);
      expect(email!.text).toContain("Words finished: 7");
      expect(email!.text).toContain("- fr-FR: Words finished 7");
      const [attachment] = email!.attachments;
      expect(attachment!.filename).toBe(`activity-${utcDay(7)}-to-${utcDay(1)}.csv`);
      const csv = parseCsvRows(Buffer.from(attachment!.content, "base64").toString("utf8"));
      expect(csv.length).toBeGreaterThan(1);

      const [schedule] = await db.select().from(emails).where(mine);
      expect(schedule).toMatchObject({ lastError: null, attempts: 0 });
      expect(schedule!.lastSentAt).not.toBeNull();
      expect(schedule!.nextRunAt.getTime()).toBeGreaterThan(Date.now());

      // The email's link opens the schedule, on the report as it was sent.
      const link = /https?:\S+#report-emails/.exec(email!.text)?.[0];
      const { pathname, search, hash, searchParams } = new URL(link!);
      expect(Object.fromEntries(searchParams)).toEqual({
        range: "custom",
        from: utcDay(7),
        to: utcDay(1),
        project: shop.projectId,
      });
      await openPage(page, `${pathname}${search}${hash}`, "page-reports");
      await dialog
        .getByRole("button", { name: uiText(messages.stopLabel, { schedule: scheduleName }) })
        .click();
      await dialog.getByText(uiText(messages.listTitle)).waitFor({ state: "hidden" });
      expect(await db.select().from(emails).where(mine)).toEqual([]);
    },
    TIMEOUT,
  );
});
