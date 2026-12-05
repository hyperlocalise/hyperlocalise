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
import { createJobChangeEventsCronRoutes } from "./job-change-events.route";

const { runJobChangeEventPumpMock } = vi.hoisted(() => ({
  runJobChangeEventPumpMock: vi.fn(async () => ({
    events: { claimed: 2, dispatched: 2, failed: 0 },
    webhooks: { claimed: 1, delivered: 1, retried: 0, failed: 0 },
    pruned: { events: 4, deliveries: 3 },
  })),
}));

vi.mock("@/lib/job-change-events/job-change-event-pump", () => ({
  runJobChangeEventPump: runJobChangeEventPumpMock,
}));

vi.mock("@/lib/env", () => ({
  env: {
    CRON_SECRET: "cron-secret",
  },
}));

function createClient() {
  return testClient(createJobChangeEventsCronRoutes());
}

describe("job change events cron route", () => {
  afterEach(() => {
    runJobChangeEventPumpMock.mockClear();
  });

  it("runs the pump when authorized", async () => {
    const client = createClient();
    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: {
        events: { claimed: 2, dispatched: 2, failed: 0 },
        webhooks: { claimed: 1, delivered: 1, retried: 0, failed: 0 },
        pruned: { events: 4, deliveries: 3 },
      },
    });
    expect(runJobChangeEventPumpMock).toHaveBeenCalledTimes(1);
  });
});
