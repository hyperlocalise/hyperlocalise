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

import { screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import {
  ContentEditorWorkspaceHost,
  disableContentEditorLayoutDrop,
} from "./content-editor-workspace-host";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import {
  contentEditorLayoutStorageKey,
  createDefaultContentEditorLayout,
  type ContentEditorLayoutModel,
} from "@/packages/content-editor/arranging-panels/layout-model";

vi.mock("./views/content-editor-view-outlet", () => ({
  ContentEditorViewOutlet: ({ id }: { id: string }) => <div data-testid={`view-${id}`} />,
}));

function renderHost() {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  renderWithContentEditorProviders(
    <ContentEditorWorkspaceContext.Provider value={workspace}>
      <div style={{ width: 1200, height: 800 }}>
        <ContentEditorWorkspaceHost />
      </div>
    </ContentEditorWorkspaceContext.Provider>,
  );
  return workspace;
}

function collapseRight(model: ContentEditorLayoutModel): ContentEditorLayoutModel {
  const copy: ContentEditorLayoutModel = JSON.parse(JSON.stringify(model));
  if (copy.root.type === "split") {
    for (const child of copy.root.children) {
      if (child.type === "tabset" && child.id === "right") child.collapsed = true;
    }
  }
  return copy;
}

function popoutOf(view: "key" | "tm"): ContentEditorLayoutModel {
  return {
    version: 1,
    root: {
      type: "tabset",
      id: `popout-${view}`,
      selectedId: view,
      tabs: [{ id: view, title: view, data: { view } }],
    },
  };
}

describe("ContentEditorWorkspaceHost", () => {
  beforeEach(() => {
    localStorage.clear();
    // The first-run card is a modal; these tests are about what's behind it.
    markContentEditorFirstRunSeen();
  });

  it("fetches for the views the docking layout shows", () => {
    const workspace = createCatWorkspace(createContentEditorWorkspaceState());
    workspace.layout.openFamily("strings");
    expect([...workspace.visibleViews].sort()).toEqual(["files", "grid", "tm"]);

    workspace.layout.handleModelChanged(collapseRight(workspace.layout.model!), {
      reason: "collapse",
      isUserInteraction: true,
    });
    expect([...workspace.visibleViews]).toEqual(["files", "grid"]);
  });

  it("keeps fetching for views popped out into another window", () => {
    const workspace = createCatWorkspace(createContentEditorWorkspaceState());
    workspace.layout.openFamily("strings");
    workspace.layout.handleModelChanged(collapseRight(workspace.layout.model!), {
      reason: "collapse",
      isUserInteraction: true,
    });

    workspace.layout.handlePopoutModelChanged("popout-1", popoutOf("key"));
    expect([...workspace.visibleViews].sort()).toEqual(["files", "grid", "key"]);

    workspace.layout.handlePopoutClosed("popout-1");
    expect([...workspace.visibleViews]).toEqual(["files", "grid"]);
  });

  it("renders today's arrangement: the grid, with the Details tools beside it", () => {
    const workspace = renderHost();

    expect(workspace.layout.family).toBe("strings");
    expect(screen.getByTestId("view-grid")).toBeTruthy();
    expect(screen.getByTestId("view-tm")).toBeTruthy();
    // Lazy: background tabs don't mount.
    expect(screen.queryByTestId("view-context")).toBeNull();
    expect(screen.getByRole("tab", { name: /Translation memory|TM/i })).toBeTruthy();
  });

  it("restores a saved layout and falls back from a corrupt one", () => {
    localStorage.setItem(
      contentEditorLayoutStorageKey("strings"),
      JSON.stringify(collapseRight(createDefaultContentEditorLayout("strings"))),
    );
    const restored = renderHost();
    expect(restored.layout.visibleViews).toEqual(["files", "grid"]);
    expect(screen.queryByTestId("view-tm")).toBeNull();
  });

  it("falls back to the default layout when the saved one is corrupt", () => {
    localStorage.setItem(contentEditorLayoutStorageKey("strings"), "{not json");
    const workspace = renderHost();
    expect(workspace.layout.model).toEqual(createDefaultContentEditorLayout("strings"));
    expect(screen.getByTestId("view-grid")).toBeTruthy();
  });

  it("applies programmatic changes and mirrors them back into the store", async () => {
    const workspace = renderHost();

    act(() => {
      workspace.layout.requestModel(collapseRight(workspace.layout.model!));
    });

    await waitFor(() => expect(workspace.layout.pendingModel).toBeNull());
    expect(workspace.layout.isVisible("tm")).toBe(false);
    expect(workspace.layout.revision).toBe(1);

    act(() => workspace.layout.undo());
    await waitFor(() => expect(workspace.layout.isVisible("tm")).toBe(true));
  });

  it("points each sidebar's collapse arrow at its side after the sidebars swap", async () => {
    const workspace = renderHost();
    const arrows = () =>
      screen
        .getAllByRole("button", { name: "Collapse panel" })
        .map((button) => button.querySelector("path")?.getAttribute("d"));
    const before = arrows();
    expect(before).toHaveLength(2);
    expect(before[0]).not.toBe(before[1]);

    const swapped: ContentEditorLayoutModel = JSON.parse(JSON.stringify(workspace.layout.model));
    if (swapped.root.type === "split") swapped.root.children.reverse();
    act(() => workspace.layout.requestModel(swapped));

    await waitFor(() => expect(workspace.layout.slotOf("right")).toBe("left"));
    expect(arrows()).toEqual(before);
  });

  it("puts the files panel and Details tools in icon rails the toggles act on", async () => {
    const workspace = renderHost();

    expect(workspace.layout.hostMounted).toBe(true);
    expect(screen.getByTestId("view-files")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Files" })).toBeTruthy();
    // An open sidebar's panel is named in its header, beside « and ⋯.
    expect(screen.getByRole("heading", { name: "Files" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Collapse panel" })).toHaveLength(2);

    act(() => workspace.ui.toggleFilesPanel());
    await waitFor(() => expect(workspace.layout.isVisible("files")).toBe(false));
    expect(workspace.ui.filesPanelCollapsed).toBe(true);
    // The rail stays, so the panel can come back.
    expect(screen.getByRole("tab", { name: "Files" })).toBeTruthy();
  });

  it("keeps tools out of the centre's tab list", () => {
    const base = {
      isCopy: false,
      model: createDefaultContentEditorLayout("strings"),
      source: "local" as const,
      sourceInfo: undefined,
      sourceWorkspaceId: undefined,
      tab: undefined,
      tabset: undefined,
    };
    expect(
      disableContentEditorLayoutDrop({ ...base, target: { tabsetId: "center", index: 0 } }),
    ).toBe(true);
    expect(
      disableContentEditorLayoutDrop({ ...base, target: { tabsetId: "center", region: "center" } }),
    ).toBe(true);
    expect(
      disableContentEditorLayoutDrop({ ...base, target: { tabsetId: "center", region: "bottom" } }),
    ).toBe(false);
    expect(disableContentEditorLayoutDrop({ ...base, target: { edge: "left" } })).toBe(false);
  });
});
