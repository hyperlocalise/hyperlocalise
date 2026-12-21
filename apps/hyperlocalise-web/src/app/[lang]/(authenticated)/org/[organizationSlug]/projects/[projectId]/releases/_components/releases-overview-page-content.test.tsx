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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const searchParamsMock = vi.hoisted(() => ({ value: new URLSearchParams() }));
const experimentsGetMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParamsMock.value,
}));

vi.mock("./release-distributions-tab", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./release-distributions-tab")>()),
  ReleaseDistributionsTab: ({ canManage }: { canManage: boolean }) => (
    <div>{canManage ? "distributions (manage)" : "distributions (read-only)"}</div>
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
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("shows access denied when the member cannot read projects", () => {
    renderPage({ kind: "access_denied" });

    expect(screen.getByText("You don't have access to this section")).toBeTruthy();
  });

  it("opens the tab from the URL and labels its scope", () => {
    searchParamsMock.value = new URLSearchParams("tab=flags");
    renderPage({
      kind: "ready",
      canManageDistributions: false,
      canManageExperiments: false,
      hyperlab: "feature_disabled",
    });

    expect(screen.getByRole("tab", { name: "Flags", selected: true })).toBeTruthy();
    expect(screen.getByText("Workspace")).toBeTruthy();
    expect(screen.getByText("Hyperlab is not turned on for this workspace")).toBeTruthy();
  });

  it("follows the URL when the query string changes without a remount", () => {
    searchParamsMock.value = new URLSearchParams("tab=flags");
    const { rerenderPage } = renderPage({
      kind: "ready",
      canManageDistributions: false,
      canManageExperiments: false,
      hyperlab: "feature_disabled",
    });
    expect(screen.getByRole("tab", { name: "Flags", selected: true })).toBeTruthy();

    searchParamsMock.value = new URLSearchParams();
    rerenderPage();
    expect(screen.getByRole("tab", { name: "Distributions", selected: true })).toBeTruthy();
  });

  it("opens the linked tab again after a click elsewhere", async () => {
    const user = userEvent.setup();
    searchParamsMock.value = new URLSearchParams("tab=distributions");
    const { rerenderPage } = renderPage({
      kind: "ready",
      canManageDistributions: false,
      canManageExperiments: false,
      hyperlab: "feature_disabled",
    });
    await user.click(screen.getByRole("tab", { name: "Flags" }));
    searchParamsMock.value = new URLSearchParams("tab=flags");
    rerenderPage();
    // A link in the page, for example from an activity entry to its distribution.
    searchParamsMock.value = new URLSearchParams("tab=distributions&distribution=a");
    rerenderPage();
    expect(screen.getByRole("tab", { name: "Distributions", selected: true })).toBeTruthy();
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
    expect(screen.getByText("This project")).toBeTruthy();

    experimentsGetMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ experiments: [] }),
    });
    await user.click(screen.getByRole("tab", { name: "Experiments" }));
    expect(await screen.findByText("No experiments yet")).toBeTruthy();
    expect(screen.queryByText("Create in Hyperlab")).toBeNull();
  });
});
