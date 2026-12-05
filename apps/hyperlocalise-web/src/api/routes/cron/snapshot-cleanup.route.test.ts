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
import { createSnapshotCleanupRoutes } from "./snapshot-cleanup.route";

const { runSnapshotCleanupMock } = vi.hoisted(() => ({
  runSnapshotCleanupMock: vi.fn(async () => ({
    scanned: 3,
    expired: 2,
    deleted: 2,
    failed: 0,
    skippedYoung: 1,
    skippedDeleted: 0,
    deletedBytes: 2048,
  })),
}));

vi.mock("@/lib/agent-runtime/workspaces/snapshot-cleanup", () => ({
  runSnapshotCleanup: runSnapshotCleanupMock,
}));

vi.mock("@/lib/env", () => ({
  env: {
    CRON_SECRET: "cron-secret",
    SNAPSHOT_CLEANUP_MAX_PER_TICK: 50,
  },
}));

function createClient() {
  return testClient(createSnapshotCleanupRoutes());
}

describe("snapshot cleanup cron route", () => {
  afterEach(() => {
    runSnapshotCleanupMock.mockClear();
  });

  it("runs snapshot cleanup when authorized", async () => {
    const client = createClient();

    const response = await client.index.$get(
      {},
      {
        headers: {
          authorization: "Bearer cron-secret",
        },
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: {
        scanned: 3,
        expired: 2,
        deleted: 2,
        failed: 0,
        skippedYoung: 1,
        skippedDeleted: 0,
        deletedBytes: 2048,
      },
    });
    expect(runSnapshotCleanupMock).toHaveBeenCalledTimes(1);
    expect(runSnapshotCleanupMock).toHaveBeenCalledWith({ limit: 50 });
  });
});
