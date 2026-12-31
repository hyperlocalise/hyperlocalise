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
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentsFixture } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorWorkspaceQueuePanel } from "@/components/content-editor/queue/content-editor-workspace-queue-panel";

const MEMBER_ID = "0b6b3a52-5f0e-4a43-9c1d-3f7f1d2a9b10";

vi.mock("./use-content-editor-translated-by-options", () => ({
  useContentEditorTranslatedByOptions: () => ({
    members: [{ qualifier: `user:${MEMBER_ID}`, label: "Ana Lima" }],
    jobs: [{ qualifier: "job:job_42", label: "Spring launch" }],
    isLoading: false,
  }),
}));

describe("ContentEditorQueuePanel pagination", () => {
  it("offers a manual load-more fallback when more queue pages exist", async () => {
    const user = userEvent.setup();
    const onLoadMoreQueue = vi.fn();
    const segments = contentEditorSegmentsFixture.slice(0, 3);

    renderWithContentEditorProviders(
      <ContentEditorWorkspaceQueuePanel
        segments={segments}
        selectedSegmentId={segments[0]!.id}
        onSelectSegment={vi.fn()}
        pagination={{
          offset: 0,
          limit: 3,
          returnedCount: 3,
          totalCount: 9,
          hasMore: true,
        }}
        hasMoreQueue
        onLoadMoreQueue={onLoadMoreQueue}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Load more" }));

    expect(onLoadMoreQueue).toHaveBeenCalledTimes(1);
  });
});

describe("ContentEditorQueuePanel size of a filtered list", () => {
  it("says how many strings and words the filters leave, once they are on", () => {
    const segments = contentEditorSegmentsFixture.slice(0, 3);
    const panel = (filteredWordCount?: number) => (
      <ContentEditorWorkspaceQueuePanel
        segments={segments}
        selectedSegmentId={segments[0]!.id}
        onSelectSegment={vi.fn()}
        pagination={{ offset: 0, limit: 3, returnedCount: 3, totalCount: 1200, hasMore: true }}
        filteredWordCount={filteredWordCount}
      />
    );

    renderWithContentEditorProviders(panel()).unmount();
    renderWithContentEditorProviders(panel(14_800));
    expect(screen.getByRole("status")).toHaveTextContent("1,200 strings · 14,800 words");
  });
});

describe("ContentEditorQueuePanel chrome", () => {
  it("does not render filter, search, or bulk actions in the queue column", () => {
    const segments = contentEditorSegmentsFixture.slice(0, 3);

    renderWithContentEditorProviders(
      <ContentEditorWorkspaceQueuePanel
        segments={segments}
        selectedSegmentId={segments[0]!.id}
        onSelectSegment={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /^Filter queue/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Queue actions" })).not.toBeInTheDocument();
  });
});

describe("ContentEditorQueuePanel empty filtered list", () => {
  it("quotes the search, names the filter and tags that are on, and clears each", async () => {
    const user = userEvent.setup();
    const onClearSearch = vi.fn();
    const onClearFilters = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorWorkspaceQueuePanel
        segments={[]}
        selectedSegmentId=""
        onSelectSegment={vi.fn()}
        queueFilter="qa_issues"
        queueFilterQualifier="placeholder_mismatch"
        search="checkout"
        queueAdvanced={{ includeLabelIds: ["homepage", "promo"], jobId: "job_1" }}
        tagsShown
        onClearSearch={onClearSearch}
        onClearFilters={onClearFilters}
      />,
    );

    const filters = screen.getByRole("list", { name: "Filters on" });
    expect(filters).toHaveTextContent("Filter: QA issues");
    expect(filters).toHaveTextContent("Tags: homepage and promo");

    expect(screen.getByText("No strings match “checkout”")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);
    expect(onClearFilters).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it("offers to look for a search in comments, and names it once it is on", async () => {
    const user = userEvent.setup();
    const onSearchComments = vi.fn();
    const panel = { segments: [], selectedSegmentId: "", onSelectSegment: vi.fn() };

    const { rerender } = renderWithContentEditorProviders(
      <ContentEditorWorkspaceQueuePanel
        {...panel}
        search="wrong price"
        onSearchComments={onSearchComments}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Search in comments" }));
    expect(onSearchComments).toHaveBeenCalledTimes(1);

    rerender(
      <ContentEditorWorkspaceQueuePanel
        {...panel}
        queueAdvanced={{ commentText: "wrong price" }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Search in comments" })).not.toBeInTheDocument();
    const filters = screen.getByRole("list", { name: "Filters on" });
    expect(filters).toHaveTextContent("Comments: “wrong price”");
    expect(filters).not.toHaveTextContent("more filter");
  });

  it("offers nothing to clear when no filter is on, as for an empty file", () => {
    renderWithContentEditorProviders(
      <ContentEditorWorkspaceQueuePanel
        segments={[]}
        selectedSegmentId=""
        onSelectSegment={vi.fn()}
        queueAdvanced={{ jobId: "job_1" }}
        onClearFilters={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Filters on" })).not.toBeInTheDocument();
  });

  it("says the filter hides every string when only the Filters dialog is set", () => {
    renderWithContentEditorProviders(
      <ContentEditorWorkspaceQueuePanel
        segments={[]}
        selectedSegmentId=""
        onSelectSegment={vi.fn()}
        queueAdvanced={{ comments: "with" }}
        onClearFilters={vi.fn()}
      />,
    );

    expect(screen.getByText("No strings match your filters")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Filters on" })).toHaveTextContent("1 more filter");
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
  });
});

describe("ContentEditorQueuePanel empty list filtered by author", () => {
  function renderTranslatedBy(qualifier: string) {
    renderWithContentEditorProviders(
      <ContentEditorWorkspaceQueuePanel
        segments={[]}
        selectedSegmentId=""
        onSelectSegment={vi.fn()}
        queueFilter="translated_by"
        queueFilterQualifier={qualifier}
        organizationSlug="acme"
        projectId="proj_1"
        onClearFilters={vi.fn()}
      />,
    );
    return screen.getByRole("list", { name: "Filters on" });
  }

  it("names the member or job the filter picked, as the filter menu does", () => {
    expect(renderTranslatedBy(`user:${MEMBER_ID.toUpperCase()}`)).toHaveTextContent(
      "Filter: Translated by, Ana Lima",
    );
  });

  it("names a job by its title", () => {
    expect(renderTranslatedBy("job:job_42")).toHaveTextContent(
      "Filter: Translated by, Spring launch",
    );
  });

  it("never shows an id: an author it cannot name leaves the filter named alone", () => {
    const list = renderTranslatedBy("job:job_gone");
    expect(list).toHaveTextContent("Filter: Translated by");
    expect(list).not.toHaveTextContent("job_gone");
  });
});
