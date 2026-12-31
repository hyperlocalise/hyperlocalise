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

import { sortJobs } from "./job-sort";
import type { TrackedJob } from "./tracked-job";

const job = (id: string, overrides: Partial<TrackedJob>) =>
  ({
    id,
    name: id,
    status: "queued",
    projectName: "Website",
    dueDate: null,
    updatedAt: "2026-06-01T00:00:00Z",
    ...overrides,
  }) as TrackedJob;

const JOBS = [
  job("Étape 10", { status: "succeeded", dueDate: "2026-01-01T00:00:00Z", projectName: null }),
  job("etape 2", { status: "failed", dueDate: "2026-06-20T00:00:00Z", projectName: "App" }),
  job("Zoom", { status: "waiting_for_review", updatedAt: "2026-06-03T00:00:00Z" }),
  job("Banner", { dueDate: "2026-06-10T00:00:00Z", updatedAt: "2026-06-02T00:00:00Z" }),
];

const order = (columnId: string, descending = false) =>
  sortJobs(JOBS, { columnId, descending }, "fr").map(({ id }) => id);

describe("sortJobs", () => {
  it("has the newest first until people sort", () => {
    expect(sortJobs(JOBS, null).map(({ id }) => id)).toEqual([
      "Zoom",
      "Banner",
      "Étape 10",
      "etape 2",
    ]);
  });

  it("sorts names as the reader's language does, and statuses by what needs work", () => {
    expect(order("name")).toEqual(["Banner", "etape 2", "Étape 10", "Zoom"]);
    expect(order("status")).toEqual(["Zoom", "etape 2", "Banner", "Étape 10"]);
  });

  it("keeps rows without a value last both ways, and finished jobs after open ones by due date", () => {
    expect(order("project")).toEqual(["etape 2", "Zoom", "Banner", "Étape 10"]);
    expect(order("project", true)).toEqual(["Zoom", "Banner", "etape 2", "Étape 10"]);
    expect(order("due")).toEqual(["Banner", "etape 2", "Zoom", "Étape 10"]);
    expect(order("due", true)).toEqual(["etape 2", "Banner", "Zoom", "Étape 10"]);
  });

  it("leaves a sort by a field as the service sent it", () => {
    expect(order("0f6b6c3e-4d1a-4c3b-9a55-1f2e3d4c5b6a")).toEqual(JOBS.map(({ id }) => id));
  });
});
