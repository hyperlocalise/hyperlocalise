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

import type { ReactElement, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { tmsLiveProjectsQueryKey } from "../../_hooks/use-tms-live-projects";
import { createEmptyGlossaryFormFixture, createGlossaryListRow } from "./glossaries.fixture";
import { GlossariesPageView } from "./glossaries-page-view";

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/glossaries",
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { tms: { listProjects: async () => ({ projects: [] }) } },
    loading: false,
  }),
}));

function renderPage(overrides: Partial<Parameters<typeof GlossariesPageView>[0]> = {}) {
  const ui: ReactElement = (
    <IntlProvider locale="en" messages={{}}>
      <GlossariesPageView
        organizationSlug="acme"
        nativeGlossaries={[]}
        externalGlossaries={[]}
        nativeTotal={0}
        externalTotal={0}
        nativeQuery={{ isLoading: false, isError: false, isSuccess: true, error: null }}
        externalQuery={{ isLoading: false, isError: false, isSuccess: true, error: null }}
        allowCreateGlossaries={true}
        hasConnectedProvider={false}
        useLiveProviderGlossaries={false}
        useLiveCrowdinGlossaries={false}
        connectedProviderKinds={[]}
        selectedExternalProjectId=""
        onSelectedExternalProjectIdChange={vi.fn()}
        searchQuery=""
        onSearchQueryChange={vi.fn()}
        hasActiveFilters={false}
        onClearFilters={vi.fn()}
        nativeHasMore={false}
        nativeIsLoadingMore={false}
        onNativeLoadMore={vi.fn()}
        externalHasMore={false}
        externalIsLoadingMore={false}
        onExternalLoadMore={vi.fn()}
        filters={{ projectId: null, locale: null, source: null }}
        onFilterChange={vi.fn()}
        sort="updated_desc"
        onSortChange={vi.fn()}
        unfilteredTotal={0}
        filterProjects={[{ id: "project-1", name: "Mobile app" }]}
        createDialogOpen={false}
        onCreateDialogOpenChange={vi.fn()}
        createForm={createEmptyGlossaryFormFixture()}
        onCreateFormChange={vi.fn()}
        projects={[]}
        createErrors={{}}
        isCreating={false}
        onSubmitCreateGlossary={vi.fn()}
        {...overrides}
      />
    </IntlProvider>
  );

  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity } },
  });
  queryClient.setQueryData(tmsLiveProjectsQueryKey("acme"), []);
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("GlossariesPageView", () => {
  it.each([
    ["updated_desc", "Updated, newest"],
    ["name_asc", "Name A–Z"],
  ] as const)("names the sort menu when the order is %s", (sort, valueLabel) => {
    renderPage({
      hasConnectedProvider: true,
      useLiveProviderGlossaries: true,
      useLiveCrowdinGlossaries: true,
      connectedProviderKinds: ["crowdin"],
      externalGlossaries: [
        createGlossaryListRow({
          source: "external_tms",
          externalProviderKind: "crowdin",
          isLiveApi: true,
        }),
      ],
      externalTotal: 1,
      sort,
    });

    fireEvent.click(screen.getByRole("button", { name: "Display options" }));
    expect(screen.getByRole("combobox", { name: "Ordering" })).toHaveDisplayValue(valueLabel);
  });

  it("removes one filter, clears all, and counts the matches", () => {
    const onFilterChange = vi.fn();
    const onClearFilters = vi.fn();
    renderPage({
      nativeGlossaries: [createGlossaryListRow()],
      nativeTotal: 3,
      unfilteredTotal: 9,
      hasActiveFilters: true,
      filters: { projectId: "project-1", locale: "fr-FR", source: "native" },
      onFilterChange,
      onClearFilters,
    });

    expect(screen.getByRole("status")).toHaveTextContent("3 of 9 glossaries");
    expect(
      screen.getByRole("button", { name: "Remove Project filter" }).parentElement,
    ).toHaveTextContent("Mobile app");
    expect(
      screen.getByRole("button", { name: "Remove Source filter" }).parentElement,
    ).toHaveTextContent("Workspace");
    screen.getByRole("button", { name: "Remove Language filter" }).click();
    expect(onFilterChange).toHaveBeenCalledWith("locale", null);
    screen.getByRole("button", { name: "Clear" }).click();
    expect(onClearFilters).toHaveBeenCalledOnce();
  });

  it("holds back rows that an unloaded page could still come before", () => {
    const onNativeLoadMore = vi.fn();
    const onExternalLoadMore = vi.fn();
    renderPage({
      hasConnectedProvider: true,
      connectedProviderKinds: ["phrase"],
      sort: "name_asc",
      nativeGlossaries: [
        createGlossaryListRow({ id: "a", name: "Apps" }),
        createGlossaryListRow({ id: "b", name: "Brand" }),
      ],
      nativeTotal: 3,
      nativeHasMore: true,
      onNativeLoadMore,
      externalGlossaries: [
        createGlossaryListRow({ id: "c", name: "Ads", source: "external_tms" }),
        createGlossaryListRow({ id: "d", name: "Zones", source: "external_tms" }),
      ],
      externalTotal: 3,
      externalHasMore: true,
      onExternalLoadMore,
    });

    expect(screen.getByText("Ads")).toBeInTheDocument();
    expect(screen.getByText("Brand")).toBeInTheDocument();
    expect(screen.queryByText("Zones")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /load more/i }));
    expect(onNativeLoadMore).toHaveBeenCalledOnce();
    expect(onExternalLoadMore).not.toHaveBeenCalled();
  });

  it("leaves out TMS glossaries when the source is Workspace", () => {
    renderPage({
      nativeGlossaries: [createGlossaryListRow({ id: "a", name: "Product UI" })],
      nativeTotal: 1,
      externalGlossaries: [
        createGlossaryListRow({ id: "b", name: "Phrase terms", source: "external_tms" }),
      ],
      externalTotal: 1,
      hasActiveFilters: true,
      filters: { projectId: null, locale: null, source: "native" },
    });

    expect(screen.getByText("Product UI")).toBeInTheDocument();
    expect(screen.queryByText("Phrase terms")).not.toBeInTheDocument();
  });

  it("explains glossaries with create and Integrations actions when the workspace has none", () => {
    const onCreateDialogOpenChange = vi.fn();
    renderPage({ onCreateDialogOpenChange });

    expect(
      screen.getByRole("heading", { name: "Keep your brand terms the same in every language" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect a provider" })).toHaveAttribute(
      "href",
      "/org/acme/integrations",
    );
    screen.getAllByRole("button", { name: "Create glossary" }).at(-1)?.click();
    expect(onCreateDialogOpenChange).toHaveBeenCalledWith(true);
  });

  it("keeps a Provider section and Integrations link when the viewer cannot create glossaries", () => {
    renderPage({ allowCreateGlossaries: false });

    expect(screen.getByText("TMS")).toBeInTheDocument();
    expect(screen.getByText("Connect a TMS provider")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Connect a provider" })[0]).toHaveAttribute(
      "href",
      "/org/acme/integrations",
    );
  });
});
