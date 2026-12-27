import "server-only";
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
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { hideValuesInQueryErrors } from "@/lib/database/hide-query-values";
import { env } from "@/lib/env";
import * as schema from "@/lib/database/schema";

// One Fluid instance serves many requests at once, all sharing this pool. Fail fast when
// it is exhausted instead of queueing forever (node-postgres waits indefinitely by
// default), and drop idle sockets before a suspended instance can leave them stale.
const POOL_MAX_CONNECTIONS = 10;
const POOL_CONNECTION_TIMEOUT_MS = 5_000;
const POOL_IDLE_TIMEOUT_MS = 5_000;

// PgBouncer when configured; node-postgres sends unnamed statements, which transaction
// pooling supports. Migrations (drizzle.config.ts) stay on the direct DATABASE_URL.
const connectionString = env.DATABASE_POOLER_URL ?? env.DATABASE_URL;

function createDatabase() {
  hideValuesInQueryErrors();

  const pool = new Pool({
    connectionString,
    max: POOL_MAX_CONNECTIONS,
    connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: POOL_IDLE_TIMEOUT_MS,
  });

  // The pool listens for errors only on idle connections. Without a listener, a connection that
  // drops while a transaction holds it crashes the process instead of only failing its next query,
  // which is what reports the error to the caller.
  pool.on("connect", (client) => {
    client.on("error", () => undefined);
  });

  // Lets Vercel close idle connections before it suspends the instance. A no-op elsewhere.
  attachDatabasePool(pool);

  return drizzle(pool, { schema });
}

const globalForDb = globalThis as unknown as {
  db: ReturnType<typeof createDatabase> | undefined;
  dbConnectionString: string | undefined;
};

// Reuse the cached client only for the same connection string. Test files share globals
// (`isolate: false`) and some mock `@/lib/env` with another URL; a client cached under that
// URL must not reach a later file.
const db =
  globalForDb.db && globalForDb.dbConnectionString === connectionString
    ? globalForDb.db
    : createDatabase();

if (process.env.NODE_ENV !== "production") {
  globalForDb.db = db;
  globalForDb.dbConnectionString = connectionString;
}

export async function isDatabaseHealthy(): Promise<boolean> {
  try {
    await db.$client.query("select 1");
    return true;
  } catch {
    return false;
  }
}

export type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type DatabaseClient = typeof db | DatabaseTransaction;

export { db, schema };
