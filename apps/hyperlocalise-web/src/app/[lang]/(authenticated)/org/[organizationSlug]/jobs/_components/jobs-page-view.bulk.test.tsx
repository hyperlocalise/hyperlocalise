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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  bulk: vi.fn(),
  listMembers: vi.fn(async () => ({ members: [] })),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: { api: { orgs: { ":organizationSlug": { jobs: { bulk: { $post: mocks.bulk } } } } } },
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { member: { list: mocks.listMembers } }, loading: false }),
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, warning: mocks.toastWarning, error: mocks.toastError },
}));

import { JobsPageStore } from "./jobs-page-store";
import { JobsPageView, type JobRow } from "./jobs-page-view";

const job = (id: string, status: JobRow["status"]) =>
  ({
    id,
    projectId: "project_1",
    projectName: "Website",
    createdByUserId: null,
    ownerUserId: null,
    assigneeType: null,
    kind: "translation",
    type: "string",
    status,
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
    inputPayload: { sourceText: `Copy ${id}`, targetLocales: ["fr-FR"] },
  }) as unknown as JobRow;

function renderJobs({ canManageJobs }: { canManageJobs: boolean }) {
  const store = new JobsPageStore(undefined, new URLSearchParams());
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <JobsPageView
          organizationSlug="acme"
          canManageJobs={canManageJobs}
          isNativeLoading={false}
          nativeJobs={[job("job_queued", "queued"), job("job_running", "running")]}
          pageStore={store}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return store;
}

describe("jobs list bulk actions", () => {
  afterEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("shows no checkboxes to people who do not manage jobs", () => {
    renderJobs({ canManageJobs: false });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("deletes the ticked jobs and keeps the ones that could not be deleted ticked", async () => {
    mocks.bulk.mockResolvedValue({
      status: 200,
      json: async () => ({
        jobs: [
          { id: "job_queued", outcome: "deleted" },
          { id: "job_running", outcome: "failed", error: "job_action_unavailable" },
        ],
      }),
    });
    const store = renderJobs({ canManageJobs: true });

    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_queued" }));
    expect(screen.getByRole("toolbar")).toHaveTextContent("1 job selected");
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_running" }));
    expect(screen.getByRole("toolbar")).toHaveTextContent("2 jobs selected");

    await userEvent.click(
      within(screen.getByRole("toolbar")).getByRole("button", { name: "Delete" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Delete 2 jobs" }));

    await waitFor(() =>
      expect(mocks.bulk).toHaveBeenCalledWith({
        param: { organizationSlug: "acme" },
        json: { action: "delete", jobIds: ["job_queued", "job_running"] },
      }),
    );
    await waitFor(() => expect(store.selectedJobIds).toEqual(["job_running"]));
    expect(mocks.toastSuccess).toHaveBeenCalledWith("1 job deleted");
    expect(mocks.toastWarning).toHaveBeenCalled();
  });

  it("ticks a whole status group at once", async () => {
    const store = renderJobs({ canManageJobs: true });

    await userEvent.click(screen.getByRole("checkbox", { name: "Select all Queued jobs" }));
    expect(store.selectedJobIds).toEqual(["job_queued"]);
  });
});
