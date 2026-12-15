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

import { createSourceIngestSweepRoutes } from "./source-ingest-sweep.route";

const { requeueMock } = vi.hoisted(() => ({
  requeueMock: vi.fn(async () => ({ stranded: 2, requeued: 2, failed: 0 })),
}));

vi.mock("@/lib/projects/files/source-file-ingest-sweep", () => ({
  requeueStrandedSourceFileIngests: requeueMock,
}));

vi.mock("@/lib/env", () => ({ env: { CRON_SECRET: "cron-secret" } }));

describe("source ingest sweep cron route", () => {
  afterEach(() => {
    requeueMock.mockClear();
  });

  it("enqueues stranded uploads when authorized", async () => {
    const client = testClient(createSourceIngestSweepRoutes());

    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: { stranded: 2, requeued: 2, failed: 0 },
    });
    expect(requeueMock).toHaveBeenCalledWith(expect.objectContaining({ limit: 100 }));
  });

  it("rejects requests without the cron secret", async () => {
    const client = testClient(createSourceIngestSweepRoutes());

    const response = await client.index.$get({});

    expect(response.status).toBe(401);
    expect(requeueMock).not.toHaveBeenCalled();
  });
});
