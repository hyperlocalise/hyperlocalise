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
import { and, gte, inArray, lte, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { calendarDay } from "@/lib/time-zone/calendar-day";

/** Who is away today, and who said they have time for more work. */
export type AvailabilityNow = { away: ReadonlySet<string>; hasTime: ReadonlySet<string> };

/** The day it is at `now` in the time zone. One this runtime doesn't know counts as UTC. */
function dayInTimeZone(timezone: string, now: Date): string {
  try {
    return calendarDay(now, timezone);
  } catch {
    return calendarDay(now, "UTC");
  }
}

/**
 * Reads what people said about today (`user_availability_periods`), each in their own time zone.
 * Someone who is away counts as away only, also when they said they have time. The Go service
 * reads the same rows for the lists of people (`loadAvailability` in
 * apps/go-svc/session-account-availability.go).
 */
export async function loadAvailabilityNow(input: {
  userIds: readonly string[];
  now?: Date;
  database?: DatabaseClient;
}): Promise<AvailabilityNow> {
  const away = new Set<string>();
  const hasTime = new Set<string>();
  if (input.userIds.length === 0) {
    return { away, hasTime };
  }
  const now = input.now ?? new Date();
  const periods = schema.userAvailabilityPeriods;
  const day = now.toISOString().slice(0, 10);
  const rows = await (input.database ?? db)
    .select({
      userId: periods.userId,
      kind: periods.kind,
      startsOn: periods.startsOn,
      endsOn: periods.endsOn,
      timezone: periods.timezone,
    })
    .from(periods)
    .where(
      and(
        inArray(periods.userId, [...input.userIds]),
        // A day more on both sides, because the person's day can be ahead of or behind UTC.
        lte(periods.startsOn, sql`${day}::date + 1`),
        gte(periods.endsOn, sql`${day}::date - 1`),
      ),
    );
  for (const row of rows) {
    const today = dayInTimeZone(row.timezone, now);
    if (row.startsOn <= today && today <= row.endsOn) {
      (row.kind === "away" ? away : hasTime).add(row.userId);
    }
  }
  for (const userId of away) hasTime.delete(userId);
  return { away, hasTime };
}
