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
import { firstDayOfWeek } from "@ui-sdk/react/date";
import type { IntlShape } from "react-intl";

/** The days a week can start on, in ISO order. go-svc and Reports name them the same way. */
export const WEEK_DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

/** A weekday's name, such as "Monday". 5 January 2026 was one. */
export function weekDayName(intl: Pick<IntlShape, "formatDate">, day: WeekDay): string {
  return intl.formatDate(new Date(Date.UTC(2026, 0, 5 + WEEK_DAYS.indexOf(day))), {
    weekday: "long",
    timeZone: "UTC",
  });
}

/** The day weeks start on in a language, whatever day the person chose for themselves. */
export function languageWeekStart(locale: string): WeekDay {
  // A chosen day is part of the locale (`-u-fw-mon`), and `baseName` leaves it out.
  const day = firstDayOfWeek(new Intl.Locale(locale).baseName);
  return WEEK_DAYS[(day + 6) % 7] ?? "monday";
}
