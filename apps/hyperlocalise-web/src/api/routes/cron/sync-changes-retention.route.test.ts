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

import { createSyncChangesRetentionRoutes } from "./sync-changes-retention.route";

const { pruneSyncChangesMock, compactTranslationProgressMarksMock } = vi.hoisted(() => ({
  compactTranslationProgressMarksMock: vi.fn(async () => ({ deleted: 3 })),
  pruneSyncChangesMock: vi.fn(async () => ({ deleted: 12, batches: 1 })),
}));

vi.mock("@/lib/sync/sync-changes-retention", () => ({
  pruneSyncChanges: pruneSyncChangesMock,
}));

vi.mock("@/lib/sync/translation-progress-marks", () => ({
  compactTranslationProgressMarks: compactTranslationProgressMarksMock,
}));

vi.mock("@/lib/env", () => ({
  env: { CRON_SECRET: "cron-secret" },
}));

describe("sync changes retention cron route", () => {
  afterEach(() => {
    pruneSyncChangesMock.mockClear();
    compactTranslationProgressMarksMock.mockClear();
  });

  it("prunes the change log when authorized", async () => {
    const response = await testClient(createSyncChangesRetentionRoutes()).index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: { deleted: 12, batches: 1 },
      progressMarks: { deleted: 3 },
    });
    expect(pruneSyncChangesMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a request without the cron secret", async () => {
    const response = await testClient(createSyncChangesRetentionRoutes()).index.$get();

    expect(response.status).toBe(401);
    expect(pruneSyncChangesMock).not.toHaveBeenCalled();
    expect(compactTranslationProgressMarksMock).not.toHaveBeenCalled();
  });
});
