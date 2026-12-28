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
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { workspaceAutomations } from "./agents";
import { organizations } from "./organizations";

/** The page in Notion that holds a translation. */
export type NotionPushRecord = {
  pageId: string;
  url: string;
  /** Hash of the translation that was written last. Missing while the page is still empty. */
  sent?: string;
  /** Hash of the page as Notion had it after that, to notice edits made there. */
  seen?: string;
  /** Hash of everything but the texts that were written, such as icons, colors and pictures. */
  frame?: string;
  /** The texts of a row that were written. One that its source no longer has is cleared. */
  columns?: string[];
  /** Set while a push writes. The page was last edited by that push if it was edited before then. */
  unfinishedUntil?: string;
};

/** A page or database that a run had no time for. */
export type NotionPendingImport = {
  kind: "page" | "database";
  id: string;
  title: string;
  /** Title of the database that the page is a row of. */
  databaseTitle?: string;
  /** Where to go on in the rows of a database. */
  cursor?: string;
};

/** A Notion page that an automation imported, the file it is in, and its translated pages. */
export const notionPageSyncStates = pgTable(
  "notion_page_sync_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => workspaceAutomations.id, { onDelete: "cascade" }),
    pageId: text("page_id").notNull(),
    /** Set for a row of a database. */
    dataSourceId: text("data_source_id"),
    sourcePath: text("source_path").notNull(),
    sourceHash: text("source_hash").notNull(),
    /** When the page was last edited in Notion, as Notion wrote it at the last import. */
    remoteEditedAt: text("remote_edited_at").notNull(),
    lastImportedAt: timestamp("last_imported_at", { withTimezone: true }),
    lastPushedAt: timestamp("last_pushed_at", { withTimezone: true }),
    /** When a push last went through all languages of the page, also if it had nothing to write. */
    lastPushRunAt: timestamp("last_push_run_at", { withTimezone: true }),
    /** Set while a push works on the page, so that another one doesn't make its pages twice. */
    pushClaimedUntil: timestamp("push_claimed_until", { withTimezone: true }),
    /** Keyed by project locale. */
    pushRecords: jsonb("push_records")
      .$type<Record<string, NotionPushRecord>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("notion_page_sync_states_automation_page_key").on(table.automationId, table.pageId),
    index("idx_notion_page_sync_states_org").on(table.organizationId),
  ],
);

/** Where the next import of an automation goes on, when the last one had to stop early. */
export const notionImportProgress = pgTable("notion_import_progress", {
  automationId: uuid("automation_id")
    .primaryKey()
    .references(() => workspaceAutomations.id, { onDelete: "cascade" }),
  /** Hash of what the automation imports. After a change, the import starts from the beginning. */
  scope: text("scope").notNull(),
  pending: jsonb("pending").$type<NotionPendingImport[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date()),
});
