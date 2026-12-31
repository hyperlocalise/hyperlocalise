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
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { applyTableSettings } from "@/components/ui/use-table-layout";

import { JobsPageContent } from "./jobs-page-content";

const mocks = vi.hoisted(() => ({
  jobs: vi.fn(),
  numbers: vi.fn(),
  tmsJobs: vi.fn(),
  tmsProvider: vi.fn(),
  members: vi.fn(),
  projects: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => window.location.pathname,
}));
vi.mock("../../_hooks/use-active-tms-provider", () => ({
  useActiveTmsProvider: () => ({ data: mocks.tmsProvider() }),
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    job: { list: mocks.jobs, numbers: mocks.numbers },
    tms: { listJobs: mocks.tmsJobs },
    member: { list: mocks.members },
    project: { list: mocks.projects },
    savedView: { list: async () => [] },
    customField: { list: async () => [] },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

const nativeJob = (id: string, title: string) => ({
  id,
  projectId: "website",
  kind: "translation",
  status: "queued",
  inputPayload: { metadata: { title } },
  updatedAt: `2026-06-0${id}T00:00:00Z`,
  createdAt: "2026-06-01T00:00:00Z",
});

const ADA = "0f6b6c3e-4d1a-4c3b-9a55-1f2e3d4c5b6a";

function openJobs(search = "", scope: "all" | "personal" = "all") {
  window.history.replaceState(null, "", `/org/acme/jobs${search}`);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}} timeZone="Australia/Sydney" onError={() => {}}>
        <JobsPageContent organizationSlug="acme" scope={scope} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

/** As the person left the columns that are off at first. */
const turnOnNumbers = (shown = ["words", "progress", "comments"]) =>
  applyTableSettings({ layouts: { jobs: { shown } } });

/** The figures read the jobs of one status at a time, whatever the list is filtered by. */
const isForFigures = (query: Record<string, unknown>) =>
  Object.keys(query).every(
    (key) => key === "limit" || key === "status" || key === "open" || key === "relationship",
  );
const listQueries = () =>
  mocks.jobs.mock.calls.map(([, query]) => query).filter((query) => !isForFigures(query));
const lastQuery = () => listQueries().at(-1);

describe("the filters above the jobs list", () => {
  beforeEach(() => {
    mocks.jobs.mockResolvedValue({ jobs: [] });
    mocks.numbers.mockResolvedValue({ numbers: [] });
    mocks.tmsJobs.mockResolvedValue({ jobs: [] });
    mocks.tmsProvider.mockReturnValue(null);
    mocks.projects.mockResolvedValue({
      projects: [{ targetLocales: ["fr-FR"] }, { targetLocales: ["fr-FR", "de-DE"] }],
    });
    mocks.members.mockResolvedValue({
      members: [
        { userId: ADA, displayName: "Ada Lovelace", avatarUrl: null, status: "active" },
        { userId: null, displayName: "Invited", avatarUrl: null, status: "pending" },
      ],
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    turnOnNumbers([]);
    window.history.replaceState(null, "", "/");
  });

  it("asks the service for the ticked languages and people, and loads the choices when opened", async () => {
    const user = openJobs();
    await waitFor(() => expect(mocks.jobs).toHaveBeenCalled());
    expect(mocks.projects).not.toHaveBeenCalled();
    expect(mocks.members).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Filter" }));
    await user.click(await screen.findByRole("menuitem", { name: "Language" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: /de-DE/ }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: /fr-FR/ }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ locale: ["de-DE", "fr-FR"] }));

    await user.click(screen.getByRole("menuitem", { name: /^Assigned to/ }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: /Ada Lovelace/ }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ assignee: [ADA] }));
    expect(screen.queryByRole("menuitemcheckbox", { name: /Invited/ })).toBeNull();
    expect(window.location.search).toBe(`?language=de-DE%2Cfr-FR&assignee=${ADA}`);
  });

  it("names the person of a copied link, and sends a day in the reader's time zone", async () => {
    openJobs(`?assignee=${ADA}&due=2026-06-10..2026-06-10`);
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({
        assignee: [ADA],
        due: ["2026-06-09T14:00:00.000Z..2026-06-10T14:00:00.000Z"],
      }),
    );
    expect(await screen.findByRole("button", { name: /^Assigned to: Ada Lovelace/ })).toBeVisible();
  });

  it("filters My jobs by language and due date, not by person", async () => {
    const user = openJobs("?language=fr-FR&due=overdue&assignee=none", "personal");
    await waitFor(() => expect(listQueries()).toHaveLength(4));
    for (const query of listQueries()) {
      expect(query).toMatchObject({ locale: ["fr-FR"], due: ["overdue"] });
      expect(query).not.toHaveProperty("assignee");
    }
    await user.click(screen.getAllByRole("button", { name: /^Filter/ })[0]!);
    expect(await screen.findByRole("menuitem", { name: /^Due date/ })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: /^Assigned to/ })).toBeNull();
  });

  it("asks the service for the ticked progress, and keeps it in the address", async () => {
    const user = openJobs("?progress=done,halfway");
    await waitFor(() => expect(lastQuery()).toMatchObject({ progress: ["done"] }));
    await user.click(await screen.findByRole("button", { name: /^Progress: All approved/ }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Partly translated" }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ progress: ["done", "translating"] }));
    expect(window.location.search).toBe("?progress=done%2Ctranslating");
  });

  it("leaves TMS jobs out of My jobs filtered by progress, which we can't tell for them", async () => {
    mocks.tmsProvider.mockReturnValue("crowdin");
    mocks.tmsJobs.mockResolvedValue({
      jobs: [
        {
          ...nativeJob("1", "Crowdin task"),
          status: "waiting_for_review",
          externalProviderKind: "crowdin",
        },
      ],
    });
    openJobs("", "personal");
    expect(await screen.findByText("Crowdin task")).toBeVisible();
    cleanup();

    openJobs("?progress=done", "personal");
    await waitFor(() => expect(lastQuery()).toMatchObject({ progress: ["done"] }));
    await waitFor(() => expect(mocks.tmsJobs).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Crowdin task")).toBeNull();
  });

  it("reads the numbers of the jobs once somebody turns on a column for them", async () => {
    mocks.jobs.mockResolvedValue({ jobs: [nativeJob("2", "Pricing")] });
    const user = openJobs();
    await screen.findByRole("link", { name: "Pricing" });
    expect(screen.queryByRole("columnheader", { name: "Words" })).toBeNull();
    expect(mocks.numbers).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Columns" }));
    const words = await screen.findByRole("menuitemcheckbox", { name: "Words" });
    expect(words).not.toBeChecked();
    await user.click(words);
    await waitFor(() => expect(mocks.numbers).toHaveBeenCalledWith("acme", ["2"]));
    expect(screen.getByRole("columnheader", { name: "Words", hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Open comments", hidden: true })).toBeNull();
  });

  it("shows the words, progress and open comments after the jobs", async () => {
    turnOnNumbers();
    mocks.jobs.mockResolvedValue({ jobs: [nativeJob("2", "Pricing"), nativeJob("1", "Banner")] });
    let answer: (page: { numbers: unknown[] }) => void = () => {};
    mocks.numbers.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    openJobs();
    const row = (name: string) => screen.getByRole("row", { name: new RegExp(name) });
    await screen.findByRole("link", { name: "Pricing" });
    expect(mocks.numbers).toHaveBeenCalledWith("acme", ["1", "2"]);

    answer({
      numbers: [
        {
          jobId: "2",
          words: 1240,
          strings: 40,
          translatedStrings: 30,
          approvedStrings: 10,
          openComments: 7,
        },
      ],
    });
    await waitFor(() => expect(within(row("Pricing")).getByText("1,240")).toBeVisible());
    expect(within(row("Pricing")).getByText("7")).toBeVisible();
    expect(
      within(row("Pricing")).getByRole("meter", { name: "75% translated, 25% approved" }),
    ).toBeVisible();
    // A job without strings has no numbers.
    expect(within(row("Banner")).queryByRole("meter")).toBeNull();
    expect(within(row("Banner")).queryByText("0")).toBeNull();
  });

  it("says when the numbers did not load, and still lists the jobs", async () => {
    turnOnNumbers();
    mocks.jobs.mockResolvedValue({ jobs: [nativeJob("2", "Pricing")] });
    mocks.numbers.mockRejectedValue(new Error("down"));
    openJobs();
    expect(await screen.findByRole("link", { name: "Pricing" })).toBeVisible();
    await waitFor(() => expect(screen.getAllByText("Couldn't load")).toHaveLength(3));
  });

  it("sorts by a heading at once, and asks the service which jobs come first", async () => {
    const jobs = [nativeJob("2", "Pricing"), nativeJob("1", "Banner")];
    mocks.jobs.mockResolvedValueOnce({ jobs });
    const user = openJobs();
    await screen.findByRole("link", { name: "Pricing" });

    let answer: (page: { jobs: unknown[] }) => void = () => {};
    mocks.jobs.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await user.click(screen.getByRole("button", { name: "Job" }));
    const names = () => screen.getAllByRole("link").map((link) => link.textContent);
    await waitFor(() => expect(names()).toEqual(["Banner", "Pricing"]));
    expect(lastQuery()).toMatchObject({ sortField: "name" });
    expect(window.location.search).toBe("?sort=name");

    answer({ jobs: [nativeJob("3", "About us"), ...jobs] });
    await waitFor(() => expect(names()).toEqual(["About us", "Banner", "Pricing"]));
  });
});
