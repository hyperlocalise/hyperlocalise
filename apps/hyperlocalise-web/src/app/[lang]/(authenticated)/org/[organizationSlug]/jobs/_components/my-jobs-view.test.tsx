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
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { type JobRow } from "./job-row";
import { JobsPageView } from "./jobs-page-view";

const NOW = Date.parse("2026-12-02T12:00:00.000Z");

function iso(offsetMs: number) {
  return new Date(NOW + offsetMs).toISOString();
}

function job(overrides: Partial<JobRow> & { id: string }): JobRow {
  return {
    projectId: "project_1",
    projectName: "Website",
    createdByUserId: "user_1",
    kind: "translation",
    type: "file",
    status: "queued",
    createdAt: iso(-3_600_000),
    updatedAt: iso(-3_600_000),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: {},
    outcomeKind: null,
    outcomePayload: null,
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
    ...overrides,
  };
}

function fileJob(id: string, locale: string, overrides: Partial<JobRow> = {}) {
  return job({
    id,
    status: "succeeded",
    inputPayload: {
      sourceFileId: "file_1",
      targetLocales: [locale],
      metadata: { title: "en-US.json · 2026-11-28 11:03" },
    },
    ...overrides,
  });
}

function renderMyJobs(input: { assigned?: JobRow[]; created?: JobRow[]; tms?: JobRow[] }) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <JobsPageView
        organizationSlug="acme"
        scope="personal"
        isNativeLoading={false}
        nativeJobs={[]}
        assignedNativeJobs={input.assigned ?? []}
        createdNativeJobs={input.created ?? []}
        tmsJobs={input.tms ?? []}
        hasActiveTmsConnection={Boolean(input.tms)}
        now={NOW}
      />
    </IntlProvider>,
  );
}

describe("My jobs", () => {
  it("opens the tab with open work and groups it by what needs doing", () => {
    renderMyJobs({
      created: [
        job({
          id: "job_failed",
          status: "failed",
          inputPayload: { metadata: { title: "Pricing" } },
        }),
        job({
          id: "job_running",
          status: "running",
          inputPayload: { metadata: { title: "Blog" } },
        }),
        fileJob("job_it", "it-IT"),
        fileJob("job_es", "es-ES"),
      ],
    });

    expect(screen.getByRole("tab", { name: /Created by me/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const attention = screen.getByRole("region", { name: "Needs your attention" });
    expect(within(attention).getByText("Pricing")).toBeInTheDocument();
    expect(within(attention).getByText("View error")).toBeInTheDocument();
    const inProgress = screen.getByRole("region", { name: "In progress" });
    expect(within(inProgress).getByText("Blog")).toBeInTheDocument();
    expect(within(inProgress).queryByText(/editor/i)).toBeNull();
  });

  it("keeps finished jobs folded away, one row per request", async () => {
    const user = userEvent.setup();
    renderMyJobs({ created: [fileJob("job_it", "it-IT"), fileJob("job_es", "es-ES")] });

    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
    const completed = screen.getByRole("region", { name: "Completed" });
    expect(within(completed).queryByText("en-US.json")).toBeNull();

    await user.click(within(completed).getByRole("button", { name: /^Completed/ }));
    expect(within(completed).getByText("en-US.json")).toBeInTheDocument();
    expect(within(completed).getByText(/2 jobs/)).toBeInTheDocument();
    expect(within(completed).queryByText("job_it")).toBeNull();
  });

  it("marks the tasks given to the reader that wait for a yes or a no", () => {
    const given = {
      kind: "proofread" as const,
      status: "waiting_for_review" as const,
      ownerUserId: "user_me",
      createdByUserId: "user_manager",
    };
    const payload = (title: string) => ({
      sourceFileId: `file_${title}`,
      metadata: { title, workflowTaskStep: "proofread" },
    });
    renderMyJobs({
      assigned: [
        job({ ...given, id: "job_new", ownerAcceptedAt: null, inputPayload: payload("New") }),
        job({
          ...given,
          id: "job_yes",
          ownerAcceptedAt: "2026-11-28T10:00:00.000Z",
          inputPayload: payload("Accepted"),
        }),
        job({
          ...given,
          id: "job_own",
          createdByUserId: "user_me",
          ownerAcceptedAt: null,
          inputPayload: payload("Own"),
        }),
      ],
    });

    expect(screen.getAllByText("Accept or decline")).toHaveLength(1);
    const row = screen.getByText("Accept or decline").closest("[data-job-id]");
    expect(row?.getAttribute("data-job-id")).toBe("job_new");
  });

  it("lists provider tasks with your own on the Assigned tab", () => {
    renderMyJobs({
      assigned: [job({ id: "job_native", status: "waiting_for_review" })],
      tms: [
        job({
          id: "ext:crowdin:1:6",
          projectId: "ext:crowdin:1",
          externalProviderKind: "crowdin",
          externalTitle: "Homepage",
          status: "queued",
        }),
      ],
    });

    expect(screen.getByRole("tab", { name: /Assigned to me/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const attention = screen.getByRole("region", { name: "Needs your attention" });
    expect(within(attention).getByText("Homepage")).toBeInTheDocument();
    expect(within(attention).getByText("Crowdin")).toBeInTheDocument();
  });

  it("sets long-idle open work apart", () => {
    renderMyJobs({
      assigned: [
        job({
          id: "job_old",
          updatedAt: iso(-90 * 86_400_000),
          inputPayload: { metadata: { title: "Old task" } },
        }),
      ],
    });

    expect(screen.getByRole("region", { name: "No recent activity" })).toBeInTheDocument();
    expect(screen.queryByText("Old task")).toBeNull();
  });

  it("says when a search hides everything", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <JobsPageView
          organizationSlug="acme"
          scope="personal"
          isNativeLoading={false}
          nativeJobs={[]}
          assignedNativeJobs={[job({ id: "job_1" })]}
          createdNativeJobs={[]}
          initialSearch="nothing-matches"
          now={NOW}
        />
      </IntlProvider>,
    );

    expect(screen.getByText("No jobs match your search or filter.")).toBeInTheDocument();
  });
});
