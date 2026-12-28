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

import {
  mergeOverviewRisks,
  mergeOverviewWork,
} from "@/packages/workspace/viewing-overview/overview-mode";
import {
  OVERVIEW_FIXTURE_NOW as now,
  overviewRiskFixture,
  overviewSummaryFixture,
} from "@/packages/workspace/viewing-overview/viewing-overview.fixture";

import {
  openWorkFromJobs,
  overviewAssignmentAction,
  risksFromJobs,
  selectOverviewAssignments,
} from "./overview-jobs";
import { overviewJobFixture } from "./overview-jobs.fixture";

describe("connected work", () => {
  const live = [
    overviewJobFixture({
      id: "ext:crowdin:1:task:1",
      projectId: "ext:crowdin:1",
      status: "queued",
      externalProviderKind: "crowdin",
      externalTitle: "Checkout",
      externalDueDate: "2026-03-10T00:00:00.000Z",
      externalTargetLocales: ["ja"],
      externalAssignedUsers: [],
    }),
    overviewJobFixture({ id: "ext:crowdin:1:task:2", status: "succeeded", dueAt: null }),
  ];

  it("replaces the stored half with the provider's live jobs", () => {
    expect(openWorkFromJobs(live, now)).toEqual({
      openJobCount: 1,
      projectIds: ["ext:crowdin:1"],
      nextDueAt: null,
    });
    expect(mergeOverviewWork(overviewSummaryFixture, openWorkFromJobs(live, now))).toMatchObject({
      openJobCount: 5,
      projectCount: 3,
    });
    const stored = {
      native: { total: 1, items: [overviewRiskFixture({ id: "late", kind: "due_soon" })] },
      connected: { total: 4, items: [overviewRiskFixture({ id: "stale" })] },
    };
    const merged = mergeOverviewRisks(stored, risksFromJobs("acme", live, now));
    expect(merged.total).toBe(2);
    expect(merged.items.map((risk) => risk.id)).toEqual(["ext:crowdin:1:task:1", "late"]);
    expect(mergeOverviewRisks(stored).total).toBe(5);
  });
});

describe("assignments", () => {
  it("leaves out finished and idle work, and puts tasks that cannot start last", () => {
    const jobs = [
      { ...overviewJobFixture({ id: "waiting", status: "queued" }), afterJobId: "job_before" },
      overviewJobFixture({ id: "later", dueAt: "2026-04-01T00:00:00.000Z" }),
      overviewJobFixture({ id: "soon" }),
      overviewJobFixture({ id: "done", status: "succeeded" }),
      overviewJobFixture({ id: "idle", dueAt: null, updatedAt: "2025-12-01T00:00:00.000Z" }),
    ];
    expect(selectOverviewAssignments(jobs, now).map((job) => job.id)).toEqual([
      "soon",
      "later",
      "waiting",
    ]);
  });

  it("opens the task's own strings with the right verb", () => {
    const editor = "/org/acme/projects/project_website/jobs/job_home/strings";
    const job = overviewJobFixture();
    const queued = overviewJobFixture({ status: "queued" });
    expect(overviewAssignmentAction("acme", job, undefined)).toMatchObject({ kind: "continue" });
    expect(overviewAssignmentAction("acme", queued, undefined).kind).toBe("translate");
    expect(overviewAssignmentAction("acme", queued, undefined).href).toContain(editor);
    expect(
      overviewAssignmentAction(
        "acme",
        overviewJobFixture({ kind: "proofread", status: "waiting_for_review" }),
        undefined,
      ).kind,
    ).toBe("review");
    expect(
      overviewAssignmentAction("acme", overviewJobFixture({ status: "failed" }), undefined),
    ).toEqual({ kind: "error", href: "/org/acme/projects/project_website/jobs/job_home" });
    expect(
      overviewAssignmentAction("acme", { ...queued, afterJobId: "job_before" }, undefined),
    ).toEqual({ kind: "view", href: "/org/acme/projects/project_website/jobs/job_home" });
  });
});
