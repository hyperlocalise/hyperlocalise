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
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const searchParamsMock = vi.hoisted(() => ({ value: new URLSearchParams() }));
const experimentsGetMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => null,
  useSearchParams: () => searchParamsMock.value,
}));

vi.mock("./release-distributions-tab", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./release-distributions-tab")>()),
  ReleaseDistributionsTab: ({ canManage, views }: { canManage: boolean; views: ReactNode }) => (
    <>
      {views}
      <div>{canManage ? "distributions (manage)" : "distributions (read-only)"}</div>
    </>
  ),
}));

vi.mock("../../../../hyperlab/_components/hyperlab-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../hyperlab/_components/hyperlab-api")>()),
  useHyperlabClient: () => ({
    experiments: { $get: (...args: unknown[]) => experimentsGetMock(...args) },
    audiences: { $get: vi.fn() },
    flags: { $get: vi.fn() },
  }),
}));

vi.mock("../../_components/project-page-shell", () => ({
  ProjectPageShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  ProjectSectionHeader: ({ section }: { section: string }) => <h1>{section}</h1>,
}));

import { ReleasesOverviewPageContent } from "./releases-overview-page-content";
import type { ReleasesAccess } from "./releases-access";

function renderPage(access: ReleasesAccess) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = () => (
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <ReleasesOverviewPageContent organizationSlug="acme" projectId="proj_1" access={access} />
      </IntlProvider>
    </QueryClientProvider>
  );
  const result = render(page());
  return { ...result, rerenderPage: () => result.rerender(page()) };
}

afterEach(() => {
  vi.clearAllMocks();
  searchParamsMock.value = new URLSearchParams();
});

describe("ReleasesOverviewPageContent", () => {
  it("explains that external TMS projects have no releases", () => {
    renderPage({ kind: "unsupported_project" });

    expect(screen.getByText("Releases are available for native projects")).toBeTruthy();
    expect(screen.getByText("Open in Hyperlab").closest("a")?.getAttribute("href")).toBe(
      "/org/acme/hyperlab",
    );
    expect(screen.queryByRole("button", { name: "Distributions" })).toBeNull();
  });

  it("shows access denied when the member cannot read projects", () => {
    renderPage({ kind: "access_denied" });

    expect(screen.getByText("You don't have access to this section")).toBeTruthy();
  });

  it("opens the view from the URL", () => {
    searchParamsMock.value = new URLSearchParams("tab=flags");
    renderPage({
      kind: "ready",
      canManageDistributions: false,
      canManageExperiments: false,
      hyperlab: "access_denied",
    });

    expect(screen.getByRole("button", { name: "Flags", pressed: true })).toBeTruthy();
  });

  it("follows the URL when the query string changes without a remount", () => {
    searchParamsMock.value = new URLSearchParams("tab=flags");
    const { rerenderPage } = renderPage({
      kind: "ready",
      canManageDistributions: false,
      canManageExperiments: false,
      hyperlab: "access_denied",
    });
    expect(screen.getByRole("button", { name: "Flags", pressed: true })).toBeTruthy();

    searchParamsMock.value = new URLSearchParams();
    rerenderPage();
    expect(screen.getByRole("button", { name: "Distributions", pressed: true })).toBeTruthy();
  });

  it("opens the linked tab again after a click elsewhere", async () => {
    const user = userEvent.setup();
    searchParamsMock.value = new URLSearchParams("tab=distributions");
    const { rerenderPage } = renderPage({
      kind: "ready",
      canManageDistributions: false,
      canManageExperiments: false,
      hyperlab: "access_denied",
    });
    await user.click(screen.getByRole("button", { name: "Flags" }));
    searchParamsMock.value = new URLSearchParams("tab=flags");
    rerenderPage();
    // A link in the page, for example from an activity entry to its distribution.
    searchParamsMock.value = new URLSearchParams("tab=distributions&distribution=a");
    rerenderPage();
    expect(screen.getByRole("button", { name: "Distributions", pressed: true })).toBeTruthy();
  });

  it("keeps distributions read-only for members without write access", async () => {
    const user = userEvent.setup();
    renderPage({
      kind: "ready",
      canManageDistributions: false,
      canManageExperiments: false,
      hyperlab: "enabled",
    });

    expect(screen.getByText("distributions (read-only)")).toBeTruthy();

    experimentsGetMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ experiments: [] }),
    });
    await user.click(screen.getByRole("button", { name: "Experiments" }));
    expect(await screen.findByText("No experiments yet")).toBeTruthy();
    expect(screen.queryByText("Create in Hyperlab")).toBeNull();
  });

  describe("experiments", () => {
    const READY: ReleasesAccess = {
      kind: "ready",
      canManageDistributions: true,
      canManageExperiments: true,
      hyperlab: "enabled",
    };

    function experiment(name: string, projectIds: string[]) {
      return {
        id: name,
        name,
        kind: "ab",
        status: "draft",
        startAt: "2026-12-01T00:00:00Z",
        endAt: "2027-03-01T00:00:00Z",
        timezone: "UTC",
        rolloutPercentage: 10000,
        updatedAt: "2026-12-01T00:00:00Z",
        projectIds,
        variants: [],
      };
    }

    function openExperiments(experiments: unknown[]) {
      searchParamsMock.value = new URLSearchParams("tab=experiments");
      experimentsGetMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ experiments }),
      });
      renderPage(READY);
    }

    const row = (name: string) => screen.getByRole("link", { name }).closest("tr")!;

    async function chooseScope(name: string) {
      const user = userEvent.setup();
      await user.click(screen.getByRole("combobox", { name: "Show experiments of" }));
      await user.click(await screen.findByRole("option", { name }));
    }

    it("lists this project's experiments first, and the rest under the workspace", async () => {
      openExperiments([
        experiment("Flag only", []),
        experiment("One project", ["proj_1"]),
        experiment("Two projects", ["proj_1", "proj_2"]),
        experiment("Other project", ["proj_2"]),
      ]);

      expect(await screen.findByRole("link", { name: "One project" })).toBeTruthy();
      expect(within(row("One project")).queryByText(/distributions from/)).toBeNull();
      expect(
        within(row("Two projects")).getByText("Uses distributions from 2 projects"),
      ).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Flag only" })).toBeNull();
      expect(screen.queryByRole("link", { name: "Other project" })).toBeNull();

      await chooseScope("All workspace experiments");
      for (const [name, usesProject] of [
        ["Flag only", false],
        ["One project", true],
        ["Two projects", true],
        ["Other project", false],
      ] as const) {
        expect(within(row(name)).queryByText("Uses this project") !== null).toBe(usesProject);
      }
    });

    it("tells no experiments in this project from none in the workspace", async () => {
      const user = userEvent.setup();
      openExperiments([experiment("Flag only", [])]);

      expect(await screen.findByText("No experiments use this project yet")).toBeTruthy();
      expect(screen.queryByText("No experiments yet")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Show all workspace experiments" }));
      expect(screen.getByRole("link", { name: "Flag only" })).toBeTruthy();
    });

    it("keeps the project scope when a search without matches is cleared", async () => {
      const user = userEvent.setup();
      openExperiments([experiment("One project", ["proj_1"]), experiment("Flag only", [])]);

      await screen.findByRole("link", { name: "One project" });
      await user.click(screen.getByRole("button", { name: /^Search/ }));
      await user.type(await screen.findByRole("searchbox"), "flag");
      await user.click(screen.getByText("Clear search"));
      expect(screen.getByRole("link", { name: "One project" })).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Flag only" })).toBeNull();
    });
  });
});
