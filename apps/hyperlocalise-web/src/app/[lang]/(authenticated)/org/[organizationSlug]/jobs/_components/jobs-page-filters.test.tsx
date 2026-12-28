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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { JobsPageContent } from "./jobs-page-content";

const mocks = vi.hoisted(() => ({
  jobs: vi.fn(),
  tmsJobs: vi.fn(),
  members: vi.fn(),
  projects: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => window.location.pathname,
}));
vi.mock("../../_hooks/use-active-tms-provider", () => ({
  useActiveTmsProvider: () => ({ data: null }),
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    job: { list: mocks.jobs },
    tms: { listJobs: mocks.tmsJobs },
    member: { list: mocks.members },
    project: { list: mocks.projects },
    savedView: { list: async () => [] },
    customField: { list: async () => [] },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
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

const lastQuery = () => mocks.jobs.mock.lastCall?.[1];

describe("the filters above the jobs list", () => {
  beforeEach(() => {
    mocks.jobs.mockResolvedValue({ jobs: [] });
    mocks.tmsJobs.mockResolvedValue({ jobs: [] });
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
    await waitFor(() => expect(mocks.jobs).toHaveBeenCalledTimes(4));
    for (const [, query] of mocks.jobs.mock.calls) {
      expect(query).toMatchObject({ locale: ["fr-FR"], due: ["overdue"] });
      expect(query).not.toHaveProperty("assignee");
    }
    await user.click(screen.getAllByRole("button", { name: /^Filter/ })[0]!);
    expect(await screen.findByRole("menuitem", { name: /^Due date/ })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: /^Assigned to/ })).toBeNull();
  });

  it("sorts by a heading at once, and asks the service which jobs come first", async () => {
    const nativeJob = (id: string, title: string) => ({
      id,
      projectId: "website",
      kind: "translation",
      status: "queued",
      inputPayload: { metadata: { title } },
      updatedAt: `2026-06-0${id}T00:00:00Z`,
      createdAt: "2026-06-01T00:00:00Z",
    });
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
