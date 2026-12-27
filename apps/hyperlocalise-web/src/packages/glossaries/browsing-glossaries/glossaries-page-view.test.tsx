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

import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  createEmptyGlossaryFormFixture,
  createGlossaryListRow,
  glossaryLinksFixture,
} from "./glossaries.fixture";
import { GlossariesPageView } from "@/packages/glossaries/browsing-glossaries/glossaries-page-view";

function renderPage(overrides: Partial<Parameters<typeof GlossariesPageView>[0]> = {}) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <GlossariesPageView
        links={glossaryLinksFixture}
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
        isProviderProjectChosen={false}
        renderProviderIcon={() => null}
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
    </IntlProvider>,
  );
}

describe("GlossariesPageView", () => {
  it.each([
    ["can't connect a TMS", { externalTmsEnabled: false, externalTotal: 3 }],
    ["has not connected a TMS", { externalTmsEnabled: true }],
  ])("doesn't speak of a TMS while the workspace %s", (_, props) => {
    renderPage({ allowCreateGlossaries: false, ...props });
    expect(screen.getByText("No Hyperlocalise glossaries")).toBeInTheDocument();
    expect(screen.queryByText(/TMS|provider/i)).not.toBeInTheDocument();
  });

  it("lists our own glossaries when a saved link asks for those of a TMS that is off", () => {
    renderPage({
      externalTmsEnabled: false,
      nativeGlossaries: [createGlossaryListRow({ id: "a", name: "Product UI" })],
      nativeTotal: 1,
      hasActiveFilters: true,
      filters: { projectId: null, locale: null, source: "external_tms" },
    });
    expect(screen.getByText("Product UI")).toBeInTheDocument();
  });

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

  it("explains glossaries with a create action when the workspace has none", () => {
    const onCreateDialogOpenChange = vi.fn();
    renderPage({ onCreateDialogOpenChange });

    expect(
      screen.getByRole("heading", { name: "Keep your brand terms the same in every language" }),
    ).toBeInTheDocument();
    screen.getAllByRole("button", { name: "Create glossary" }).at(-1)?.click();
    expect(onCreateDialogOpenChange).toHaveBeenCalledWith(true);
  });
});
