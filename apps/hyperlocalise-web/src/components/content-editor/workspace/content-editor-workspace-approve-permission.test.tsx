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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorQueueToolbarHost } from "@/components/content-editor/queue/content-editor-queue-toolbar-host";
import {
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";

// The grid's list is virtual and renders no rows without a real layout. Only the actions the
// grid hands to its rows matter here.
// The grid view builds a go-svc client for the Match % column; these tests render no AuthKit provider.
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: null, loading: false, accessToken: undefined }),
}));

vi.mock("@/components/content-editor/side-by-side/content-editor-side-by-side-panel", () => ({
  ContentEditorSideBySidePanel: ({
    focusedSegmentId,
    onApprove,
    onSaveDraft,
  }: {
    focusedSegmentId: string;
    onApprove?: (segmentId: string) => void;
    onSaveDraft?: (segmentId: string) => void;
  }) => (
    <div>
      {onApprove ? (
        <button type="button" onClick={() => onApprove(focusedSegmentId)}>
          Approve row
        </button>
      ) : null}
      {onSaveDraft ? (
        <button type="button" onClick={() => onSaveDraft(focusedSegmentId)}>
          Save row draft
        </button>
      ) : null}
    </div>
  ),
}));

function renderGrid(fileContext: { canApproveTranslations?: boolean }) {
  const state = createContentEditorWorkspaceState({
    selectedSegmentId: "seg-02",
    segments: contentEditorSegmentsFixture.filter((segment) =>
      ["seg-01", "seg-02"].includes(segment.id),
    ),
  });
  renderWithContentEditorProviders(
    <div style={{ height: "900px", width: "1280px" }}>
      <ContentEditorQueueToolbarHost />
      <ContentEditorWorkspaceContainer
        initialState={{ ...state, fileContext: { ...state.fileContext, ...fileContext } }}
        layoutPreset="sidebars"
        review={{ onApprove: vi.fn(), onSaveDraft: vi.fn() }}
        services={{ validateFormat: mockValidateFormat }}
      />
    </div>,
  );
}

async function selectLoadedStrings() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Select" }));
  await user.click(await screen.findByRole("button", { name: /^Select all loaded/ }));
  await screen.findByRole("button", { name: "Skip selected" });
}

describe("approving in the grid", () => {
  beforeEach(() => {
    localStorage.clear();
    // The first-run card is a modal; these tests are about the workspace behind it.
    markContentEditorFirstRunSeen();
  });

  it("offers Approve on rows and selected strings to someone who can approve", async () => {
    renderGrid({});

    expect(await screen.findByRole("button", { name: "Approve row" })).toBeInTheDocument();
    await selectLoadedStrings();
    expect(screen.getByRole("button", { name: "Approve selected" })).toBeInTheDocument();
  });

  it("offers only Save draft to someone who may edit but not approve", async () => {
    renderGrid({ canApproveTranslations: false });

    expect(await screen.findByRole("button", { name: "Save row draft" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve row" })).not.toBeInTheDocument();
    await selectLoadedStrings();
    expect(screen.queryByRole("button", { name: "Approve selected" })).not.toBeInTheDocument();
  });
});
