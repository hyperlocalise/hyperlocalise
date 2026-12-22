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

import { inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { db, schema, type DatabaseTransaction } from "@/lib/database/client";

import { readUsageMeterMode } from "./meter-switch";

class Rollback extends Error {}

/** The switch is shared by every test, so a change to it is always rolled back. */
async function rolledBack(run: (tx: DatabaseTransaction) => Promise<void>) {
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

const turn = (
  tx: DatabaseTransaction,
  values: Partial<typeof schema.usageMeterSwitch.$inferInsert>,
) => tx.transaction((savepoint) => savepoint.update(schema.usageMeterSwitch).set(values));

const refusal = async (change: Promise<unknown>) =>
  change.then(
    () => null,
    (error: { cause?: Error }) => error.cause?.message ?? "",
  );

describe("usage meter switch", () => {
  it("is off for everyone at first", async () => {
    await expect(readUsageMeterMode(db, randomUUID())).resolves.toBe("off");
  });

  it("applies to the listed workspaces, or to all of them", async () => {
    await rolledBack(async (tx) => {
      const [first, second] = [randomUUID(), randomUUID()];
      await turn(tx, { mode: "live", organizationIds: [first] });
      expect(await readUsageMeterMode(tx, first)).toBe("live");
      expect(await readUsageMeterMode(tx, second)).toBe("off");

      await turn(tx, { organizationIds: null });
      expect(await readUsageMeterMode(tx, second)).toBe("live");

      await turn(tx, { mode: "off" });
      expect(await readUsageMeterMode(tx, first)).toBe("off");
    });
  });

  it("goes from shadow to live only once the shadow records are delivered", async () => {
    await rolledBack(async (tx) => {
      await turn(tx, { mode: "shadow" });
      await tx.insert(schema.usageOutbox).values({
        operationKey: `test:${randomUUID()}`,
        organizationId: randomUUID(),
        payload: {},
      });
      expect(await refusal(turn(tx, { mode: "live" }))).toContain("directly");

      await turn(tx, { mode: "off" });
      expect(await refusal(turn(tx, { mode: "live" }))).toContain("1 undelivered rows");
      // Back to the same mode is always fine.
      await turn(tx, { mode: "shadow" });
      await turn(tx, { mode: "off" });

      await tx
        .update(schema.usageOutbox)
        .set({ status: "sent" })
        .where(inArray(schema.usageOutbox.status, ["pending"]));
      await turn(tx, { mode: "live" });
      expect(await readUsageMeterMode(tx, randomUUID())).toBe("live");
    });
  });

  it("always has one row", async () => {
    await rolledBack(async (tx) => {
      const attempt = (run: (savepoint: DatabaseTransaction) => Promise<unknown>) =>
        refusal(tx.transaction(run));
      expect(await attempt((sp) => sp.insert(schema.usageMeterSwitch).values({ id: 2 }))).toContain(
        "one_row_check",
      );
      expect(await attempt((sp) => sp.delete(schema.usageMeterSwitch))).toContain("DELETE refused");
      expect(await attempt((sp) => sp.execute(sql`TRUNCATE usage_meter_switch`))).toContain(
        "TRUNCATE refused",
      );
    });
  });
});
