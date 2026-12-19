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

import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { ContentEditorWorkspaceContext } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { createCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";

import { ContentEditorGroupingProvider } from "@/components/content-editor/groups/content-editor-grouping-context";

import { applyContentEditorLayoutPreset } from "@/components/content-editor/workspace/store/content-editor-layout-store.fixture";

import { ContentEditorQueueToolbarConnected } from "./content-editor-queue-toolbar-connected";
import { CAT_QUEUE_TOOLBAR_HOST_ID } from "./content-editor-queue-toolbar-host";

describe("ContentEditorQueueToolbarConnected", () => {
  it("names the language on bulk approve only in the multilingual layout", () => {
    const workspace = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        fileContext: { targetLocale: "de-DE" },
      }),
    );
    workspace.setSelectionMode(true, { persist: false });
    workspace.toggleSegmentChecked("seg-02", true);
    applyContentEditorLayoutPreset(workspace.layout, "all-languages");

    renderWithContentEditorProviders(
      <ContentEditorWorkspaceContext.Provider value={workspace}>
        <ContentEditorQueueToolbarConnected onBulkApprove={vi.fn()} />
      </ContentEditorWorkspaceContext.Provider>,
    );

    expect(screen.getByRole("button", { name: "Approve in German (Germany)" })).toBeInTheDocument();

    act(() => applyContentEditorLayoutPreset(workspace.layout, "sidebars"));

    expect(screen.getByRole("button", { name: "Approve selected" })).toBeInTheDocument();
  });

  describe("in File view", () => {
    afterEach(() => {
      document.getElementById(CAT_QUEUE_TOOLBAR_HOST_ID)?.remove();
    });

    function renderOfficeFileView(grouping: boolean) {
      const host = document.createElement("div");
      host.id = CAT_QUEUE_TOOLBAR_HOST_ID;
      document.body.append(host);
      const workspace = createCatWorkspace(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-02",
          fileContext: { sourcePath: "help-center-faq.docx" },
        }),
      );
      applyContentEditorLayoutPreset(workspace.layout, "visual", "visual");
      const changeView = vi.fn();
      const toolbar = (
        <ContentEditorWorkspaceContext.Provider value={workspace}>
          <ContentEditorQueueToolbarConnected onBulkApprove={vi.fn()} />
        </ContentEditorWorkspaceContext.Provider>
      );
      renderWithContentEditorProviders(
        grouping ? (
          <ContentEditorGroupingProvider
            value={{
              view: "individual",
              preference: null,
              changeView,
              client: {} as GoSvcClient,
              organizationSlug: "acme",
              projectId: "p1",
              sourcePath: "help-center-faq.docx",
              canEdit: true,
              saveVariant: vi.fn(),
            }}
          >
            {toolbar}
          </ContentEditorGroupingProvider>
        ) : (
          toolbar
        ),
      );
      return { changeView, host };
    }

    // Repeated Word paragraphs are edited in File view, beside the document. Merging them
    // there must stay possible, or an edit to one copy never reaches the others.
    it("offers Merge identical strings for an Office file", async () => {
      const { changeView, host } = renderOfficeFileView(true);
      const user = userEvent.setup();

      const trigger = await screen.findByRole("button", { name: "View options" });
      expect(host).toContainElement(trigger);
      expect(screen.queryByRole("button", { name: "Approve selected" })).not.toBeInTheDocument();

      await user.click(trigger);
      await user.selectOptions(
        await screen.findByRole("combobox", { name: "Grouping" }),
        "Merge identical strings",
      );
      expect(changeView).toHaveBeenCalledWith("grouped");
    });

    it("shows nothing when the file cannot group", async () => {
      renderOfficeFileView(false);
      await act(async () => {});
      expect(screen.queryByRole("button", { name: "View options" })).not.toBeInTheDocument();
    });
  });
});
