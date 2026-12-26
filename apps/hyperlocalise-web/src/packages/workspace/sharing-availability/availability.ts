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

import { availabilityMessages as messages } from "./availability.messages";

/** Away, or free to take on more work than now. */
export type AvailabilityKind = "away" | "has_time";

export type AvailabilityPeriod = {
  id: string;
  kind: AvailabilityKind;
  /** The first and the last day, as ISO days in the person's own time zone. */
  startsOn: string;
  endsOn: string;
  /** It lasts now, where the person is. */
  isNow: boolean;
};

/** The days of a period, such as "28 Dec – 2 Jan". */
export function formatAvailabilityDays(
  intl: IntlShape,
  { startsOn, endsOn }: Pick<AvailabilityPeriod, "startsOn" | "endsOn">,
  dateStyle: "short" | "full" = "short",
) {
  return intl.formatDateTimeRange(
    new Date(`${startsOn}T00:00:00Z`),
    new Date(`${endsOn}T00:00:00Z`),
    {
      month: "short",
      day: "numeric",
      ...(dateStyle === "full" ? { year: "numeric" } : {}),
      timeZone: "UTC",
    },
  );
}

/**
 * The one period worth knowing before giving someone work: being away, now or soon, before having
 * time.
 */
export function mainAvailability<Period extends Pick<AvailabilityPeriod, "kind">>(
  periods: readonly Period[] | undefined,
): Period | undefined {
  return periods?.find(({ kind }) => kind === "away") ?? periods?.[0];
}

/** One period in words, such as "Away until 2 Jan" or "Has time 5 – 9 Jan". */
export function availabilityLabel(intl: IntlShape, period: Omit<AvailabilityPeriod, "id">) {
  const isAway = period.kind === "away";
  if (!period.isNow) {
    return intl.formatMessage(isAway ? messages.awaySoon : messages.hasTimeSoon, {
      days: formatAvailabilityDays(intl, period),
    });
  }
  return intl.formatMessage(isAway ? messages.awayNow : messages.hasTimeNow, {
    day: intl.formatDate(`${period.endsOn}T00:00:00Z`, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }),
  });
}
