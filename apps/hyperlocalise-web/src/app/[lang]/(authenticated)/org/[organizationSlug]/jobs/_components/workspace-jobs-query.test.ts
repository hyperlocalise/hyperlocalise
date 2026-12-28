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
import { describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcJobApi } from "@/lib/go-svc/go-svc-job-api";

import {
  fetchMyNativeJobs,
  NATIVE_JOBS_LIMIT,
  planQueryParams,
  type JobListResponse,
} from "./workspace-jobs-query";

type Query = Parameters<GoSvcJobApi["list"]>[1];

/** Answers as go-svc does: the most recently updated first, at most 100. */
function jobApi(jobs: { id: string; status: string }[]) {
  const list = vi.fn(async (_slug: string, query: Query) => ({
    jobs: jobs
      .filter(({ status }) =>
        query?.status
          ? status === query.status
          : !query?.open || ["queued", "running", "waiting_for_review"].includes(status),
      )
      .slice(0, NATIVE_JOBS_LIMIT) as JobListResponse[],
  }));
  return { api: { list } as unknown as GoSvcJobApi, list };
}

const finished = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `done-${index}`, status: "succeeded" }));
const OLD_WORK = [
  { id: "open", status: "waiting_for_review" },
  { id: "failed", status: "failed" },
];

describe("fetchMyNativeJobs", () => {
  it("keeps older open and failed work when finished work fills the list", async () => {
    for (const relationship of ["assigned", "created"] as const) {
      const { api, list } = jobApi([...finished(NATIVE_JOBS_LIMIT), ...OLD_WORK]);
      const jobs = await fetchMyNativeJobs(api, "acme", "all", relationship);
      expect(jobs.map(({ id }) => id)).toEqual([
        ...finished(NATIVE_JOBS_LIMIT).map(({ id }) => id),
        "open",
        "failed",
      ]);
      expect(list.mock.calls.every(([, query]) => query?.relationship === relationship)).toBe(true);
    }
  });

  it("asks for the chosen languages, due dates and progress in every read", async () => {
    const { api, list } = jobApi(finished(NATIVE_JOBS_LIMIT));
    const plan = planQueryParams(
      { locales: ["fr-FR"], assignees: [], due: ["overdue"], progress: ["done"] },
      Date.now(),
      "UTC",
    );
    await fetchMyNativeJobs(api, "acme", "all", "assigned", plan);
    expect(list).toHaveBeenCalledTimes(3);
    for (const [, query] of list.mock.calls) {
      expect(query).toMatchObject({ locale: ["fr-FR"], due: ["overdue"], progress: ["done"] });
    }
  });

  it("asks once when every job fits, and lists no job twice", async () => {
    const few = jobApi(OLD_WORK);
    expect(await fetchMyNativeJobs(few.api, "acme", "all", "assigned")).toHaveLength(2);
    expect(few.list).toHaveBeenCalledTimes(1);

    const full = jobApi([...OLD_WORK, ...finished(NATIVE_JOBS_LIMIT)]);
    const jobs = await fetchMyNativeJobs(full.api, "acme", "all", "assigned");
    expect(new Set(jobs.map(({ id }) => id)).size).toBe(jobs.length);
  });
});
