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
/**
 * The pooler, docker/pgbouncer-e2e: the app and the worker Lambdas query through it, so the other
 * flows fail on a query that transaction pooling breaks. Without this test, a service that connects to
 * Postgres directly would go unnoticed.
 */
import { Client } from "pg";
import { describe, expect, it, vi } from "vite-plus/test";

import { e2eUrl } from "../constants";
import { PUBLIC_API_URL } from "../helpers/public-api";
import { invokeFunction } from "../helpers/worker-lambdas";

/** The console of PgBouncer, published on the host. */
const POOLER_CONSOLE_URL =
  process.env.E2E_POOLER_CONSOLE_URL ??
  "postgresql://hyperlocalise:hyperlocalise@localhost:56432/pgbouncer";
const GO_SVC_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

/** The names in the pooler addresses of docker-compose.e2e.yml. */
const SERVICES = ["go-svc", "public-api", "web", "worker"];

/** The services that are connected to the pooler now, by the name each one gives. */
async function pooledServices() {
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

describe("connection pooler", () => {
  it("carries the queries of the app and the workers", async () => {
    // Each of these uses the database. The web app closes an idle connection after 5 seconds, so they
    // come again on every try.
    await vi.waitFor(
      async () => {
        await Promise.all([
          fetch(e2eUrl("/api/health")),
          fetch(new URL("/health", GO_SVC_URL)),
          fetch(new URL("/v1/me", PUBLIC_API_URL), { headers: { "x-api-key": "hl_unknown" } }),
          invokeFunction("activity-log", { Records: [] }),
        ]);
        expect([...(await pooledServices())]).toEqual(expect.arrayContaining(SERVICES));
      },
      { timeout: 30_000, interval: 1_000 },
    );
  });
});
