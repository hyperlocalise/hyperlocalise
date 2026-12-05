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
import { createTranslationQaScanRoutes } from "./translation-qa-scan.route";

const { runDueTranslationQaScansMock, runTranslationQaRecoveryMock } = vi.hoisted(() => ({
  runDueTranslationQaScansMock: vi.fn(async () => ({
    scanned: 2,
    started: 2,
    succeeded: 2,
    failed: 0,
    skipped: 0,
  })),
  runTranslationQaRecoveryMock: vi.fn(async () => ({
    stale: { resumed: 1, failed: 0 },
    resolves: { resolved: 0 },
    purge: { deleted: 0 },
  })),
}));

vi.mock("@/lib/qa/schedule-due-qa-scans", () => ({
  runDueTranslationQaScans: runDueTranslationQaScansMock,
}));

vi.mock("@/lib/qa/qa-scan-recovery", () => ({
  runTranslationQaRecovery: runTranslationQaRecoveryMock,
}));

vi.mock("@/lib/env", () => ({
  env: {
    CRON_SECRET: "cron-secret",
    TRANSLATION_QA_SCAN_MAX_PROJECTS_PER_TICK: 10,
  },
}));

function createClient() {
  return testClient(createTranslationQaScanRoutes());
}

describe("translation QA scan cron route", () => {
  afterEach(() => {
    runTranslationQaRecoveryMock.mockClear();
    runDueTranslationQaScansMock.mockClear();
  });

  it("runs the recovery sweep, then due scans, when authorized", async () => {
    const client = createClient();
    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: {
        scanned: 2,
        started: 2,
        succeeded: 2,
        failed: 0,
        skipped: 0,
      },
      recovery: {
        stale: { resumed: 1, failed: 0 },
        resolves: { resolved: 0 },
        purge: { deleted: 0 },
      },
    });
    expect(runTranslationQaRecoveryMock).toHaveBeenCalledWith({ queue: expect.any(Object) });
    expect(runDueTranslationQaScansMock).toHaveBeenCalledWith({
      limit: 10,
      queue: expect.any(Object),
    });
  });
});
