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
import "dotenv/config";

import { afterAll, beforeAll, describe, it } from "vite-plus/test";

import { syncWorkosIdentity, type WorkosSyncResult } from "@/api/auth/workos-sync";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db } from "@/lib/database/client";

/**
 * Times the account check every signed-in request makes, for an account that has not changed.
 * Needs the migrated local PostgreSQL:
 *
 *   vp test bench src/api/auth/workos-sync.bench.ts
 *
 * To compare with an older version, check out only `workos-sync.ts` from it and run this again.
 */
const LOCK_HELD_MS = 50;

const { createWorkosIdentity, cleanup } = createAuthTestFixture();
const identity = createWorkosIdentity();
let account: WorkosSyncResult;

beforeAll(async () => {
  account = await syncWorkosIdentity(db, identity);
});

afterAll(cleanup);

/**
 * Holds a row lock as another request's open transaction would: for `LOCK_HELD_MS`, or until the
 * check is done if it does not wait.
 */
function whileLocked(lock: () => [query: string, id: string]) {
  let release: () => Promise<void>;
  return {
    beforeEach: async () => {
      const client = await db.$client.connect();
      let released: Promise<void> | undefined;
      // A connection that fails to roll back is dropped, which ends its transaction too.
      const rollback = () =>
        (released ??= client.query("rollback").then(
          () => client.release(),
          (error: Error) => client.release(error),
        ));
      try {
        await client.query("begin");
        const [query, id] = lock();
        await client.query(query, [id]);
      } catch (error) {
        await rollback();
        throw error;
      }
      const timer = setTimeout(rollback, LOCK_HELD_MS);
      release = () => {
        clearTimeout(timer);
        return rollback();
      };
    },
    afterEach: () => release(),
  };
}

describe("the account check, nothing changed", () => {
  it("runs", { timeout: 120_000 }, async ({ bench }) => {
    const check = async () => {
      await syncWorkosIdentity(db, identity);
    };
    await bench.compare(
      bench("no other request", check),
      bench(
        `a ${LOCK_HELD_MS} ms transaction has added a row to the workspace`,
        whileLocked(() => [
          "select 1 from organizations where id = $1 for key share",
          account.organization.id,
        ]),
        check,
      ),
      bench(
        `a ${LOCK_HELD_MS} ms transaction has saved the same user`,
        whileLocked(() => ["select 1 from users where id = $1 for no key update", account.user.id]),
        check,
      ),
    );
  });
});
