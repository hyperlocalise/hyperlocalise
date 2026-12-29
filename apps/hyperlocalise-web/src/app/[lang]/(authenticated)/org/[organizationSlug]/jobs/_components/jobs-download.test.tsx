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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { applyTableSettings } from "@/components/ui/use-table-layout";
import { parseCsvRows } from "@/lib/csv/parse-csv-rows";

import { JobsPageContent } from "./jobs-page-content";

const mocks = vi.hoisted(() => ({
  jobs: vi.fn(),
  projectJobs: vi.fn(),
  numbers: vi.fn(),
  tmsJobs: vi.fn(),
  tmsProvider: vi.fn(),
  save: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => window.location.pathname,
}));
vi.mock("../../_hooks/use-active-tms-provider", () => ({
  useActiveTmsProvider: () => ({ data: mocks.tmsProvider() }),
}));
vi.mock("@/packages/reports/showing-figures/save-report-file", () => ({
  saveReportFile: mocks.save,
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    job: { list: mocks.jobs, listProject: mocks.projectJobs, numbers: mocks.numbers },
    tms: { listJobs: mocks.tmsJobs },
    member: { list: async () => ({ members: [] }) },
    project: { list: async () => ({ projects: [] }) },
    savedView: { list: async () => [] },
    customField: { list: async () => [] },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

const nativeJob = (number: number) => {
  const id = `job_${String(number).padStart(4, "0")}`;
  return {
    id,
    projectId: "website",
    projectName: "Website",
    kind: "translation",
    status: "failed",
    ownerName: number === 0 ? "Ada Lovelace" : undefined,
    inputPayload: { metadata: { title: `Job ${number}` }, targetLocales: ["fr-FR"] },
    // The later the id, the older the job, so the file has to put them in order.
    updatedAt: new Date(Date.UTC(2026, 5, 5, 12, -number)).toISOString(),
    createdAt: "2026-06-01T00:00:00Z",
  };
};
const allJobs = Array.from({ length: 230 }, (_, number) => nativeJob(229 - number)).reverse();

type ListQuery = { after?: string; limit?: number };
const listJobs = async (query: ListQuery) => ({
  jobs: allJobs.filter(({ id }) => id > (query.after ?? "")).slice(0, 100),
});

function openJobs(search = "", projectId?: string) {
  window.history.replaceState(null, "", `/org/acme/jobs${search}`);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}} timeZone="Australia/Sydney" onError={() => {}}>
        <JobsPageContent organizationSlug="acme" scope="all" projectId={projectId} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

async function download(user: ReturnType<typeof userEvent.setup>, format: "CSV" | "Excel") {
  const button = await screen.findByRole("button", { name: "Download" });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await user.click(await screen.findByRole("menuitem", { name: format }));
}

async function savedCsv() {
  await waitFor(() => expect(mocks.save).toHaveBeenCalled());
  const { blob } = mocks.save.mock.lastCall![0] as { blob: Blob };
  return parseCsvRows((await blob.text()).replace(/^\uFEFF/, ""));
}

describe("downloading the jobs list", () => {
  beforeEach(() => {
    mocks.jobs.mockImplementation((_: string, query: ListQuery) => listJobs(query));
    mocks.projectJobs.mockImplementation((_: string, __: string, query: ListQuery) =>
      listJobs(query),
    );
    mocks.numbers.mockResolvedValue({ numbers: [] });
    mocks.tmsJobs.mockResolvedValue({ jobs: [] });
    mocks.tmsProvider.mockReturnValue(null);
  });

  afterEach(() => {
    vi.clearAllMocks();
    applyTableSettings({ layouts: {} });
    window.history.replaceState(null, "", "/");
  });

  it("has every job that matches, also those past the list, newest first", async () => {
    const user = openJobs("?status=failed&language=fr-FR");
    await download(user, "CSV");
    const [headings, ...rows] = await savedCsv();

    expect(headings).toEqual([
      "Job",
      "Status",
      "Project",
      "Assigned to",
      "Languages",
      "Due",
      "Updated",
      "Link",
    ]);
    expect(rows).toHaveLength(230);
    expect(rows[0]).toEqual([
      "Job 0",
      "Failed",
      "Website",
      "Ada Lovelace",
      "French (France)",
      "",
      "2026-06-05 22:00",
      `${window.location.origin}/org/acme/projects/website/jobs/job_0000`,
    ]);
    expect(rows.at(-1)![0]).toBe("Job 229");
    expect(mocks.save.mock.lastCall![0].filename).toMatch(/^jobs-\d{4}-\d\d-\d\d\.csv$/);
    const steps = mocks.jobs.mock.calls.map(([, query]) => query).filter((q) => "after" in q);
    expect(steps.map(({ after }) => after)).toEqual(["", "job_0099", "job_0199"]);
    for (const step of steps) {
      expect(step).toMatchObject({ status: "failed", locale: ["fr-FR"], limit: 100 });
    }
    expect(await screen.findByRole("button", { name: "Download" })).toBeEnabled();
  });

  it("has only the columns that are on, with their numbers, and only what the search finds", async () => {
    applyTableSettings({
      layouts: { jobs: { shown: ["words"], hidden: ["status", "languages", "due", "updated"] } },
    });
    mocks.numbers.mockImplementation(async (_: string, jobIds: string[]) => ({
      numbers: jobIds.map((jobId) => ({
        jobId,
        words: 12,
        strings: 2,
        translatedStrings: 1,
        approvedStrings: 0,
        openComments: 0,
      })),
    }));
    const user = openJobs("", "website");
    // A project opens on its board, which has no columns to download.
    await user.click(await screen.findByRole("button", { name: "Display options" }));
    await user.click(await screen.findByRole("radio", { name: "Row" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.type(screen.getByRole("searchbox"), "Job 7");
    await download(user, "CSV");
    const [headings, ...rows] = await savedCsv();
    expect(headings).toEqual(expect.arrayContaining(["Job", "Words", "Link"]));
    expect(headings).not.toContain("Status");
    // Job 7 and Job 70 to 79.
    expect(rows).toHaveLength(11);
    expect(rows[0]![headings!.indexOf("Words")]).toBe("12");
  });

  it("says why there is no file, and drops the message on the next try", async () => {
    const user = openJobs();
    await screen.findByText("Job 0");
    mocks.jobs.mockRejectedValue(new Error("offline"));
    await download(user, "Excel");
    const notice = await screen.findByRole("alert");
    expect(within(notice).getByText("Couldn't download the jobs")).toBeVisible();
    expect(mocks.save).not.toHaveBeenCalled();

    mocks.jobs.mockImplementation((_: string, query: ListQuery) => listJobs(query));
    await download(user, "Excel");
    await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    expect(mocks.save.mock.lastCall![0].filename).toMatch(/\.xlsx$/);
    expect(screen.queryByText("Couldn't download the jobs")).toBeNull();
  });

  it("is off without jobs", async () => {
    mocks.jobs.mockResolvedValue({ jobs: [] });
    openJobs();
    await screen.findByText("No jobs yet");
    expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
  });
});
