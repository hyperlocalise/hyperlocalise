// @vitest-environment happy-dom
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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useWorkspaceQaReports } from "./use-workspace-qa-reports";

const mocks = vi.hoisted(() => ({
  listReports: vi.fn(),
  listener: undefined as ((view: unknown) => void) | undefined,
  subscribed: [] as string[],
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {};
  return { useGoSvcClient: () => ({ client }) };
});
vi.mock("./qa-report-client", () => ({
  createWorkspaceQaReportClient: () => ({ listReports: mocks.listReports }),
}));
vi.mock("@/lib/harmonia/harmonia-provider", () => {
  const reads = {
    subscribeToStatus: (projectId: string, listener: (view: unknown) => void) => {
      mocks.subscribed.push(projectId);
      mocks.listener = listener;
      return () => (mocks.listener = undefined);
    },
  };
  return { useHarmoniaReads: () => reads };
});

const scan = (projectId: string, status = "running") => ({
  projectId,
  report: { id: `scan-${projectId}`, projectId, status },
});
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const goLive = (status: string) =>
  act(() => mocks.listener?.({ status: "live", scans: new Map([["scan-a", { status }]]) }));

function render(...reports: ReturnType<typeof scan>[]) {
  mocks.listReports.mockResolvedValue({ reports });
  const client = new QueryClient();
  return renderHook(() => useWorkspaceQaReports("acme"), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.listReports.mockReset();
  mocks.subscribed = [];
});
afterEach(() => vi.useRealTimers());

it("follows the only running scan live, and reads again when it ends", async () => {
  const { unmount } = render(scan("a"), scan("b", "succeeded"));
  await wait(10);
  expect(mocks.subscribed).toEqual(["a"]);
  goLive("running");
  await wait(1000);
  mocks.listReports.mockClear();
  await wait(60_000);
  expect(mocks.listReports).not.toHaveBeenCalled();

  mocks.listReports.mockResolvedValue({ reports: [scan("a", "succeeded")] });
  goLive("succeeded");
  await wait(1000);
  expect(mocks.listReports).toHaveBeenCalledTimes(1);
  expect(mocks.listener).toBeUndefined();
  unmount();
});

it("polls while the feed is not live, and when several projects are scanned", async () => {
  const one = render(scan("a"));
  await wait(6100);
  expect(mocks.listReports.mock.calls.length).toBeGreaterThanOrEqual(3);
  one.unmount();

  mocks.subscribed = [];
  mocks.listReports.mockClear();
  const two = render(scan("a"), scan("b"));
  await wait(6100);
  expect(mocks.listReports.mock.calls.length).toBeGreaterThanOrEqual(3);
  expect(mocks.subscribed).toEqual([]);
  two.unmount();
});
