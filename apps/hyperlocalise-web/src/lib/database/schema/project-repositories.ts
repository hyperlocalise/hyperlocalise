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
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { RepositoryProvider } from "@/lib/repositories/repository-ref";

import { organizations, users } from "./organizations";
import { projects } from "./projects";

/**
 * The code repositories a project's strings are used in, in the order String Context searches
 * them. A project with no rows falls back to the workspace's enabled GitHub repositories.
 */
export const projectRepositories = pgTable(
  "project_repositories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    provider: text("provider").$type<RepositoryProvider>().notNull(),
    repositoryFullName: text("repository_full_name").notNull(),
    /** Short name people know the repository by, such as "iOS". */
    label: text("label"),
    /** Source path glob (`ios/**`, `*.strings`) whose strings this repository is searched first for. */
    pathHint: text("path_hint"),
    position: integer("position").notNull().default(0),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_repositories_project_repository_key").on(
      table.projectId,
      table.provider,
      table.repositoryFullName,
    ),
    index("idx_project_repositories_organization").on(table.organizationId),
    check(
      "project_repositories_provider_check",
      sql`${table.provider} in ('github', 'gitlab', 'bitbucket')`,
    ),
  ],
);
