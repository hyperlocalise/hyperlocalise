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
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { organizations, users } from "./organizations";
import { projects } from "./projects";

/**
 * Slow actions that a client starts and then polls. go-svc and the public API add rows, and
 * apps/operations-lambda works on them, all through internal/operations. The row is also the
 * outbox: one that is queued past `send_after` gets a new queue message. See
 * docs/adr/2026-12-27-operations-design.md.
 */
export const operations = pgTable(
  "operations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id").references(() => projects.id, {
      onDelete: "cascade",
      onUpdate: "cascade",
    }),
    /** What it does, such as `branch.merge`. */
    type: text("type").notNull(),
    status: text("status", { enum: ["queued", "running", "succeeded", "failed", "cancelled"] })
      .notNull()
      .default("queued"),
    /** What the worker needs. Never shown to clients. */
    params: jsonb("params").notNull(),
    result: jsonb("result"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    /** Whether starting it again can help. */
    errorRetryable: boolean("error_retryable"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    idempotencyKey: text("idempotency_key"),
    requestHash: text("request_hash"),
    /** How many times a worker started it. Only the latest try may finish it. */
    attempts: integer("attempts").notNull().default(0),
    /** When a queued row gets another message, unless a worker has started it by then. */
    sendAfter: timestamp("send_after", { withTimezone: true }).notNull(),
    /** A running worker keeps moving this. Once it has passed, the worker is dead. */
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("operations_idempotency_key")
      .on(table.organizationId, table.createdByUserId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index("idx_operations_queued")
      .on(table.sendAfter)
      .where(sql`${table.status} = 'queued'`),
    index("idx_operations_running")
      .on(table.leaseExpiresAt)
      .where(sql`${table.status} = 'running'`),
    index("idx_operations_completed")
      .on(table.completedAt)
      .where(sql`${table.completedAt} is not null`),
    index("idx_operations_project").on(table.projectId),
    check(
      "operations_status_check",
      sql`${table.status} in ('queued', 'running', 'succeeded', 'failed', 'cancelled')`,
    ),
    check(
      "operations_completed_check",
      sql`(${table.completedAt} is not null) = (${table.status} in ('succeeded', 'failed', 'cancelled'))`,
    ),
  ],
);
