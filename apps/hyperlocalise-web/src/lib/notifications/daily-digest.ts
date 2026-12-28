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
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";
import { calendarDay, DAY_MS, startOfDay, zoneOffsetMs } from "@/lib/time-zone/calendar-day";

/** When the daily email goes out, on the clock of its reader. */
export const DAILY_DIGEST_HOUR = 9;

/** These don't wait for the morning: by then it may be too late. */
export const NOTIFICATIONS_SENT_AT_ONCE: ReadonlySet<IssueNotificationType> = new Set([
  "job_due_soon",
  "job_overdue",
  "approval_due_soon",
]);

/** The time of the clock on a day, which is an hour off midnight plus hours when clocks change. */
function digestTimeOn(midnight: number, timeZone: string): number {
  const wanted = midnight + DAILY_DIGEST_HOUR * 3_600_000;
  return (
    wanted - zoneOffsetMs(startOfDay(midnight, timeZone) + DAILY_DIGEST_HOUR * 3_600_000, timeZone)
  );
}

/**
 * The last time the daily email was due. What came before it goes into that email, and what came
 * after waits for the next one, so a cron run that is late or missed changes nothing.
 */
export function lastDailyDigestAt(now: Date, timeZone: string): Date {
  const today = Date.parse(`${calendarDay(now, timeZone)}T00:00:00Z`);
  const at = digestTimeOn(today, timeZone);
  return new Date(at <= now.getTime() ? at : digestTimeOn(today - DAY_MS, timeZone));
}
