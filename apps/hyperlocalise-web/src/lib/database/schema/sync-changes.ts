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
  bigint,
  boolean,
  check,
  customType,
  index,
  pgTable,
  primaryKey,
  unique,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/** A Postgres `xid8` transaction id, read as a decimal string. */
export const xid8 = customType<{ data: string; driverData: string }>({
  dataType() {
    return "xid8";
  },
});

/** Entity kinds a `sync_changes` row can name. `reset` is a marker: re-snapshot the scope. */
export const SYNC_CHANGE_ENTITY_KINDS = [
  "translation",
  "translation_key",
  "translation_comment",
  "segment_lock",
  "query",
  "query_reply",
  "glossary_concept",
  "dictionary",
  "reset",
] as const;

export type SyncChangeEntityKind = (typeof SYNC_CHANGE_ENTITY_KINDS)[number];

/** Who made a change: a person, an AI agent or translation job, or a system write. */
export const SYNC_CHANGE_ACTOR_KINDS = ["user", "agent", "system"] as const;

export type SyncChangeActorKind = (typeof SYNC_CHANGE_ACTOR_KINDS)[number];

/**
 * The Harmonia change log (HL-1098). Database triggers on the editor's tables write it, so go-svc,
 * the web app and the public API all feed it without code changes. Queries, their replies, glossary
 * concepts and dictionaries have no trigger: their writers log them with `internal/querylog`,
 * `internal/languagelog`, `query-changes.ts` or `language-changes.ts`, and nothing else may insert
 * rows. See `drizzle/0241_sync_changes_triggers.sql` for the triggers and the reader contract.
 *
 * No foreign keys: a tombstone or a reset marker outlives the rows it names.
 */
export const syncChanges = pgTable(
  "sync_changes",
  {
    seq: bigint("seq", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    /** The writing top-level transaction. The snapshot cursor reader filters on it. */
    txid: xid8("txid")
      .notNull()
      .default(sql`pg_current_xact_id()`),
    organizationId: uuid("organization_id").notNull(),
    /** Null on a change with a topic, and on a reset marker for a whole organization. */
    projectId: text("project_id"),
    /** What a change outside any project belongs to, for example `glossary:<id>`. Else null. */
    topic: text("topic"),
    /** Null when unknown: segment locks, and translation tombstones whose key is already gone. */
    branchName: text("branch_name"),
    entityKind: text("entity_kind").$type<SyncChangeEntityKind>().notNull(),
    /**
     * The entities a reset marker covers: `editor`, `queries` or `language`. The triggers do not
     * name it: they log the editor's rows only. It means nothing on other rows, and a `deleted`
     * marker covers everything.
     */
    resetFamily: text("reset_family").notNull().default("editor"),
    /**
     * The files a reset marker of the editor's rows covers, and the languages. Null means any. The
     * triggers fill them in, so that a bulk write leaves the editors of other files alone.
     */
    resetFileIds: uuid("reset_file_ids").array(),
    resetLocales: text("reset_locales").array(),
    /** Null only on a reset marker. */
    entityId: uuid("entity_id"),
    /** The key a translation, comment or key change belongs to, so clients route tombstones. */
    translationKeyId: uuid("translation_key_id"),
    targetLocale: text("target_locale"),
    /** The row's version after the change; a tombstone carries the deleted version + 1. */
    version: bigint("version", { mode: "number" }),
    deleted: boolean("deleted").notNull().default(false),
    /** The mutation that caused the change, from `SET LOCAL sync.operation_id`; null otherwise. */
    operationId: text("operation_id"),
    /**
     * Who made the change, from `SET LOCAL sync.actor_kind` (`user`, `agent` or `system`); null
     * when the writer did not say. The column default reads the setting, so the triggers need no
     * change. See `docs/contributing/synced-table-writers.mdx`.
     */
    actorKind: text("actor_kind")
      .$type<SyncChangeActorKind>()
      .default(sql`nullif(current_setting('sync.actor_kind', true), '')`),
    /** The person behind the change, from `SET LOCAL sync.actor_user_id`; null for none. */
    actorUserId: uuid("actor_user_id").default(
      sql`nullif(current_setting('sync.actor_user_id', true), '')::uuid`,
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    // The snapshot cursor reader: one project's changes after a transaction id, in seq order.
    index("idx_sync_changes_project_txid").on(table.projectId, table.txid, table.seq),
    // Organization-wide reset markers and changes with a topic, which carry no project.
    index("idx_sync_changes_org_reset")
      .on(table.organizationId, table.txid, table.seq)
      .where(sql`${table.projectId} IS NULL`),
    // Not used by retention, which walks the primary key: see migration 0343.
    index("idx_sync_changes_created_at").using("brin", table.createdAt),
    check(
      "sync_changes_entity_kind_check",
      sql`${table.entityKind} IN ('translation', 'translation_key', 'translation_comment', 'segment_lock', 'query', 'query_reply', 'glossary_concept', 'dictionary', 'reset')`,
    ),
    check(
      "sync_changes_reset_shape_check",
      sql`(${table.entityKind} = 'reset') = (${table.entityId} IS NULL)`,
    ),
    check(
      "sync_changes_actor_kind_check",
      sql`${table.actorKind} IS NULL OR ${table.actorKind} IN ('user', 'agent', 'system')`,
    ),
    check(
      "sync_changes_project_check",
      sql`${table.projectId} IS NOT NULL OR ${table.topic} IS NOT NULL OR ${table.entityKind} = 'reset'`,
    ),
  ],
);

/**
 * One row: how far retention has pruned `sync_changes`. A cursor whose snapshot xmin is at or
 * below `prunedThroughTxid` may have lost changes, so its client must re-snapshot.
 */
export const syncChangesRetention = pgTable("sync_changes_retention", {
  id: boolean("id").primaryKey().default(true),
  prunedThroughTxid: xid8("pruned_through_txid"),
  prunedAt: timestamp("pruned_at", { withTimezone: true }),
});

// Serialize pushes from a user's device across connections and transports.
export const syncClients = pgTable(
  "sync_clients",
  {
    userId: uuid("user_id").notNull(),
    clientId: text("client_id").notNull(),
    lastCounter: bigint("last_counter", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
  },
  (t) => [primaryKey({ columns: [t.userId, t.clientId] })],
);

// A high-water mark alone cannot reproduce earlier outcomes after a lost response.
export const syncMutationResults = pgTable(
  "sync_mutation_results",
  {
    userId: uuid("user_id").notNull(),
    clientId: text("client_id").notNull(),
    counter: bigint("counter", { mode: "bigint" }).notNull(),
    mutationId: text("mutation_id").notNull(),
    result: text("result").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.clientId, t.counter] }),
    unique().on(t.userId, t.clientId, t.mutationId),
  ],
);
