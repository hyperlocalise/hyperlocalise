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
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  bulk: vi.fn(),
  listMembers: vi.fn(async () => ({ members: [] })),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { member: { list: mocks.listMembers }, job: { bulk: mocks.bulk } },
    loading: false,
  }),
}));

import { JobsPageStore } from "./jobs-page-store";
import { type JobRow } from "./job-row";
import { JobsPageView } from "./jobs-page-view";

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
    updatedAt: new Date(2026, 10, 20, 12).toISOString(),
    inputPayload: { sourceText: `Copy ${id}`, targetLocales: ["fr-FR"] },
  }) as unknown as JobRow;

function renderJobs({
  canManageJobs,
  tmsJobs,
  nativeJobs,
  timeZone,
  now = new Date(2026, 10, 20, 18).getTime(),
}: {
  canManageJobs: boolean;
  tmsJobs?: JobRow[];
  nativeJobs?: JobRow[];
  timeZone?: string;
  now?: number;
}) {
  const store = new JobsPageStore(undefined, new URLSearchParams());
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}} timeZone={timeZone}>
        <JobsPageView
          organizationSlug="acme"
          canManageJobs={canManageJobs}
          isNativeLoading={false}
          now={now}
          hasActiveTmsConnection={Boolean(tmsJobs)}
          tmsJobs={tmsJobs}
          nativeJobs={nativeJobs ?? [job("job_queued", "queued"), job("job_running", "running")]}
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
      jobs: [
        { id: "job_queued", outcome: "deleted" },
        { id: "job_started", outcome: "failed", error: "job_action_unavailable" },
      ],
    });
    const store = renderJobs({
      canManageJobs: true,
      nativeJobs: [
        job("job_queued", "queued"),
        job("job_running", "running"),
        // Starts to run while the question is open.
        job("job_started", "queued"),
      ],
    });

    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_queued" }));
    expect(screen.getByRole("toolbar")).toHaveTextContent("1 selected");
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_running" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_started" }));
    expect(screen.getByRole("toolbar")).toHaveTextContent("3 selected");

    await userEvent.click(
      within(screen.getByRole("toolbar")).getByRole("button", { name: "Delete" }),
    );
    const dialog = await screen.findByRole("alertdialog", { name: "Delete 2 jobs?" });
    expect(
      within(dialog)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringContaining("Copy job_queued"),
      expect.stringContaining("Copy job_started"),
    ]);
    expect(dialog).toHaveTextContent("1 job stays, because it's running");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete 2 jobs" }));

    await waitFor(() =>
      expect(mocks.bulk).toHaveBeenCalledWith("acme", {
        action: "delete",
        jobIds: ["job_queued", "job_started"],
      }),
    );
    await waitFor(() => expect(store.selectedJobIds).toEqual(["job_running", "job_started"]));
    const bar = screen.getByRole("toolbar");
    expect(bar).toHaveTextContent("1 job deleted");
    expect(bar).toHaveTextContent("1 job is running or from a connected TMS and is still selected");

    // Clearing the selection closes the result with it.
    await userEvent.click(within(bar).getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("marks the ticked jobs as urgent", async () => {
    mocks.bulk.mockResolvedValue({ jobs: [{ id: "job_queued", outcome: "updated" }] });
    renderJobs({ canManageJobs: true });

    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_queued" }));
    await userEvent.click(
      within(screen.getByRole("toolbar")).getByRole("button", { name: "Urgent" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mark as urgent" }));

    await waitFor(() =>
      expect(mocks.bulk).toHaveBeenCalledWith("acme", {
        action: "update",
        jobIds: ["job_queued"],
        changes: { urgent: true },
      }),
    );
  });

  it("keeps the bar and its count when jobs are unticked while an action runs", async () => {
    mocks.listMembers.mockResolvedValue({ members: [] });
    const request = Promise.withResolvers<unknown>();
    mocks.bulk.mockReturnValue(request.promise);
    const store = renderJobs({ canManageJobs: true });
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_queued" }));
    await userEvent.click(screen.getByRole("button", { name: "Assign" }));
    await userEvent.click(await screen.findByText("Unassign"));
    expect(await screen.findByText("Updating 1 job")).toBeInTheDocument();

    act(() => store.clearSelectedJobs());

    expect(screen.getByText("Updating 1 job")).toBeInTheDocument();
    request.resolve({ jobs: [{ id: "job_queued", outcome: "updated" }] });
    const bar = await screen.findByRole("toolbar");
    await waitFor(() => expect(bar).toHaveTextContent("1 job updated"));
    expect(within(bar).queryByRole("button", { name: "Assign" })).toBeNull();
    await waitFor(() => expect(screen.queryByRole("toolbar")).toBeNull(), { timeout: 5000 });
  });

  const manyJobs = Array.from({ length: 12 }, (_, index) => job(`job_${index}`, "queued"));

  it("counts a change to many jobs and stops when asked, keeping the rest ticked", async () => {
    const request = Promise.withResolvers<unknown>();
    mocks.bulk.mockReturnValue(request.promise);
    const store = renderJobs({ canManageJobs: true, nativeJobs: manyJobs });
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all jobs, Today" }));
    const selected = [...store.selectedJobIds];
    await userEvent.click(screen.getByRole("button", { name: "Assign" }));
    await userEvent.click(await screen.findByText("Unassign"));
    expect(await screen.findByText("0 of 12")).toBeInTheDocument();
    expect(mocks.bulk.mock.calls[0]![1].jobIds).toEqual(selected.slice(0, 10));

    await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
    request.resolve({ jobs: selected.slice(0, 10).map((id) => ({ id, outcome: "updated" })) });

    await waitFor(() => expect(store.selectedJobIds).toEqual(selected.slice(10)));
    expect(mocks.bulk).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("toolbar")).toHaveTextContent(
      "Stopped. 10 jobs were changed. The rest are still selected.",
    );
  });

  it("counts a job that an earlier request's cascade cancelled, without sending it again", async () => {
    const store = renderJobs({ canManageJobs: true, nativeJobs: manyJobs });
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all jobs, Today" }));
    const selected = [...store.selectedJobIds];
    mocks.bulk.mockImplementation(async (_slug, body: { jobIds: string[] }) => ({
      jobs: body.jobIds.map((id) => ({
        id,
        outcome: "cancelled",
        cancelledLaterJobIds: id === selected[0] ? [selected[11]] : [],
      })),
    }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel jobs" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Also cancel the jobs/ }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel 12 jobs" }));

    await waitFor(() => expect(store.selectedJobIds).toEqual([]));
    expect(mocks.bulk.mock.calls[1]![1].jobIds).toEqual([selected[10]]);
    expect(screen.getByRole("toolbar")).toHaveTextContent("12 jobs cancelled");
    expect(screen.getByRole("toolbar")).not.toHaveTextContent("still selected");
  });

  it("selects across statuses within a date group and clears selection on the TMS tab", async () => {
    const store = renderJobs({ canManageJobs: true, tmsJobs: [job("external", "running")] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all jobs, Today" }));
    expect(store.selectedJobIds).toEqual(["job_queued", "job_running"]);
    await userEvent.click(screen.getByRole("button", { name: "TMS" }));
    expect(screen.getByText("Copy external")).toBeVisible();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(store.selectedJobIds).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Native" }));
    expect(screen.getByText("Copy job_running")).toBeVisible();
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("says on the bar that an action failed, and in the dialog when it is open", async () => {
    mocks.bulk.mockRejectedValue(new Error("The server is busy."));
    renderJobs({ canManageJobs: true });

    await userEvent.click(screen.getByRole("checkbox", { name: "Select Copy job_queued" }));
    const bar = within(screen.getByRole("toolbar"));
    await userEvent.click(bar.getByRole("button", { name: "Urgent" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mark as urgent" }));
    await waitFor(() =>
      expect(bar.getByRole("alert")).toHaveTextContent(
        "Couldn't update the selected jobsThe server is busy.",
      ),
    );
    await userEvent.click(bar.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mocks.bulk).toHaveBeenCalledTimes(2));
    expect(mocks.bulk.mock.calls[1]).toEqual(mocks.bulk.mock.calls[0]);
    await waitFor(() => expect(bar.getByRole("alert")).toBeVisible());

    await userEvent.click(bar.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).queryByRole("alert")).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete 1 job" }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent("The server is busy."),
    );
  });

  it("keeps the TMS tab in the store and finds a titled job by its source file name", async () => {
    const titled = {
      ...job("job_titled", "queued"),
      inputPayload: {
        sourceFileId: "file_0b6e1c2a-4f1d-4c4e-9a7b-2d3e4f5a6b7c",
        metadata: { title: "Spring launch" },
        targetLocales: ["fr-FR"],
      },
      sourceFilename: "checkout.json",
      sourcePath: "locales/en/checkout.json",
    } as JobRow;
    const store = renderJobs({
      canManageJobs: false,
      nativeJobs: [titled, job("job_running", "running")],
      tmsJobs: [job("external", "running")],
    });

    await userEvent.click(screen.getByRole("button", { name: "TMS" }));
    expect(store.jobSource).toBe("tms");
    await userEvent.click(screen.getByRole("button", { name: "Native" }));
    expect(store.jobSource).toBe("native");

    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    await userEvent.type(screen.getByRole("searchbox"), "checkout");
    expect(screen.getByText("Spring launch")).toBeVisible();
    expect(screen.queryByText("Copy job_running")).toBeNull();
  });

  it("keeps date groups when filtered and restores status columns on the project board", async () => {
    const store = new JobsPageStore("project_1", new URLSearchParams("status=running"));
    store.selectViewMode("row");
    const { container } = render(
      <IntlProvider locale="en" messages={{}}>
        <JobsPageView
          organizationSlug="acme"
          projectId="project_1"
          isNativeLoading={false}
          now={new Date(2026, 10, 20, 18).getTime()}
          pageStore={store}
          nativeJobs={[job("one", "queued"), job("two", "running")]}
        />
      </IntlProvider>,
    );
    expect(screen.getByRole("button", { name: /^Today/ })).toBeVisible();
    expect(screen.queryByText("Copy one")).toBeNull();
    expect(screen.getByText("Copy two")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Display options" }));
    await userEvent.click(await screen.findByRole("radio", { name: "Board" }));
    expect(screen.queryByRole("button", { name: /^Today/ })).toBeNull();
    expect(container.querySelector('[data-board-column="queued"]')).toHaveTextContent("Copy one");
    expect(container.querySelector('[data-board-column="running"]')).toHaveTextContent("Copy two");
  });

  it("shows unfinished locales alongside a successful file job's deadline", async () => {
    renderJobs({
      canManageJobs: false,
      nativeJobs: [
        {
          ...job("partial", "succeeded"),
          type: "file",
          assigneeType: "agent",
          dueAt: new Date(2026, 10, 21, 18).toISOString(),
          outcomePayload: { failedLocales: ["ja-JP", "it-IT"], outputFiles: [{ locale: "de-DE" }] },
        },
      ],
    });
    expect(screen.getByText(/^Unfinished: Japanese.*Italian/)).toBeVisible();
    const dueDate = document.querySelector("[data-slot='due-date']")!;
    expect(dueDate).toBeVisible();
    await userEvent.hover(dueDate);
    expect((await screen.findByRole("tooltip")).textContent).toMatch(/^Saturday, Nov 21, 2026/);
  });

  it.each([
    ["America/Los_Angeles", "Today", "Dec 20"],
    ["Asia/Tokyo", "Yesterday", "Dec 20, 2025"],
  ])("uses the saved zone %s for day groups and the displayed year", (timeZone, group, date) => {
    renderJobs({
      canManageJobs: false,
      timeZone,
      now: Date.parse("2026-01-01T02:00:00Z"),
      nativeJobs: [
        { ...job("recent", "running"), updatedAt: "2025-12-31T14:00:00Z" },
        { ...job("older", "queued"), updatedAt: "2025-12-20T12:00:00Z" },
      ],
    });
    expect(screen.getByRole("button", { name: new RegExp(`^${group}`) })).toBeVisible();
    // Once in the Updated column, once under the name on a phone.
    expect(screen.getAllByText(date).length).toBeGreaterThan(0);
  });

  it("orders by update time and uses local calendar boundaries even across statuses", async () => {
    const at = (day: number, hour: number, status: JobRow["status"] = "queued") => ({
      ...job(String(day) + "-" + hour, status),
      updatedAt: new Date(2026, 10, day, hour).toISOString(),
    });
    renderJobs({
      canManageJobs: false,
      nativeJobs: [at(12, 23), at(20, 0), at(19, 23), at(13, 0), at(20, 12, "running"), at(18, 23)],
    });
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getAllByText(/^Copy /).map((node) => node.textContent)).toEqual([
      "Copy 20-12",
      "Copy 20-0",
      "Copy 19-23",
      "Copy 18-23",
      "Copy 13-0",
      "Copy 12-23",
    ]);
    for (const [label, count] of [
      ["Today", 2],
      ["Yesterday", 1],
      ["Previous 7 days", 2],
      ["Older", 1],
    ] as const) {
      expect(screen.getByRole("button", { name: new RegExp(`^${label}`) })).toHaveTextContent(
        label + count,
      );
    }
    await userEvent.click(screen.getByRole("button", { name: /^Today/ }));
    expect(screen.queryByText("Copy 20-12")).toBeNull();
    expect(screen.getByText("Copy 19-23")).toBeVisible();
  });
});
