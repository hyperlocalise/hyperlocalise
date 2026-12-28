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

import { act, cleanup, fireEvent } from "@testing-library/react";
import { runInAction } from "mobx";
import { observer } from "mobx-react-lite";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";

import { CONTENT_EDITOR_WORKSPACE_ID } from "./content-editor-workspace-dom";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { useContentEditorChromeHotkeys } from "./use-content-editor-chrome-hotkeys";
import { CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID } from "@/packages/content-editor/arranging-panels/layout-model";

type Workspace = ReturnType<typeof createCatWorkspace>;

const Hotkeys = observer(function Hotkeys({ workspace }: { workspace: Workspace }) {
  useContentEditorChromeHotkeys({ workspace, hasFilesPanel: true });
  return null;
});

function setup({ docked }: { docked: boolean }) {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  workspace.layout.openFamily("strings");
  workspace.layout.setHostMounted(docked);
  renderWithContentEditorProviders(<Hotkeys workspace={workspace} />);
  return workspace;
}

function press(init: KeyboardEventInit) {
  act(() => {
    fireEvent.keyDown(document.body, init);
    fireEvent.keyUp(document.body, init);
  });
}

describe("useContentEditorChromeHotkeys with the dockable workspace", () => {
  // Test files in a worker share storage, and a files panel another file left closed changes the
  // layout here.
  beforeEach(() => {
    localStorage.clear();
  });

  it("maximizes the centre and resets the layout", () => {
    const workspace = setup({ docked: true });

    press({ key: "Enter", code: "Enter", ctrlKey: true, altKey: true });
    expect(workspace.layout.pendingModel?.maximizedTabsetId).toBe(
      CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
    );

    workspace.layout.handleModelChanged(workspace.layout.pendingModel!, {
      reason: "set-model",
      isUserInteraction: false,
    });
    press({ key: "0", code: "Digit0", ctrlKey: true, altKey: true });
    expect(workspace.layout.pendingModel?.maximizedTabsetId).toBeUndefined();
  });

  it("numbers only the panels whose tab is on screen, so each number focuses one", () => {
    const workspace = setup({ docked: true });
    const views = [...workspace.layout.visibleViews];
    expect(views).toContain("grid");
    // The centre hides its tab bar while it holds one panel, so the grid's tab has no box.
    const element = document.createElement("div");
    element.id = CONTENT_EDITOR_WORKSPACE_ID;
    for (const view of views) {
      const tab = document.createElement("button");
      tab.dataset.tab = "";
      tab.dataset.tabId = view;
      tab.getClientRects = () =>
        (view === "grid" ? [] : [new DOMRect(0, 0, 10, 10)]) as unknown as DOMRectList;
      element.append(tab);
    }
    document.body.append(element);
    const shown = views.filter((view) => view !== "grid");
    const focused = () => (document.activeElement as HTMLElement | null)?.dataset.tabId;

    try {
      press({ key: "1", code: "Digit1", ctrlKey: true, altKey: true });
      expect(focused()).toBe(shown[0]);
      press({ key: "2", code: "Digit2", ctrlKey: true, altKey: true });
      expect(focused()).toBe(shown[1]);
    } finally {
      element.remove();
    }
  });

  it("toggles the bottom area, which the default layout doesn't have", () => {
    const workspace = setup({ docked: true });

    press({ key: "j", code: "KeyJ", ctrlKey: true });
    expect(workspace.layout.pendingModel).toBeNull();
  });

  it("tucks and reopens the right sidebar with the Details shortcut", () => {
    const workspace = setup({ docked: true });

    press({ key: "b", code: "KeyB", ctrlKey: true, altKey: true });
    expect(workspace.layout.pendingModel).not.toBeNull();
    workspace.layout.handleModelChanged(workspace.layout.pendingModel!, {
      reason: "set-model",
      isUserInteraction: false,
    });
    expect(workspace.layout.isSlotCollapsed("right")).toBe(true);
    expect(workspace.layout.isVisible("tm")).toBe(false);
  });

  it("opens the search box in a narrow workspace, over any open panel", () => {
    const workspace = setup({ docked: false });
    workspace.viewInputs.setCompact(true);
    workspace.viewInputs.setCompactTool("glossary");

    press({ key: "F", code: "KeyF", ctrlKey: true, shiftKey: true });
    expect(workspace.viewInputs.compactPanel).toBe("ai");
    expect(workspace.viewInputs.compactTool).toBeNull();
    expect(workspace.ui.tmSearchRequest).toEqual({ query: "", nonce: 1 });
  });

  it("opens the search box over a file preview, which has no tabs", () => {
    const workspace = setup({ docked: false });
    workspace.viewInputs.setCompact(true);
    runInAction(() => {
      workspace.fileContext = { ...workspace.fileContext, sourcePath: "banner.png" };
    });
    expect(workspace.compactShowsFilePane).toBe(true);

    press({ key: "F", code: "KeyF", ctrlKey: true, shiftKey: true });
    expect(workspace.viewInputs.compactTool).toBe("tm");
    expect(workspace.viewInputs.compactPanel).toBe("edit");
  });

  it("leaves the narrow workspace's tabs alone while the panels are docked", () => {
    const workspace = setup({ docked: true });

    press({ key: "F", code: "KeyF", ctrlKey: true, shiftKey: true });
    expect(workspace.viewInputs.compactPanel).toBe("edit");
    expect(workspace.viewInputs.compactTool).toBeNull();
  });

  it("leaves layout shortcuts off without docking", () => {
    const workspace = setup({ docked: false });

    press({ key: "Enter", code: "Enter", ctrlKey: true, altKey: true });
    press({ key: "0", code: "Digit0", ctrlKey: true, altKey: true });
    expect(workspace.layout.pendingModel).toBeNull();
  });

  it("lists the editor's shortcuts under ?, with docking ones only while docked", () => {
    setup({ docked: true });
    const ids = () =>
      shortcutStore.groups.flatMap((group) => group.shortcuts.map((shortcut) => shortcut.id));
    expect(ids()).toEqual(expect.arrayContaining(["approve", "searchStrings", "resetLayout"]));
    cleanup();
    setup({ docked: false });
    expect(ids()).toContain("approve");
    expect(ids()).not.toContain("resetLayout");
  });
});
