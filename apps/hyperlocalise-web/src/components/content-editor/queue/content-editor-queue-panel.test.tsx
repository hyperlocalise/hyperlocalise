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

import { ContentEditorQueuePanel } from "./content-editor-queue-panel";

describe("ContentEditorQueuePanel pagination", () => {
  it("offers a manual load-more fallback when more queue pages exist", async () => {
    const user = userEvent.setup();
    const onLoadMoreQueue = vi.fn();
    const segments = contentEditorSegmentsFixture.slice(0, 3);

    renderWithContentEditorProviders(
      <ContentEditorQueuePanel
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

describe("ContentEditorQueuePanel chrome", () => {
  it("does not render filter, search, or bulk actions in the queue column", () => {
    const segments = contentEditorSegmentsFixture.slice(0, 3);

    renderWithContentEditorProviders(
      <ContentEditorQueuePanel
        segments={segments}
        selectedSegmentId={segments[0]!.id}
        onSelectSegment={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Filter queue" })).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Queue actions" })).not.toBeInTheDocument();
  });
});

describe("ContentEditorQueuePanel empty filtered list", () => {
  it("names the filter, search and tags that are on, and Reset turns them off", async () => {
    const user = userEvent.setup();
    const onResetFilters = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueuePanel
        segments={[]}
        selectedSegmentId=""
        onSelectSegment={vi.fn()}
        queueFilter="qa_issues"
        queueFilterQualifier="placeholder_mismatch"
        search="checkout"
        queueAdvanced={{ includeLabelIds: ["homepage", "promo"], jobId: "job_1" }}
        tagsShown
        onResetFilters={onResetFilters}
      />,
    );

    const filters = screen.getByRole("list", { name: "Filters on" });
    expect(filters).toHaveTextContent("Filter: QA issues");
    expect(filters).toHaveTextContent("Search: “checkout”");
    expect(filters).toHaveTextContent("Tags: homepage and promo");

    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });

  it("offers no Reset when no filter is on, as for an empty file", () => {
    renderWithContentEditorProviders(
      <ContentEditorQueuePanel
        segments={[]}
        selectedSegmentId=""
        onSelectSegment={vi.fn()}
        queueAdvanced={{ jobId: "job_1" }}
        onResetFilters={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Filters on" })).not.toBeInTheDocument();
  });

  it("says the filter hides every string when only the Filters dialog is set", () => {
    renderWithContentEditorProviders(
      <ContentEditorQueuePanel
        segments={[]}
        selectedSegmentId=""
        onSelectSegment={vi.fn()}
        queueAdvanced={{ comments: "with" }}
        onResetFilters={vi.fn()}
      />,
    );

    expect(screen.getByText("No segments match this filter.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Filters on" })).toHaveTextContent("1 more filter");
    expect(screen.getByRole("button", { name: "Reset filters" })).toBeInTheDocument();
  });
});
