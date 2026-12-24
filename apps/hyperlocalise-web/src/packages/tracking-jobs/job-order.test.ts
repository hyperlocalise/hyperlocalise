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
import { describe, expect, it } from "vite-plus/test";

import { sortBoardJobs } from "./job-order";

describe("sortBoardJobs", () => {
  const job = (
    id: string,
    overrides: {
      due?: string | null;
      updatedAt?: string;
      completedAt?: string | null;
      status?: string;
      urgent?: boolean;
      urgentFileCount?: number;
    },
  ) => ({
    id,
    dueDate: overrides.due ?? null,
    updatedAt: overrides.updatedAt ?? "2026-06-01T00:00:00.000Z",
    completedAt: overrides.completedAt ?? null,
    status: overrides.status ?? "queued",
    urgent: overrides.urgent,
    urgentFileCount: overrides.urgentFileCount,
  });

  it("puts work marked as urgent before work that is due sooner, while it is open", () => {
    const jobs = [
      job("sooner", { due: "2026-06-03T00:00:00.000Z" }),
      job("urgent-file", { urgentFileCount: 1 }),
      job("urgent", { urgent: true, due: "2026-06-10T00:00:00.000Z" }),
      job("closed", { urgent: true, status: "succeeded" }),
    ];
    expect(sortBoardJobs("queued", jobs).map((item) => item.id)).toEqual([
      "urgent",
      "urgent-file",
      "sooner",
      "closed",
    ]);
  });

  it("orders open work by soonest due date, undated jobs last", () => {
    const jobs = [
      job("undated", {}),
      job("later", { due: "2026-06-10T00:00:00.000Z" }),
      job("sooner", { due: "2026-06-03T00:00:00.000Z" }),
    ];

    expect(sortBoardJobs("running", jobs).map((item) => item.id)).toEqual([
      "sooner",
      "later",
      "undated",
    ]);
  });

  it("orders closed and failed work by most recent activity", () => {
    const jobs = [
      job("old", { updatedAt: "2026-06-01T00:00:00.000Z" }),
      job("completed", {
        updatedAt: "2026-06-01T00:00:00.000Z",
        completedAt: "2026-06-05T00:00:00.000Z",
      }),
      job("recent", { updatedAt: "2026-06-04T00:00:00.000Z" }),
    ];

    expect(sortBoardJobs("succeeded", jobs).map((item) => item.id)).toEqual([
      "completed",
      "recent",
      "old",
    ]);
    expect(sortBoardJobs("failed", jobs).map((item) => item.id)).toEqual([
      "completed",
      "recent",
      "old",
    ]);
  });

  it("does not mutate the input", () => {
    const jobs = [job("b", { due: "2026-06-10T00:00:00.000Z" }), job("a", { due: null })];
    sortBoardJobs("queued", jobs);
    expect(jobs.map((item) => item.id)).toEqual(["b", "a"]);
  });
});
