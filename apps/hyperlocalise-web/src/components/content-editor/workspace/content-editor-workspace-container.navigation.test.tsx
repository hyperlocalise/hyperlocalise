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

import type { ReactElement } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import {
  renderWithContentEditorProviders,
  typeIntoActiveContentEditorTarget,
} from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorQueueToolbarHost } from "@/components/content-editor/queue/content-editor-queue-toolbar-host";
import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";

const ROW_HEIGHT = 88;

type MockVirtualizer = {
  getVirtualItems: () => Array<{
    index: number;
    start: number;
    end: number;
    size: number;
    key: number;
    lane: number;
  }>;
  getTotalSize: () => number;
  scrollToIndex: (index: number, options: { align: string }) => void;
  measureElement: () => undefined;
};

const virtualizerByCount = new Map<number, MockVirtualizer>();

beforeEach(() => {
  virtualizerByCount.clear();
  localStorage.clear();
  // The first-run card is a modal; these tests are about the workspace behind it.
  markContentEditorFirstRunSeen();
});

// The grid view builds a go-svc client for the Match % column; these tests render no AuthKit provider.
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: null, loading: false, accessToken: undefined }),
}));

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: (options: { count: number; estimateSize?: () => number }) => {
    const rowHeight = options.estimateSize?.() ?? ROW_HEIGHT;
    const count = options.count ?? 0;

    const cached = virtualizerByCount.get(count);
    if (cached) {
      return cached;
    }

    const virtualItems = Array.from({ length: count }, (_, index) => ({
      index,
      start: index * rowHeight,
      end: (index + 1) * rowHeight,
      size: rowHeight,
      key: index,
      lane: 0,
    }));

    const virtualizer: MockVirtualizer = {
      getVirtualItems: () => virtualItems,
      getTotalSize: () => count * rowHeight,
      scrollToIndex: vi.fn(),
      measureElement: () => undefined,
    };

    virtualizerByCount.set(count, virtualizer);
    return virtualizer;
  },
}));

async function waitForTargetEditor() {
  return waitFor(() =>
    document.querySelector('[aria-label="Target translation"][contenteditable="true"]'),
  );
}

function createUiCatWorkspaceState() {
  return createContentEditorWorkspaceState({
    selectedSegmentId: "seg-02",
    segments: contentEditorSegmentsFixture.filter((segment) =>
      ["seg-01", "seg-02", "seg-03"].includes(segment.id),
    ),
  });
}

function renderCatWorkspace(ui: ReactElement) {
  return renderWithContentEditorProviders(
    <div style={{ height: "900px", width: "1280px" }} className="bg-background text-foreground">
      <ContentEditorQueueToolbarHost />
      {ui}
    </div>,
  );
}

/** The Visual layout keeps the grid in a tab beside the file preview; open it to pick strings. */
async function openStringsList(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("tab", { name: "Grid" }));
}

/** A string's translation cell in the grid, which selects the string; found by its source text. */
function getQueueSegmentButton(sourceText: string) {
  const segment = contentEditorSegmentsFixture.find((item) => item.sourceText === sourceText);
  expect(segment?.targetText).toBeTruthy();
  const [cell] = screen.getAllByRole("button", { name: segment!.targetText });
  return cell as HTMLElement;
}

describe("ContentEditorWorkspaceContainer queue navigation", () => {
  it("selects another segment from the queue", async () => {
    const user = userEvent.setup();
    const onSelectSegment = vi.fn();

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        navigation={{ onSelectSegment }}
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    await openStringsList(user);
    await user.click(getQueueSegmentButton("Reviews awaiting approval"));

    expect(onSelectSegment).toHaveBeenCalledWith("seg-01");
  });

  it("removes filtered-out queue rows when the server snapshot refreshes", async () => {
    const user = userEvent.setup();
    const initialState = createUiCatWorkspaceState();
    const filteredState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [
        {
          id: "seg-01",
          index: 1,
          key: "reviews.awaitingApproval",
          sourceText: "Reviews awaiting approval",
        },
      ],
    });
    const view = renderCatWorkspace(
      <ContentEditorWorkspaceContainer initialState={initialState} layoutPreset="visual" />,
    );
    await openStringsList(user);

    expect(
      screen.getAllByText("Dashboard card showing how many reviews still need approval.").length,
    ).toBeGreaterThan(0);

    view.rerender(
      <div style={{ height: "900px", width: "1280px" }} className="bg-background text-foreground">
        <ContentEditorWorkspaceContainer
          initialState={initialState}
          layoutPreset="visual"
          queueSnapshot={filteredState}
        />
      </div>,
    );

    await waitFor(() => {
      expect(
        screen.queryAllByText("Dashboard card showing how many reviews still need approval."),
      ).toHaveLength(0);
    });
    expect(screen.getAllByText("Reviews awaiting approval").length).toBeGreaterThan(0);
  });

  it("switches queue segments without prompting when the current segment is dirty", async () => {
    const user = userEvent.setup();
    const onSelectSegment = vi.fn();

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        navigation={{ onSelectSegment }}
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    await waitForTargetEditor();
    typeIntoActiveContentEditorTarget(" unsaved");

    await openStringsList(user);
    await user.click(getQueueSegmentButton("Reviews awaiting approval"));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onSelectSegment).toHaveBeenCalledWith("seg-01");
  });

  it("applies a local queue filter without prompting when it hides the dirty segment", async () => {
    const user = userEvent.setup();

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="sidebars"
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    await waitForTargetEditor();
    typeIntoActiveContentEditorTarget(" unsaved");
    await user.click(await screen.findByRole("button", { name: /^Filter queue/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Status" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Approved" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Status: Approved. Change" })).toBeInTheDocument();
  });
});

describe("ContentEditorWorkspaceContainer grid approve", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
  });

  it("approves a dirty segment without opening the unsaved navigation dialog", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue("reviewed");

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="sidebars"
        review={{ onApprove }}
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    await waitForTargetEditor();
    typeIntoActiveContentEditorTarget(" unsaved");

    const approveButton = await screen.findByRole("button", { name: /Approve/i });
    await waitFor(() => expect(approveButton).not.toBeDisabled());
    await user.click(approveButton);

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(onApprove).toHaveBeenCalledWith(
        "seg-02",
        expect.stringContaining(" unsaved"),
        expect.objectContaining({ formatChecks: expect.any(Array) }),
      ),
    );
  });
});
