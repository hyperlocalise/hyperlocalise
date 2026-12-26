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
import { Client } from "pg";

/** The console of PgBouncer, published on the host. */
const POOLER_CONSOLE_URL =
  process.env.E2E_POOLER_CONSOLE_URL ??
  "postgresql://hyperlocalise:hyperlocalise@localhost:56432/pgbouncer";

/** The services that are connected to the pooler now, by the name each one gives. */
export async function pooledServices() {
  const client = new Client({ connectionString: POOLER_CONSOLE_URL });
  await client.connect();
  try {
    const { rows } = await client.query<{ database: string; application_name: string }>(
      "SHOW CLIENTS",
    );
    return new Set(
      rows.filter((row) => row.database === "hyperlocalise").map((row) => row.application_name),
    );
  } finally {
    await client.end();
  }
}
