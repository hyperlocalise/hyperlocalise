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
import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import {
  ensureWorkLedgerPartitions,
  WORK_LEDGER_PARTITION_MONTHS_AHEAD,
} from "@/lib/billing/work-ledger-partitions";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";

const CHECK_VIOLATION = "23514";
const INSUFFICIENT_PRIVILEGE = "42501";
const RAISED_EXCEPTION = "P0001";
const UNIQUE_VIOLATION = "23505";

class Rollback extends Error {}

/** Runs `run` in a transaction that is always rolled back: ledger lines cannot be deleted. */
async function rolledBack(run: (tx: DatabaseTransaction) => Promise<void>) {
  await db
    .transaction(async (tx) => {
      await run(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

/** Runs `run` in a savepoint and returns the PostgreSQL error code it fails with. */
async function errorCode(
  tx: DatabaseTransaction,
  run: (savepoint: DatabaseTransaction) => Promise<unknown>,
) {
  try {
    await tx.transaction(async (savepoint) => {
      await run(savepoint);
    });
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code;
  }
  return null;
}

function ledgerLine(overrides: Partial<typeof schema.workLedger.$inferInsert> = {}) {
  return {
    operationKey: `test:${randomUUID()}`,
    organizationId: randomUUID(),
    lineItemId: "test.item",
    quantity: "1",
    unit: "token",
    costUsd: "0",
    costSource: "test",
    priceVersion: "test",
    amountUsd: "0",
    createdAt: new Date(),
    ...overrides,
  };
}

function outboxRow(overrides: Partial<typeof schema.usageOutbox.$inferInsert> = {}) {
  return {
    operationKey: `test:${randomUUID()}`,
    organizationId: randomUUID(),
    payload: { quantity: "1" },
    ...overrides,
  };
}

async function partitionOf(tx: DatabaseTransaction, operationKey: string) {
  const result = await tx.execute<{ partition: string }>(
    sql`SELECT tableoid::regclass::text AS partition FROM work_ledger WHERE operation_key = ${operationKey}`,
  );
  return result.rows[0]?.partition;
}

describe("usage_outbox", () => {
  it("starts pending and refuses a second row for the same operation", async () => {
    await rolledBack(async (tx) => {
      const row = outboxRow();
      const [saved] = await tx.insert(schema.usageOutbox).values(row).returning();
      expect(saved).toMatchObject({ status: "pending", attempts: 0, amountUsd: null });

      const duplicate = await errorCode(tx, (sp) => sp.insert(schema.usageOutbox).values(row));
      expect(duplicate).toBe(UNIQUE_VIOLATION);
    });
  });

  it("refuses an unknown status", async () => {
    await rolledBack(async (tx) => {
      const code = await errorCode(tx, (sp) =>
        sp.insert(schema.usageOutbox).values(outboxRow({ status: "done" as "sent" })),
      );
      expect(code).toBe(CHECK_VIOLATION);
    });
  });
});

describe("work_ledger", () => {
  it("keeps quantities exact and accepts negative corrections", async () => {
    await rolledBack(async (tx) => {
      const quantity = "0.123456789012345678";
      const [line] = await tx
        .insert(schema.workLedger)
        .values(ledgerLine({ quantity }))
        .returning();
      expect(line?.quantity).toBe(quantity);

      const [correction] = await tx
        .insert(schema.workLedger)
        .values(ledgerLine({ quantity: `-${quantity}`, amountUsd: "-1.5" }))
        .returning();
      expect(Number(correction?.amountUsd)).toBe(-1.5);
    });
  });

  it("refuses the same unit of work twice", async () => {
    await rolledBack(async (tx) => {
      const line = ledgerLine();
      await tx.insert(schema.workLedger).values(line);
      const code = await errorCode(tx, (sp) => sp.insert(schema.workLedger).values(line));
      expect(code).toBe(UNIQUE_VIOLATION);
    });
  });

  it("refuses update, delete and truncate, also on a partition", async () => {
    await rolledBack(async (tx) => {
      const line = ledgerLine();
      await tx.insert(schema.workLedger).values(line);
      const partition = sql.identifier((await partitionOf(tx, line.operationKey)) ?? "");
      const ofLine = eq(schema.workLedger.operationKey, line.operationKey);

      const changes: Array<(sp: DatabaseTransaction) => Promise<unknown>> = [
        (sp) => sp.update(schema.workLedger).set({ amountUsd: "9" }).where(ofLine),
        (sp) => sp.delete(schema.workLedger).where(ofLine),
        (sp) => sp.execute(sql`TRUNCATE work_ledger`),
        (sp) => sp.execute(sql`UPDATE ${partition} SET amount_usd = 9`),
        (sp) => sp.execute(sql`DELETE FROM ${partition}`),
        (sp) => sp.execute(sql`TRUNCATE ${partition}`),
        (sp) => sp.execute(sql`TRUNCATE work_ledger_default`),
      ];
      for (const change of changes) {
        // A superuser reaches the trigger; an ordinary owner already lacks the privilege.
        expect([RAISED_EXCEPTION, INSUFFICIENT_PRIVILEGE]).toContain(await errorCode(tx, change));
      }
    });
  });

  it("stores a line in its UTC month, and out-of-range lines in the default partition", async () => {
    await rolledBack(async (tx) => {
      await tx.execute(sql`SET LOCAL TIME ZONE 'Australia/Sydney'`);
      const now = new Date();
      const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
      const monthName = (date: Date) =>
        `work_ledger_${date.toISOString().slice(0, 7).replace("-", "_")}`;

      const last = ledgerLine({ createdAt: new Date(nextMonth.getTime() - 1) });
      const first = ledgerLine({ createdAt: nextMonth });
      const old = ledgerLine({ createdAt: new Date("2020-01-01T00:00:00Z") });
      await tx.insert(schema.workLedger).values([last, first, old]);

      expect(await partitionOf(tx, last.operationKey)).toBe(monthName(now));
      expect(await partitionOf(tx, first.operationKey)).toBe(monthName(nextMonth));
      expect(await partitionOf(tx, old.operationKey)).toBe("work_ledger_default");
    });
  });
});

describe("ensureWorkLedgerPartitions", () => {
  it("recreates a missing month, protected like the others, and then does nothing", async () => {
    await rolledBack(async (tx) => {
      await ensureWorkLedgerPartitions(tx);
      const now = new Date();
      const lastMonth = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + WORK_LEDGER_PARTITION_MONTHS_AHEAD, 1),
      );
      const name = sql.identifier(
        `work_ledger_${lastMonth.toISOString().slice(0, 7).replace("-", "_")}`,
      );
      await tx.execute(sql`DROP TABLE ${name}`);

      await expect(ensureWorkLedgerPartitions(tx)).resolves.toEqual({ created: 1 });
      await expect(ensureWorkLedgerPartitions(tx)).resolves.toEqual({ created: 0 });
      expect([RAISED_EXCEPTION, INSUFFICIENT_PRIVILEGE]).toContain(
        await errorCode(tx, (sp) => sp.execute(sql`TRUNCATE ${name}`)),
      );
    });
  });

  it("runs as an app role that writes data but owns no tables, and not as one that only reads", async () => {
    await rolledBack(async (tx) => {
      await ensureWorkLedgerPartitions(tx);
      const now = new Date();
      const lastMonth = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + WORK_LEDGER_PARTITION_MONTHS_AHEAD, 1),
      );
      const partition = `work_ledger_${lastMonth.toISOString().slice(0, 7).replace("-", "_")}`;
      await tx.execute(sql`DROP TABLE ${sql.identifier(partition)}`);
      const suffix = randomUUID().slice(0, 8);
      const reader = sql.identifier(`test_reader_${suffix}`);
      const writer = sql.identifier(`test_writer_${suffix}`);
      await tx.execute(sql`CREATE ROLE ${reader} IN ROLE pg_read_all_data`);
      await tx.execute(sql`CREATE ROLE ${writer} IN ROLE pg_read_all_data, pg_write_all_data`);

      await tx.execute(sql`SET LOCAL ROLE ${reader}`);
      expect(await errorCode(tx, (sp) => ensureWorkLedgerPartitions(sp))).toBe(
        INSUFFICIENT_PRIVILEGE,
      );

      await tx.execute(sql`SET LOCAL ROLE ${writer}`);
      await expect(ensureWorkLedgerPartitions(tx)).resolves.toEqual({ created: 1 });
      // The new partition belongs to the owner, so the app role still cannot change the table.
      expect(await errorCode(tx, (sp) => sp.execute(sql`DROP TABLE work_ledger`))).toBe(
        INSUFFICIENT_PRIVILEGE,
      );
    });
  });
});

describe("billing_svc role", () => {
  it("writes ledger lines and delivery state, and nothing else", async () => {
    await rolledBack(async (tx) => {
      const row = outboxRow();
      await tx.insert(schema.usageOutbox).values(row);
      await tx.execute(sql`SET LOCAL ROLE billing_svc`);

      const key = row.operationKey;
      const line = ledgerLine();
      const allowed: Array<(sp: DatabaseTransaction) => Promise<unknown>> = [
        (sp) => sp.insert(schema.workLedger).values(line).onConflictDoNothing(),
        (sp) =>
          sp
            .update(schema.usageOutbox)
            .set({ status: "sent", attempts: 1, amountUsd: "0.5" })
            .where(eq(schema.usageOutbox.operationKey, key)),
      ];
      for (const run of allowed) {
        expect(await errorCode(tx, run)).toBeNull();
      }

      const refused: Array<(sp: DatabaseTransaction) => Promise<unknown>> = [
        (sp) =>
          sp.execute(sql`UPDATE usage_outbox SET payload = '{}' WHERE operation_key = ${key}`),
        (sp) => sp.insert(schema.usageOutbox).values(outboxRow()),
        (sp) => sp.execute(sql`DELETE FROM usage_outbox WHERE operation_key = ${key}`),
        (sp) => sp.execute(sql`UPDATE work_ledger SET amount_usd = 0`),
        (sp) => sp.execute(sql`DELETE FROM work_ledger`),
        (sp) => sp.execute(sql`SELECT 1 FROM organizations`),
        (sp) => ensureWorkLedgerPartitions(sp),
      ];
      for (const run of refused) {
        expect(await errorCode(tx, run)).toBe(INSUFFICIENT_PRIVILEGE);
      }
    });
  });
});
