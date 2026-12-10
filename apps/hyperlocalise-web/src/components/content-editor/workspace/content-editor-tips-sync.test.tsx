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

import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorTipsSync } from "./content-editor-tips-sync";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { CONTENT_EDITOR_TIP_STORAGE_PREFIX } from "./store/content-editor-guidance-store";

const account = vi.hoisted(() => ({
  isLoading: false,
  preferences: { editorTipsSeen: [] as readonly string[] },
  update: vi.fn(),
}));

vi.mock("@/components/user-preferences/user-preferences-provider", () => ({
  useOptionalUserPreferences: () => account,
}));

function renderSync() {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  const view = renderWithContentEditorProviders(
    <ContentEditorWorkspaceContext.Provider value={workspace}>
      <ContentEditorTipsSync />
    </ContentEditorWorkspaceContext.Provider>,
  );
  return { workspace, ...view };
}

describe("ContentEditorTipsSync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    account.isLoading = false;
    account.preferences = { editorTipsSeen: [] };
    account.update = vi.fn().mockResolvedValue(undefined);
  });

  it("counts tips the account has seen as seen in this browser", () => {
    account.preferences = { editorTipsSeen: ["tour", "first_run"] };
    const { workspace } = renderSync();

    expect(workspace.guidance.hasSeen("tour")).toBe(true);
    expect(window.localStorage.getItem(`${CONTENT_EDITOR_TIP_STORAGE_PREFIX}tour`)).toBe("seen");
    expect(account.update).not.toHaveBeenCalled();
  });

  it("adds tips seen here, before and during the visit, to the account", async () => {
    account.preferences = { editorTipsSeen: ["tour"] };
    window.localStorage.setItem(`${CONTENT_EDITOR_TIP_STORAGE_PREFIX}drag_hint`, "seen");
    const { workspace } = renderSync();

    await waitFor(() =>
      expect(account.update).toHaveBeenCalledWith({ editorTipsSeen: ["tour", "drag_hint"] }),
    );

    act(() => workspace.guidance.markSeen("nudge:grid+qa"));
    await waitFor(() =>
      expect(account.update).toHaveBeenLastCalledWith({
        editorTipsSeen: ["tour", "nudge:grid+qa"],
      }),
    );
  });

  it("sends each tip once a visit, so a failed save doesn't retry in a loop", async () => {
    account.update = vi.fn().mockRejectedValue(new Error("offline"));
    window.localStorage.setItem(`${CONTENT_EDITOR_TIP_STORAGE_PREFIX}tour`, "seen");
    const { rerender, workspace } = renderSync();
    await waitFor(() => expect(account.update).toHaveBeenCalledTimes(1));

    // The provider rolls back to a fresh copy of the same list.
    account.preferences = { editorTipsSeen: [] };
    rerender(
      <ContentEditorWorkspaceContext.Provider value={workspace}>
        <ContentEditorTipsSync />
      </ContentEditorWorkspaceContext.Provider>,
    );
    await act(async () => {});
    expect(account.update).toHaveBeenCalledTimes(1);
  });

  it("waits for the account to load", () => {
    account.isLoading = true;
    window.localStorage.setItem(`${CONTENT_EDITOR_TIP_STORAGE_PREFIX}tour`, "seen");
    renderSync();
    expect(account.update).not.toHaveBeenCalled();
  });
});
