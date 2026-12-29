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
import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./organizations";

export const USER_APPEARANCE_THEMES = ["light", "dark", "system"] as const;
export type UserAppearanceTheme = (typeof USER_APPEARANCE_THEMES)[number];

export const USER_HOUR_CYCLES = ["h12", "h23"] as const;
export type UserHourCycle = (typeof USER_HOUR_CYCLES)[number];

/**
 * The day weeks start on in calendars and in Reports: a day the person picked, or "auto", which is
 * the language's own day in calendars and Monday in Reports. go-svc has the same list.
 */
export const USER_WEEK_STARTS = [
  "auto",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
export type UserWeekStart = (typeof USER_WEEK_STARTS)[number];
export const DEFAULT_USER_WEEK_START: UserWeekStart = "auto";

/** Row size of the content editor grid and tool lists. */
export const USER_EDITOR_DENSITIES = ["comfortable", "compact"] as const;
export type UserEditorDensity = (typeof USER_EDITOR_DENSITIES)[number];

/**
 * Density for accounts that save preferences for the first time. Rows that
 * existed before the editor density setting were backfilled to Comfortable.
 */
export const DEFAULT_USER_EDITOR_DENSITY: UserEditorDensity = "compact";

/** Size of sources and translations in the content editor, in percent. go-svc has the same list. */
export const USER_EDITOR_TEXT_SIZES = [100, 110, 125, 150, 175, 200] as const;
export type UserEditorTextSize = (typeof USER_EDITOR_TEXT_SIZES)[number];
export const DEFAULT_USER_EDITOR_TEXT_SIZE: UserEditorTextSize = 100;

/**
 * Account-scoped appearance: color theme, UI locale, timezone, clock, first day
 * of the week, and content editor row size (density, one line per string), its text size and the editor tips seen.
 * Also how the person set up the columns of lists.
 * Notification email delivery stays on user_notification_preferences.
 */
export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  theme: text("theme").$type<UserAppearanceTheme>().notNull(),
  locale: text("locale").notNull(),
  timezone: text("timezone").notNull(),
  hourCycle: text("hour_cycle").$type<UserHourCycle>().notNull(),
  weekStart: text("week_start").$type<UserWeekStart>().notNull().default(DEFAULT_USER_WEEK_START),
  editorDensity: text("editor_density")
    .$type<UserEditorDensity>()
    .notNull()
    .default(DEFAULT_USER_EDITOR_DENSITY),
  editorOneLine: boolean("editor_one_line").notNull().default(false),
  editorTextSize: integer("editor_text_size")
    .$type<UserEditorTextSize>()
    .notNull()
    .default(DEFAULT_USER_EDITOR_TEXT_SIZE),
  /** Content editor tips and tours someone has seen, so they don't repeat on another browser. */
  editorTipsSeen: text("editor_tips_seen").array().notNull().default([]),
  /** Row height of every list. Null until the person picks one. */
  tableRowSize: text("table_row_size").$type<UserEditorDensity>(),
  /** Columns of the lists that the person changed, by list id: go-svc's `userTableLayout`. */
  tableLayouts: jsonb("table_layouts").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date()),
});
