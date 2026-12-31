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
import { index, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { organizations, users } from "./organizations";

/**
 * The projects someone keeps at the top of their list. Only the person who pinned one sees it.
 *
 * `project_id` is a project's ID here, or `ext:{provider}:{project}` for a project of a connected
 * TMS, which has no row in `projects`. So it has no foreign key: go-svc deletes the pins of a
 * project when it deletes the project.
 */
export const projectPins = pgTable(
  "project_pins",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.organizationId, table.projectId] }),
    index("idx_project_pins_project").on(table.organizationId, table.projectId),
  ],
);
