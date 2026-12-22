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

import { overviewStateMessages as messages } from "./overview-state.messages";

const VISIBLE_LANGUAGES = 3;
const DAYS_NAMED_BY_WEEKDAY = 7;

/** Calendar days from now to a date in the reader's own time zone; negative once it has passed. */
export function calendarDaysUntil(value: string, now: number) {
  const date = new Date(value);
  const today = new Date(now);
  return Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86_400_000,
  );
}

function formatDay(value: string, days: number, intl: IntlShape) {
  return days < DAYS_NAMED_BY_WEEKDAY
    ? intl.formatDate(value, { weekday: "long" })
    : intl.formatDate(value, { month: "short", day: "numeric" });
}

export function formatNextDelivery(value: string, now: number, intl: IntlShape) {
  const days = calendarDaysUntil(value, now);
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
  const days = calendarDaysUntil(value, now);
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

/** A relative time such as "12 minutes ago". */
export function formatTimeAgo(value: string, now: number, intl: IntlShape) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(value)) / 60_000));
  if (minutes < 60) return intl.formatRelativeTime(-minutes, "minute", { numeric: "auto" });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return intl.formatRelativeTime(-hours, "hour", { numeric: "auto" });
  return intl.formatRelativeTime(-Math.floor(hours / 24), "day", { numeric: "auto" });
}
