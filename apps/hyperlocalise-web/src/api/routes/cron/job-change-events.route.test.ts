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

const {
  runJobChangeEventPumpMock,
  sweepPendingWorkflowMessagesMock,
  sweepSourceUploadBatchesMock,
  sweepHeldSourceUploadsMock,
} = vi.hoisted(() => ({
  sweepPendingWorkflowMessagesMock: vi.fn(async () => ({
    sent: 0,
    messages: 0,
    retried: 0,
    abandoned: 0,
  })),
  sweepHeldSourceUploadsMock: vi.fn(async () => ({ released: 0, failed: 0 })),
  sweepSourceUploadBatchesMock: vi.fn(async () => ({ batches: 0, runs: 0, failed: 0 })),
  runJobChangeEventPumpMock: vi.fn(async () => ({
    events: { claimed: 2, dispatched: 2, failed: 0 },
    webhooks: { claimed: 1, delivered: 1, retried: 0, failed: 0 },
    pruned: { events: 4, deliveries: 3 },
  })),
}));

vi.mock("@/lib/job-change-events/job-change-event-pump", () => ({
  runJobChangeEventPump: runJobChangeEventPumpMock,
}));

vi.mock("@/lib/visual-workflows/pending-messages", () => ({
  sweepPendingWorkflowMessages: sweepPendingWorkflowMessagesMock,
}));

vi.mock("@/lib/visual-workflows/dispatch/source-batch", () => ({
  sweepSourceUploadBatches: sweepSourceUploadBatchesMock,
}));

vi.mock("@/lib/projects/source-review/held-source-uploads", () => ({
  sweepHeldSourceUploads: sweepHeldSourceUploadsMock,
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
    sweepPendingWorkflowMessagesMock.mockClear();
    sweepSourceUploadBatchesMock.mockClear();
    sweepHeldSourceUploadsMock.mockClear();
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
    expect(sweepSourceUploadBatchesMock).toHaveBeenCalledTimes(1);
    expect(sweepHeldSourceUploadsMock).toHaveBeenCalledTimes(1);
  });

  it("still answers with the pump's result when the upload batch sweep fails", async () => {
    sweepSourceUploadBatchesMock.mockRejectedValueOnce(new Error("sweep failed"));
    const client = createClient();
    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    expect(runJobChangeEventPumpMock).toHaveBeenCalledTimes(1);
  });

  it("sends the gathered workflow messages that are due, after the pump", async () => {
    const client = createClient();
    await client.index.$get({}, { headers: { authorization: "Bearer cron-secret" } });

    expect(sweepPendingWorkflowMessagesMock).toHaveBeenCalledTimes(1);
    expect(runJobChangeEventPumpMock.mock.invocationCallOrder[0]!).toBeLessThan(
      sweepPendingWorkflowMessagesMock.mock.invocationCallOrder[0]!,
    );
  });

  it("answers with the pump's results when the gathered message sweep fails", async () => {
    sweepPendingWorkflowMessagesMock.mockRejectedValueOnce(new Error("sweep failed"));
    const client = createClient();
    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    expect(runJobChangeEventPumpMock).toHaveBeenCalledTimes(1);
  });
});
