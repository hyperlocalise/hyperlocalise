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

import {
  JOB_ACTIVITY_POLL_INTERVAL_MS,
  useJobActivity,
  type ActivityJob,
} from "./use-job-activity";

const mocks = vi.hoisted(() => ({
  listEvents: vi.fn(),
  listener: undefined as ((view: unknown) => void) | undefined,
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { job: { listEvents: mocks.listEvents } };
  return { useGoSvcClient: () => ({ client }) };
});
vi.mock("@/lib/harmonia/harmonia-provider", () => {
  const reads = {
    subscribeToStatus: (_projectId: string, listener: (view: unknown) => void) => {
      mocks.listener = listener;
      return () => (mocks.listener = undefined);
    },
  };
  return { useHarmoniaReads: () => reads };
});

const job = (status: string) =>
  ({ id: "job", status, workflowRunId: "run", inputPayload: null }) as unknown as ActivityJob;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function render(status: string) {
  const client = new QueryClient();
  return renderHook(
    () => useJobActivity({ organizationSlug: "acme", projectId: "project", job: job(status) }),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

async function goLive(status: string) {
  act(() => mocks.listener?.({ status: "live", jobs: new Map([["job", { status }]]) }));
  await wait(1000);
  mocks.listEvents.mockClear();
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.listEvents.mockReset().mockResolvedValue({ events: [] });
});
afterEach(() => vi.useRealTimers());

it("does not poll a running job that is followed live", async () => {
  const { unmount } = render("running");
  await wait(10);
  await goLive("running");
  await wait(JOB_ACTIVITY_POLL_INTERVAL_MS * 5);
  expect(mocks.listEvents).not.toHaveBeenCalled();
  unmount();
});

it("polls for a finished job's last event, even when live, until it arrives", async () => {
  const { unmount } = render("succeeded");
  await wait(10);
  await goLive("succeeded");
  await wait(JOB_ACTIVITY_POLL_INTERVAL_MS + 100);
  expect(mocks.listEvents).toHaveBeenCalled();

  mocks.listEvents.mockResolvedValue({
    events: [
      {
        id: "event",
        type: "job_succeeded",
        workflowRunId: "run",
        payload: { completedLocales: [], failedLocales: [] },
        createdAt: new Date().toISOString(),
      },
    ],
  });
  await wait(JOB_ACTIVITY_POLL_INTERVAL_MS + 100);
  mocks.listEvents.mockClear();
  await wait(JOB_ACTIVITY_POLL_INTERVAL_MS * 3);
  expect(mocks.listEvents).not.toHaveBeenCalled();
  unmount();
});
