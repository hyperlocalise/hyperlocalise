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
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./organizations";

/**
 * When a person is away, or has time for more work, from a first to a last day in their own time
 * zone. It belongs to the account, so it counts in every workspace they are in. While someone is
 * away, automatic assignment skips them; the people who give out work see both kinds.
 * See docs/adr/2026-12-25-availability-design.md.
 */
export const userAvailabilityPeriods = pgTable(
  "user_availability_periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"away" | "has_time">().notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    // The last day, itself included.
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    // Where the person was when they said it, which decides when a day starts and ends.
    timezone: text("timezone").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_user_availability_periods_user").on(table.userId, table.endsOn),
    check("user_availability_periods_kind", sql`${table.kind} IN ('away', 'has_time')`),
    check("user_availability_periods_days", sql`${table.endsOn} >= ${table.startsOn}`),
  ],
);
