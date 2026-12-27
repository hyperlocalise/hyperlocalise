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

import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";

import { emptyMemoryCreateForm } from "./memory-list";
import { emptyMemoryLibraryFixture, memoryLibraryFixture } from "./translation-memories.fixture";
import { TranslationMemoriesPageView } from "./translation-memories-page-view";

function renderPage(overrides: Partial<Parameters<typeof TranslationMemoriesPageView>[0]> = {}) {
  return renderWithIntl(
    <TranslationMemoriesPageView
      renderProviderIcon={() => null}
      {...emptyMemoryLibraryFixture}
      onLoadMore={vi.fn()}
      onFiltersChange={vi.fn()}
      onClearFilters={vi.fn()}
      allowCreateMemories={true}
      hasConnectedProvider={false}
      importDialogOpen={false}
      onImportDialogOpenChange={vi.fn()}
      createForm={emptyMemoryCreateForm()}
      onCreateFormChange={vi.fn()}
      createErrors={{}}
      isCreating={false}
      onSubmitCreateMemory={vi.fn()}
      onCreateMemory={vi.fn()}
      onImportMemory={vi.fn()}
      onRenameMemory={vi.fn()}
      onDeleteMemory={vi.fn()}
      {...overrides}
    />,
  );
}

describe("TranslationMemoriesPageView", () => {
  it.each([
    [
      "can't connect a TMS",
      { externalTmsEnabled: false, sourceCounts: { native: 1, external_tms: 3 } },
    ],
    [
      "has not connected a TMS",
      { externalTmsEnabled: true, sourceCounts: { native: 1, external_tms: 0 } },
    ],
  ])("doesn't speak of a TMS while the workspace %s", (_, props) => {
    renderPage({ allowCreateMemories: false, ...props });
    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    expect(screen.queryByText(/TMS|provider/i)).not.toBeInTheDocument();
  });

  it("explains the feature once on a first visit, with every way to start", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Translate each sentence once" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("keeps the lists for people who can't create a memory", () => {
    renderPage({ allowCreateMemories: false });

    expect(screen.queryByText("Translate each sentence once")).not.toBeInTheDocument();
    expect(screen.getAllByRole("table").length).toBeGreaterThan(0);
  });

  it("keeps the library for a TMS that is read live and has no memories", () => {
    renderPage({ hasConnectedProvider: true, liveProviderKind: "phrase" });

    expect(screen.queryByText("Translate each sentence once")).not.toBeInTheDocument();
    expect(screen.getByText("No translation memories yet")).toBeInTheDocument();
  });

  it("does not say that nothing matches while a source still loads or failed", () => {
    const filtered = {
      filters: { ...memoryLibraryFixture.filters, searchQuery: "brand" },
      hasActiveFilters: true,
    };
    const noMatches = "No translation memories match your filters.";
    const { unmount } = renderPage({ ...filtered, hasMore: true });
    expect(screen.queryByText(noMatches)).not.toBeInTheDocument();
    unmount();

    renderPage({
      ...filtered,
      query: { isLoading: false, isError: true, isSuccess: false, error: new Error("Down") },
    });
    expect(screen.queryByText(noMatches)).not.toBeInTheDocument();
    expect(screen.getByText("Down")).toBeInTheDocument();
  });

  it("keeps the chosen source, the filters and the totals when there are no matches", () => {
    renderPage({
      filters: { ...memoryLibraryFixture.filters, sourceFilter: "external_tms" },
      hasActiveFilters: true,
      totals: memoryLibraryFixture.totals,
    });

    expect(screen.getByRole("button", { name: "Provider (0)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(screen.getByText("No translation memories match your filters.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
    expect(screen.getByText("1 workspace · 2 provider-managed")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says what the totals leave out", () => {
    renderPage({
      ...memoryLibraryFixture,
      liveProviderKind: "crowdin",
      totals: {
        ...memoryLibraryFixture.totals,
        data: { ...memoryLibraryFixture.totals.data, uncountedMemories: 2 },
      },
    });

    expect(screen.getByText("Without 2 memories that report no count")).toBeInTheDocument();
    expect(screen.getByText("Without the projects in Crowdin")).toBeInTheDocument();
  });
});
