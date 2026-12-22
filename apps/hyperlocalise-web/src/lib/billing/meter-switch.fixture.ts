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
import { inArray, sql } from "drizzle-orm";

import { db, schema, type DatabaseTransaction } from "@/lib/database/client";

class Rollback extends Error {}

/** The switch is shared by every test, so a change to it is always rolled back. */
export async function rolledBack(run: (tx: DatabaseTransaction) => Promise<void>) {
  await db
    .transaction(async (tx) => {
      // Rows from other tests, left behind or written meanwhile, would block the switch.
      await tx.execute(sql`LOCK TABLE usage_outbox IN EXCLUSIVE MODE`);
      await tx
        .delete(schema.usageOutbox)
        .where(inArray(schema.usageOutbox.status, ["pending", "unknown", "failed"]));
      await run(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

export const turnUsageMeterSwitch = (
  tx: DatabaseTransaction,
  values: Partial<typeof schema.usageMeterSwitch.$inferInsert>,
) => tx.transaction((savepoint) => savepoint.update(schema.usageMeterSwitch).set(values));
