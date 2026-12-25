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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGuidelineIngestSweepRoutes } from "./guideline-ingest-sweep.route";

const { alwaysApplyMock, sweepMock, sweepSourcesMock } = vi.hoisted(() => ({
  alwaysApplyMock: vi.fn(async () => 0),
  sweepMock: vi.fn(async () => ({ scanned: 2, republished: 2, failed: 0 })),
  sweepSourcesMock: vi.fn(async () => ({ checked: 1, changed: 1, unreadable: 0, failed: 0 })),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    guidelines: { sweep: sweepMock, sweepSources: sweepSourcesMock },
  }),
}));

vi.mock("@/lib/engine-setup/always-apply-existing-setup-guidance", () => ({
  alwaysApplyExistingSetupGuidance: alwaysApplyMock,
}));

vi.mock("@/lib/env", () => ({ env: { CRON_SECRET: "cron-secret" } }));

function createClient() {
  return testClient(createGuidelineIngestSweepRoutes());
}

const authorized = { headers: { authorization: "Bearer cron-secret" } };

describe("guideline ingest sweep cron route", () => {
  afterEach(() => {
    sweepMock.mockClear();
    sweepSourcesMock.mockClear();
    alwaysApplyMock.mockClear();
  });

  it("asks go-svc to republish stranded documents", async () => {
    const client = createClient();

    const response = await client.index.$get({}, authorized);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: { scanned: 2, republished: 2, failed: 0 },
    });
  });

  it("still sweeps when the setup guidance update fails", async () => {
    alwaysApplyMock.mockRejectedValueOnce(new Error("database down"));

    const response = await createClient().index.$get({}, authorized);

    expect(alwaysApplyMock).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(sweepMock).toHaveBeenCalledOnce();
  });

  it("reads linked pages, and still sweeps when that fails", async () => {
    sweepSourcesMock.mockRejectedValueOnce(
      new GoSvcClientError({ code: "pipes_unavailable", message: "down", status: 503 }),
    );

    const response = await createClient().index.$get({}, authorized);

    expect(sweepSourcesMock).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(sweepMock).toHaveBeenCalledOnce();
  });

  it("reports go-svc failures without leaking details", async () => {
    sweepMock.mockRejectedValueOnce(
      new GoSvcClientError({ code: "guideline_ingest_unavailable", message: "down", status: 503 }),
    );
    const client = createClient();

    const response = await client.index.$get({}, authorized);

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "guideline_ingest_sweep_failed",
      code: "guideline_ingest_unavailable",
    });
  });
});
