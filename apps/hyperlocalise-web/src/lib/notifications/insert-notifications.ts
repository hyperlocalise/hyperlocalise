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
import { schema, type DatabaseClient } from "@/lib/database/client";

/** Rows in one statement, far below the 65,535 parameters Postgres takes. */
const INSERT_BATCH_SIZE = 500;

/** Adds the notifications that do not exist yet, in groups. Returns the ids of the new ones. */
export async function insertNotifications(
  database: DatabaseClient,
  rows: (typeof schema.issueNotifications.$inferInsert)[],
): Promise<string[]> {
  const notifications = schema.issueNotifications;
  const ids: string[] = [];
  for (let index = 0; index < rows.length; index += INSERT_BATCH_SIZE) {
    const inserted = await database
      .insert(notifications)
      .values(rows.slice(index, index + INSERT_BATCH_SIZE))
      .onConflictDoNothing({ target: [notifications.recipientUserId, notifications.dedupeKey] })
      .returning({ id: notifications.id });
    ids.push(...inserted.map(({ id }) => id));
  }
  return ids;
}
