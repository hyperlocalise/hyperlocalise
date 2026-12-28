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
import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { organizations, users } from "./organizations";
import { projects } from "./projects";

/**
 * A view of a list that someone saved under a name: its filters, search and sort. Only the person
 * who saved it sees it.
 *
 * `state` belongs to the list. The list writes it, reads it and ignores what it doesn't know, so a
 * new kind of list or filter needs no change here. go-svc only checks that it is a small object.
 */
export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Set when the state only makes sense in one project, such as a filter by its labels.
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    // Which list it is a view of, such as `queries` or `content-editor`.
    list: text("list").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // Null for a view that keeps the bookmark. Same shape as a project's icon.
    icon: jsonb("icon").$type<
      import("@/packages/projects/choosing-project-icons/project-icon").ProjectIcon
    >(),
    state: jsonb("state").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    // Also finds a person's views of one list.
    uniqueIndex("saved_views_owner_list_name_key").on(
      table.organizationId,
      table.userId,
      table.list,
      sql`coalesce(${table.projectId}, '')`,
      sql`lower(${table.name})`,
    ),
  ],
);
