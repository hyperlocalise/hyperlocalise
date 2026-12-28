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
// @vitest-environment happy-dom

import { render, renderHook, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { JobBoard } from "@/packages/jobs/tracking-jobs/job-board";
import type { JobRow } from "./job-row";
import { buildJobDetailHref } from "./jobs-view-helpers";
import { useTrackedJobs } from "./use-tracked-jobs";

const succeededJob: JobRow = {
  id: "job_partial",
  projectId: "project_website",
  projectName: "Website",
  createdByUserId: "user_001",
  assigneeType: "agent",
  kind: "translation",
  type: "file",
  status: "succeeded",
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T01:00:00.000Z",
  completedAt: "2026-06-01T01:00:00.000Z",
  workflowRunId: null,
  lastError: null,
  inputPayload: { targetLocales: ["de-DE", "ja-JP"] },
  outcomeKind: "file_result",
  outcomePayload: {
    outputFiles: [{ locale: "de-DE" }],
    failedLocales: ["ja-JP"],
    followUpJobId: "job_retry",
    message: "translation interrupted for one locale",
  },
  reviewCriteria: null,
  reviewTargetLocale: null,
  syncConnectorKind: null,
  syncDirection: null,
  assetType: null,
  assetOperation: null,
  externalProviderKind: null,
  externalTaskId: null,
  externalStatus: null,
  externalTitle: null,
  externalDueDate: null,
  externalTargetLocales: null,
  externalAssignedUsers: null,
  externalSyncState: null,
};

type TrackedJobsOptions = Parameters<typeof useTrackedJobs>[1];

function trackJobs(jobs: JobRow[], options?: Partial<TrackedJobsOptions>) {
  return renderHook(
    () => useTrackedJobs(jobs, { buildJobDetailHref, organizationSlug: "acme", ...options }),
    {
      wrapper: ({ children }) => (
        <IntlProvider locale="en" messages={{}}>
          {children}
        </IntlProvider>
      ),
    },
  ).result.current;
}

describe("useTrackedJobs", () => {
  it("shows unfinished locales on a succeeded card", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <JobBoard
          emptyLabel="No jobs"
          isLoading={false}
          jobs={trackJobs([succeededJob], { projectId: "project_website" })}
          renderJobLink={({ href, children, ariaLabel }) => (
            <a href={href} aria-label={ariaLabel}>
              {children}
            </a>
          )}
          showProject={false}
        />
      </IntlProvider>,
    );

    expect(
      screen.getByText("Translation interrupted for one locale · Unfinished: Japanese (Japan)"),
    ).toBeInTheDocument();
  });

  it("uses the provider's task id, due date and assignees for a mirrored job", () => {
    const [job] = trackJobs([
      {
        ...succeededJob,
        assigneeType: null,
        dueAt: "2026-06-20T00:00:00.000Z",
        externalAssignedUsers: ["Mina Chen"],
        externalDueDate: "2026-06-10T00:00:00.000Z",
        externalProviderKind: "crowdin",
        externalTaskId: "4711",
        projectName: null,
      },
    ]);

    expect(job).toMatchObject({
      taskId: "4711",
      dueDate: "2026-06-10T00:00:00.000Z",
      assigneeNames: ["Mina Chen"],
      isAgent: false,
      projectName: "project_website",
      detailHref: "/org/acme/projects/project_website/jobs/job_partial",
    });
    expect(job!.source.name).toBe("Crowdin");
  });

  it("shows who has a job of ours", () => {
    const [mine, free] = trackJobs([
      { ...succeededJob, assigneeType: "user", ownerName: "Ada Lovelace" },
      { ...succeededJob, assigneeType: null },
    ]);
    expect(mine!.assigneeNames).toEqual(["Ada Lovelace"]);
    expect(free!.assigneeNames).toEqual([]);
  });

  it("has no label for a status it doesn't know", () => {
    const [job] = trackJobs([{ ...succeededJob, status: "paused" as JobRow["status"] }]);
    expect(job).toMatchObject({ status: "paused", statusLabel: null });
  });
});
