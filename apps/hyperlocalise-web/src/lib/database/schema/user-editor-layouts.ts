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
import { jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./organizations";

/** The content editor's layout families; each keeps its own saved layout. */
export const USER_EDITOR_LAYOUT_FAMILIES = ["strings", "visual"] as const;
export type UserEditorLayoutFamily = (typeof USER_EDITOR_LAYOUT_FAMILIES)[number];

/**
 * Someone's content editor layout per family, so it follows them to other browsers.
 * `model` is the dockable workspace's `WorkspaceModel` as the browser saved it; readers
 * always pass it through `normalizeContentEditorLayout`. `hidden_views` are the panels
 * hidden when it was saved. Popout windows aren't saved: their panels dock back.
 */
export const userEditorLayouts = pgTable(
  "user_editor_layouts",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    family: text("family").$type<UserEditorLayoutFamily>().notNull(),
    model: jsonb("model").$type<Record<string, unknown>>().notNull(),
    hiddenViews: jsonb("hidden_views").$type<string[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.userId, table.family] })],
);
