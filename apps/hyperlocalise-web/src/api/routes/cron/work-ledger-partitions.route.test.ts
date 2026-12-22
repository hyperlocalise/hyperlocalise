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
import { testClient } from "hono/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createWorkLedgerPartitionsRoutes } from "./work-ledger-partitions.route";

const { ensureWorkLedgerPartitionsMock } = vi.hoisted(() => ({
  ensureWorkLedgerPartitionsMock: vi.fn(async () => ({ created: 1 })),
}));

vi.mock("@/lib/billing/work-ledger-partitions", () => ({
  ensureWorkLedgerPartitions: ensureWorkLedgerPartitionsMock,
}));

vi.mock("@/lib/env", () => ({
  env: { CRON_SECRET: "cron-secret" },
}));

describe("work ledger partitions cron route", () => {
  afterEach(() => {
    ensureWorkLedgerPartitionsMock.mockClear();
  });

  it("creates the missing partitions when authorized", async () => {
    const response = await testClient(createWorkLedgerPartitionsRoutes()).index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ results: { created: 1 } });
    expect(ensureWorkLedgerPartitionsMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a request without the cron secret", async () => {
    const response = await testClient(createWorkLedgerPartitionsRoutes()).index.$get();

    expect(response.status).toBe(401);
    expect(ensureWorkLedgerPartitionsMock).not.toHaveBeenCalled();
  });
});
