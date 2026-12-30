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
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { users } from "./organizations";

/**
 * The desktop app behind a WorkOS session. WorkOS only knows the browser the person signed in
 * with, so Iris says which computer it is on. A session without a row is a browser, or an Iris from
 * before this. go-svc reads and writes it (`apps/go-svc/user-sessions.go`).
 */
export const userSessionDevices = pgTable(
  "user_session_devices",
  {
    workosSessionId: text("workos_session_id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** What the computer calls itself. */
    deviceName: text("device_name").notNull(),
    /** Node's `process.platform`, such as `darwin`. */
    platform: text("platform").notNull(),
    /** Hash of a key only that Iris has. With it, Iris asks what to erase after its session ended. */
    eraseKeyHash: text("erase_key_hash").notNull(),
    /** Set when the person signed the device out and chose to erase its unsent changes. */
    eraseRequestedAt: timestamp("erase_requested_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("user_session_devices_erase_key_hash_key").on(table.eraseKeyHash),
    index("idx_user_session_devices_user_id").on(table.userId),
  ],
);
