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
import { rolledBack, turnUsageMeterSwitch } from "./meter-switch.fixture";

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
      await turnUsageMeterSwitch(tx, { mode: "live", organizationIds: [first] });
      expect(await readUsageMeterMode(tx, first)).toBe("live");
      expect(await readUsageMeterMode(tx, second)).toBe("off");

      await turnUsageMeterSwitch(tx, { organizationIds: null });
      expect(await readUsageMeterMode(tx, second)).toBe("live");

      await turnUsageMeterSwitch(tx, { mode: "off" });
      expect(await readUsageMeterMode(tx, first)).toBe("off");
    });
  });

  it("goes from shadow to live only once the shadow records are delivered", async () => {
    await rolledBack(async (tx) => {
      await turnUsageMeterSwitch(tx, { mode: "shadow" });
      await tx.insert(schema.usageOutbox).values({
        operationKey: `test:${randomUUID()}`,
        organizationId: randomUUID(),
        payload: {},
      });
      expect(await refusal(turnUsageMeterSwitch(tx, { mode: "live" }))).toContain("directly");

      await turnUsageMeterSwitch(tx, { mode: "off" });
      expect(await refusal(turnUsageMeterSwitch(tx, { mode: "live" }))).toContain(
        "1 undelivered rows",
      );
      // Back to the same mode is always fine.
      await turnUsageMeterSwitch(tx, { mode: "shadow" });
      await turnUsageMeterSwitch(tx, { mode: "off" });

      await tx
        .update(schema.usageOutbox)
        .set({ status: "sent" })
        .where(inArray(schema.usageOutbox.status, ["pending"]));
      await turnUsageMeterSwitch(tx, { mode: "live" });
      expect(await readUsageMeterMode(tx, randomUUID())).toBe("live");
    });
  });

  it("cannot change while a charge that read it is still being saved", async () => {
    await db.transaction(async (charge) => {
      await readUsageMeterMode(charge, randomUUID());

      const change = db.transaction(async (operator) => {
        await operator.execute(sql`SET LOCAL lock_timeout = '200ms'`);
        await operator.update(schema.usageMeterSwitch).set({ mode: "off" });
      });
      expect(await refusal(change)).toContain("lock timeout");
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
