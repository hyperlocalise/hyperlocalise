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
import { createReportingCaptureRoutes } from "./reporting-capture.route";

const { captureEditorSavesMock, refreshReportingSummaryMock } = vi.hoisted(() => ({
  captureEditorSavesMock: vi.fn(async () => ({
    organizationsProcessed: 1,
    organizationsStarted: 0,
    eventsProcessed: 3,
    segmentsRecorded: 2,
  })),
  refreshReportingSummaryMock: vi.fn(async (_input: { signal?: AbortSignal }) => ({
    stringsRefreshed: 4,
    projectsSkipped: 0,
    stringsPending: 0,
    workspacesQueuedForBuild: 1,
  })),
}));

vi.mock("@/lib/reporting/editor-save-capture", () => ({
  captureEditorSaves: captureEditorSavesMock,
}));

vi.mock("@/lib/reporting/summary", () => ({
  refreshReportingSummary: refreshReportingSummaryMock,
}));

vi.mock("@/lib/env", () => ({
  env: {
    CRON_SECRET: "cron-secret",
  },
}));

function createClient() {
  return testClient(createReportingCaptureRoutes());
}

describe("reporting capture cron route", () => {
  afterEach(() => {
    captureEditorSavesMock.mockClear();
    refreshReportingSummaryMock.mockClear();
  });

  it("keeps the capture results when the summary refresh fails", async () => {
    refreshReportingSummaryMock.mockRejectedValueOnce(new Error("refresh failed"));
    const client = createClient();
    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      results: { eventsProcessed: 3, summary: { error: "reporting_summary_refresh_failed" } },
    });
  });

  it("records editor saves, then refreshes the summary, when authorized", async () => {
    const client = createClient();
    const response = await client.index.$get(
      {},
      { headers: { authorization: "Bearer cron-secret" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: {
        organizationsProcessed: 1,
        organizationsStarted: 0,
        eventsProcessed: 3,
        segmentsRecorded: 2,
        summary: {
          stringsRefreshed: 4,
          projectsSkipped: 0,
          stringsPending: 0,
          workspacesQueuedForBuild: 1,
        },
      },
    });
    expect(captureEditorSavesMock).toHaveBeenCalledTimes(1);
    expect(refreshReportingSummaryMock).toHaveBeenCalledTimes(1);
    expect(refreshReportingSummaryMock.mock.calls[0]![0].signal).toBeInstanceOf(AbortSignal);
  });
});
