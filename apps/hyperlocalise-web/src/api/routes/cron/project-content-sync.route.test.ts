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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { testClient } from "hono/testing";
import { createProjectContentSyncCronRoutes } from "./project-content-sync.route";

const { runDueProjectContentSyncsMock } = vi.hoisted(() => ({
  runDueProjectContentSyncsMock: vi.fn(async () => ({
    due: 1,
    started: 1,
    skipped: 0,
    failed: 0,
  })),
}));

vi.mock("@/lib/projects/content-sync/project-content-sync", () => ({
  runDueProjectContentSyncs: runDueProjectContentSyncsMock,
}));

vi.mock("@/lib/env", () => ({ env: { CRON_SECRET: "cron-secret" } }));

function createClient() {
  return testClient(
    createProjectContentSyncCronRoutes({ projectContentSyncQueue: { enqueue: vi.fn() } }),
  );
}

describe("project content sync cron route", () => {
  afterEach(() => {
    runDueProjectContentSyncsMock.mockClear();
  });

  it("runs due syncs when authorized", async () => {
    const client = createClient();
    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: { due: 1, started: 1, skipped: 0, failed: 0 },
    });
    expect(runDueProjectContentSyncsMock).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 25 }),
    );
  });
});
