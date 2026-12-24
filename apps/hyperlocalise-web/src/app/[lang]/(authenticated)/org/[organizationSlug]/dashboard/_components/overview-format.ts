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
import type { IntlShape } from "react-intl";

import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { calendarDaysBetween, displayTimeZone } from "@/lib/time-zone/calendar-day";

import { overviewStateMessages as messages } from "./overview-state.messages";

export const VISIBLE_LANGUAGES = 3;
const DAYS_NAMED_BY_WEEKDAY = 7;

/** Calendar days from now to a date in the reader's time zone; negative once it has passed. */
export function calendarDaysUntil(value: string, now: number, intl: IntlShape) {
  return calendarDaysBetween(new Date(now), value, displayTimeZone(intl));
}

function formatDay(value: string, days: number, intl: IntlShape) {
  return days < DAYS_NAMED_BY_WEEKDAY
    ? intl.formatDate(value, { weekday: "long" })
    : intl.formatDate(value, { month: "short", day: "numeric" });
}

export function formatNextDelivery(value: string, now: number, intl: IntlShape) {
  const days = calendarDaysUntil(value, now, intl);
  if (days <= 0) return intl.formatMessage(messages.nextDeliveryToday);
  if (days === 1) return intl.formatMessage(messages.nextDeliveryTomorrow);
  return intl.formatMessage(messages.nextDeliveryOn, { date: formatDay(value, days, intl) });
}

export function formatDueLabel(
  value: string,
  now: number,
  intl: IntlShape,
  { withTime = false }: { withTime?: boolean } = {},
) {
  const days = calendarDaysUntil(value, now, intl);
  if (Date.parse(value) < now) {
    return days < 0
      ? intl.formatMessage(messages.daysOverdue, { count: -days })
      : intl.formatMessage(messages.overdue);
  }
  if (days === 0) {
    return withTime
      ? intl.formatMessage(messages.dueTodayAt, {
          time: intl.formatTime(value, { hour: "numeric", minute: "2-digit" }),
        })
      : intl.formatMessage(messages.dueToday);
  }
  if (days === 1) return intl.formatMessage(messages.dueTomorrow);
  return intl.formatMessage(messages.dueOn, { date: formatDay(value, days, intl) });
}

/** Up to three language names, then how many more there are. */
export function formatLanguageList(locales: readonly string[], intl: IntlShape) {
  const names = locales.map((locale) => formatLocaleDisplayName(intl, locale));
  if (names.length <= VISIBLE_LANGUAGES) return intl.formatList(names, { type: "conjunction" });
  return intl.formatMessage(messages.moreLanguages, {
    languages: names.slice(0, VISIBLE_LANGUAGES).join(", "),
    count: names.length - VISIBLE_LANGUAGES,
  });
}

/**
 * The date to show for a project: its own once that has passed with jobs still open, else the
 * soonest of its own and its jobs' dates still ahead.
 */
export function overviewProjectDueAt(
  project: { dueAt?: string | null; nextDueAt?: string | null; openCount: number },
  now: number,
): string | null {
  const dueAt = project.dueAt ?? null;
  const nextDueAt = project.nextDueAt ?? null;
  if (!dueAt) return nextDueAt;
  if (Date.parse(dueAt) < now) return project.openCount > 0 ? dueAt : nextDueAt;
  return nextDueAt && Date.parse(nextDueAt) < Date.parse(dueAt) ? nextDueAt : dueAt;
}
