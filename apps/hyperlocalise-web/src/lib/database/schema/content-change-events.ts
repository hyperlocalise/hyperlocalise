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
import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { ContentChangeEventType } from "@/lib/content-change-events/content-change-events-contract";

/**
 * Outbox of content changes for outbound webhooks (HL-1165). Database triggers on
 * `repository_source_file_versions`, `project_translation_keys` and `project_translations` write
 * it, only while an enabled endpoint of the workspace subscribes to an event the change can
 * produce; the content change pump writes the progress events (`file.translated` and the rest).
 * See `drizzle/*_content_change_events_triggers.sql`.
 *
 * No foreign keys: a `string.deleted` event is written while its project or file may be going
 * away, and it must outlive them until dispatched. The pump drops events of deleted workspaces.
 */
export const contentChangeEvents = pgTable(
  "content_change_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    projectId: text("project_id").notNull(),
    type: text("type").$type<ContentChangeEventType>().notNull(),
    branchName: text("branch_name"),
    repositorySourceFileId: uuid("repository_source_file_id"),
    sourceFileVersionId: uuid("source_file_version_id"),
    targetLocale: text("target_locale"),
    /** The query that the comments of a `comment.added` event were written on. */
    queryId: uuid("query_id"),
    /** The IDs of the strings, translations, comments or queries. At most 100. */
    entityIds: uuid("entity_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /**
     * On translation, comment and query events, the string of each entry in `entityIds`, in order.
     * Empty for comments and queries that are not about a string.
     */
    translationKeyIds: uuid("translation_key_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    // Lease held by the pump working on this row; another tick may take it once it lapses.
    claimedUntil: timestamp("claimed_until", { withTimezone: true }),
    claimAttempts: integer("claim_attempts").notNull().default(0),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    // Set with dispatchedAt when fan-out is given up, so the row stays queryable until prune.
    abandonedAt: timestamp("abandoned_at", { withTimezone: true }),
    // Set once the progress checks of a dispatched string or translation event have run. A tick
    // checks a bounded number of scopes; events past it keep this null and wait for the next tick.
    progressCheckedAt: timestamp("progress_checked_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_content_change_events_pending")
      .on(table.occurredAt)
      .where(sql`${table.dispatchedAt} IS NULL`),
    index("idx_content_change_events_org_occurred_at").on(table.organizationId, table.occurredAt),
    index("idx_content_change_events_progress_pending")
      .on(table.occurredAt)
      .where(
        sql`${table.dispatchedAt} IS NOT NULL AND ${table.abandonedAt} IS NULL AND ${table.progressCheckedAt} IS NULL`,
      ),
  ],
);

/**
 * Whether a file or a project was last seen fully translated and fully approved in a locale, so
 * the pump sends `file.translated` and the rest once each time progress reaches 100%, not on
 * every change after. A project row has a null file.
 */
export const contentProgressStates = pgTable(
  "content_progress_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    projectId: text("project_id").notNull(),
    branchName: text("branch_name").notNull(),
    repositorySourceFileId: uuid("repository_source_file_id"),
    targetLocale: text("target_locale").notNull(),
    /** When the scope last reached 100% translated; null while it is below. */
    translatedAt: timestamp("translated_at", { withTimezone: true }),
    /** When the scope last reached 100% approved; null while it is below. */
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    // A project row has no file; `content-progress.ts` upserts on this same expression.
    uniqueIndex("uq_content_progress_states_scope").on(
      table.projectId,
      table.branchName,
      sql`coalesce(${table.repositorySourceFileId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      table.targetLocale,
    ),
    index("idx_content_progress_states_org").on(table.organizationId),
  ],
);
