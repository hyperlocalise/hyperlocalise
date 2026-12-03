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
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { organizations, users } from "./organizations";

/**
 * Caches repository-agent context lookups for CAT segments so translators do not rerun expensive investigations.
 */
export const projectFileStringRepositoryContexts = pgTable(
  "project_file_string_repository_contexts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id").notNull(),
    /** The project branch the string belongs to; the same path can hold other text on another branch. */
    branchName: text("branch_name").notNull().default("main"),
    sourcePath: text("source_path").notNull(),
    stringKey: text("string_key").notNull(),
    repositoryFullName: text("repository_full_name").notNull(),
    sourceTextHash: text("source_text_hash").notNull(),
    summary: text("summary").notNull(),
    /** `not_found` records that the agent searched and found nothing, so automations do not search again until the text changes. */
    status: text("status").notNull().default("found"),
    /** The visual workflow run that wrote this row, when an automation looked it up. */
    visualWorkflowRunId: uuid("visual_workflow_run_id"),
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
    uniqueIndex("project_file_string_repository_contexts_branch_lookup").on(
      table.organizationId,
      table.projectId,
      table.branchName,
      table.sourcePath,
      table.stringKey,
      table.repositoryFullName,
    ),
    index("idx_project_file_string_repository_contexts_file").on(
      table.organizationId,
      table.projectId,
      table.branchName,
      table.sourcePath,
    ),
    index("idx_project_file_string_repository_contexts_run").on(table.visualWorkflowRunId),
    check(
      "project_file_string_repository_contexts_status_check",
      sql`${table.status} in ('found', 'not_found')`,
    ),
    check(
      "project_file_string_repository_contexts_summary_length_check",
      sql`char_length(${table.summary}) <= 16384`,
    ),
  ],
);
