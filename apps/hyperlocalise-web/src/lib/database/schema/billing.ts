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
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { organizations } from "./organizations";

/**
 * Tracks the last successful Autumn projection for workspace resource usage.
 * Local database counts remain the source of truth; this table prevents
 * best-effort Autumn delta syncs from double-applying across retries.
 */
export const workspaceResourceUsageSyncStates = pgTable(
  "workspace_resource_usage_sync_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    featureId: text("feature_id").notNull(),
    syncedUsage: integer("synced_usage").notNull().default(0),
    syncSequence: integer("sync_sequence").notNull().default(0),
    // Delta sent under idempotency key `sync_sequence + 1` by an attempt whose
    // outcome is unknown (timeout, 5xx). Autumn may have applied it, so the next
    // sync replays exactly this value under that key before sending more.
    pendingDelta: integer("pending_delta"),
    status: text("status").notNull().default("pending"),
    lastSyncError: text("last_sync_error"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("workspace_resource_usage_sync_states_org_feature_key").on(
      table.organizationId,
      table.featureId,
    ),
  ],
);

/**
 * Delivery states of a `usage_outbox` row. `unknown` means the outcome of a send was never seen
 * (for example a timeout), so it must be reconciled before it is sent again.
 */
export const USAGE_OUTBOX_STATUSES = ["pending", "sent", "unknown", "failed"] as const;

export type UsageOutboxStatus = (typeof USAGE_OUTBOX_STATUSES)[number];

/**
 * One row per unit of billable work, written in the same transaction as the work and delivered to
 * the billing service by a worker.
 *
 * No foreign keys: usage that has not been billed yet outlives the workspace it names.
 */
export const usageOutbox = pgTable(
  "usage_outbox",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Identifies the unit of work. Set where the work happens, so a retry reuses it. */
    operationKey: text("operation_key").notNull(),
    organizationId: uuid("organization_id").notNull(),
    /** The billing API's `RecordRequest` message as protojson. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: text("status").$type<UsageOutboxStatus>().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    /** What the workspace was charged. Null until the billing service answers. */
    amountUsd: numeric("amount_usd", { precision: 20, scale: 9 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("usage_outbox_operation_key_key").on(table.operationKey),
    index("idx_usage_outbox_status_created_at").on(table.status, table.createdAt),
    check(
      "usage_outbox_status_check",
      sql`${table.status} IN ('pending', 'sent', 'unknown', 'failed')`,
    ),
  ],
);

/** How AI usage is charged. See `usageMeterSwitch`. */
export const USAGE_METER_MODES = ["off", "shadow", "live"] as const;

export type UsageMeterMode = (typeof USAGE_METER_MODES)[number];

/**
 * The one switch that moves AI charges to the billing service. This app, go-svc and the Lambdas
 * read it for every charge, so they all change at the same moment:
 * - `off`: the old way only.
 * - `shadow`: records usage, and still charges the old way.
 * - `live`: records usage, and no longer charges the old way.
 *
 * Always exactly one row, so that two workspaces can never be in `shadow` and `live` at once: the
 * billing service cannot tell their records apart. Triggers in
 * `drizzle/0292_usage_meter_switch.sql` keep the row, and refuse a change between `shadow` and
 * `live` that would charge the wrong account.
 */
export const usageMeterSwitch = pgTable(
  "usage_meter_switch",
  {
    id: integer("id").primaryKey().default(1),
    mode: text("mode").$type<UsageMeterMode>().notNull().default("off"),
    /** The workspaces `mode` applies to; the others are `off`. Null means every workspace. */
    organizationIds: uuid("organization_ids").array(),
    /** The last mode that recorded usage, so the outbox can hold its rows. Set by a trigger. */
    lastRecordingMode: text("last_recording_mode").$type<Exclude<UsageMeterMode, "off">>(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("usage_meter_switch_one_row_check", sql`${table.id} = 1`),
    check("usage_meter_switch_mode_check", sql`${table.mode} IN ('off', 'shadow', 'live')`),
    check(
      "usage_meter_switch_last_recording_mode_check",
      sql`${table.lastRecordingMode} IN ('shadow', 'live')`,
    ),
  ],
);

/**
 * Priced usage lines. Append-only: triggers refuse UPDATE, DELETE and TRUNCATE, and a correction or
 * refund is a new line with negative amounts and its own operation key.
 *
 * Partitioned by month (UTC) on `created_at`, which Drizzle cannot express: see
 * `drizzle/0289_usage_outbox_and_work_ledger.sql` for the partitions, triggers and grants. The
 * `work-ledger-partitions` cron keeps the next 12 months created.
 *
 * PostgreSQL requires the partition column in every unique index, so `operation_key` is unique only
 * together with `created_at`. Writers must pass the time the work completed, never the current
 * time, so that writing the same unit of work twice conflicts.
 *
 * No foreign keys: a line outlives the rows it names, and `ON DELETE` actions would change it.
 */
export const workLedger = pgTable(
  "work_ledger",
  {
    id: uuid("id").defaultRandom().notNull(),
    operationKey: text("operation_key").notNull(),
    organizationId: uuid("organization_id").notNull(),
    projectId: text("project_id"),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    jobId: text("job_id"),
    interactionId: uuid("interaction_id"),
    actorUserId: uuid("actor_user_id"),
    apiKeyId: uuid("api_key_id"),
    lineItemId: text("line_item_id").notNull(),
    /** No precision, so PostgreSQL never rounds it. */
    quantity: numeric("quantity").notNull(),
    unit: text("unit").notNull(),
    modelId: text("model_id"),
    credentialSource: text("credential_source"),
    costUsd: numeric("cost_usd", { precision: 20, scale: 9 }).notNull(),
    costSource: text("cost_source").notNull(),
    priceVersion: text("price_version").notNull(),
    /** How much of `quantity` the plan's included amount covered. */
    includedQuantity: numeric("included_quantity").notNull().default("0"),
    /** What the workspace was charged. */
    amountUsd: numeric("amount_usd", { precision: 20, scale: 9 }).notNull(),
    /** The period a line covers, for usage measured over time. Null for a single event. */
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    /** When the work completed. No default on purpose: see the table comment. */
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id, table.createdAt] }),
    uniqueIndex("work_ledger_operation_key_created_at_key").on(table.operationKey, table.createdAt),
    index("idx_work_ledger_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_work_ledger_job_id")
      .on(table.jobId)
      .where(sql`${table.jobId} IS NOT NULL`),
    index("idx_work_ledger_interaction_id")
      .on(table.interactionId)
      .where(sql`${table.interactionId} IS NOT NULL`),
    check(
      "work_ledger_period_check",
      sql`(${table.periodStart} IS NULL AND ${table.periodEnd} IS NULL) OR (${table.periodStart} IS NOT NULL AND ${table.periodEnd} IS NOT NULL AND ${table.periodStart} < ${table.periodEnd})`,
    ),
  ],
);
