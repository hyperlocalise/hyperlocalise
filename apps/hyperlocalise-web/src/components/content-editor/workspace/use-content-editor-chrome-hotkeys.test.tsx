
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

import { act, fireEvent, render } from "@testing-library/react";
import { observer } from "mobx-react-lite";
import { describe, expect, it } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";

import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { useContentEditorChromeHotkeys } from "./use-content-editor-chrome-hotkeys";
import { CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID } from "./views/content-editor-workspace-layout-model";

type Workspace = ReturnType<typeof createCatWorkspace>;

const Hotkeys = observer(function Hotkeys({ workspace }: { workspace: Workspace }) {
  useContentEditorChromeHotkeys({ workspace, hasFilesPanel: true });
  return null;
});

function setup({ docked }: { docked: boolean }) {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  workspace.ui.setViewMode("side-by-side");
  workspace.ui.setDockingWorkspaceEnabled(docked);
  workspace.layout.openFamily("strings");
  render(<Hotkeys workspace={workspace} />);
  return workspace;
}

function press(init: KeyboardEventInit) {
  act(() => {
    fireEvent.keyDown(document.body, init);
    fireEvent.keyUp(document.body, init);
  });
}

describe("useContentEditorChromeHotkeys with the dockable workspace", () => {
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

  it("toggles the right area instead of the old Details panel", () => {
    const workspace = setup({ docked: true });
    const detailsCollapsed = workspace.ui.detailsPanelCollapsed;

    press({ key: "b", code: "KeyB", ctrlKey: true, altKey: true });
    expect(workspace.ui.detailsPanelCollapsed).toBe(detailsCollapsed);
    expect(workspace.layout.pendingModel).not.toBeNull();
  });

  it("falls back to the files panel when the layout has no left area", () => {
    const workspace = setup({ docked: true });
    const filesCollapsed = workspace.ui.filesPanelCollapsed;

    press({ key: "b", code: "KeyB", ctrlKey: true });
    expect(workspace.ui.filesPanelCollapsed).toBe(!filesCollapsed);
    expect(workspace.layout.pendingModel).toBeNull();
  });

  it("leaves layout shortcuts off without docking", () => {
    const workspace = setup({ docked: false });

    press({ key: "Enter", code: "Enter", ctrlKey: true, altKey: true });
    press({ key: "0", code: "Digit0", ctrlKey: true, altKey: true });
    expect(workspace.layout.pendingModel).toBeNull();
  });
});
