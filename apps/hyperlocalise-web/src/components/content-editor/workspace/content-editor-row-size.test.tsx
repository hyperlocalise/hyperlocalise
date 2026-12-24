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
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { UserPreferences } from "@/lib/user-preferences/user-preferences";

import { ContentEditorDensityPrompt } from "./content-editor-density-prompt";
import { ContentEditorRowPreferencesSync } from "./content-editor-row-preferences";
import { ContentEditorRowSizeMenu } from "./content-editor-row-size-menu";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";

const account = vi.hoisted(() => ({
  isLoading: false,
  preferences: { editorDensity: "comfortable", editorOneLine: false } as Pick<
    UserPreferences,
    "editorDensity" | "editorOneLine"
  >,
  update: vi.fn(),
}));

vi.mock("@/components/user-preferences/user-preferences-provider", () => ({
  useOptionalUserPreferences: () => account,
  useEditorRowPreferences: () => (account.isLoading ? null : account.preferences),
}));

function renderWithWorkspace(ui: React.ReactNode) {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  return {
    workspace,
    ...renderWithContentEditorProviders(
      <ContentEditorWorkspaceContext.Provider value={workspace}>
        {ui}
      </ContentEditorWorkspaceContext.Provider>,
    ),
  };
}

describe("content editor row size", () => {
  beforeEach(() => {
    window.localStorage.clear();
    // The browser's copy of a Comfortable account.
    window.localStorage.setItem("content-editor-density:v1", "comfortable");
    account.isLoading = false;
    account.preferences = { editorDensity: "comfortable", editorOneLine: false };
    account.update = vi.fn().mockResolvedValue(undefined);
  });

  it("follows the account's settings once they load", () => {
    account.preferences = { editorDensity: "compact", editorOneLine: true };
    const { workspace } = renderWithWorkspace(<ContentEditorRowPreferencesSync />);

    expect(workspace.ui.density).toBe("compact");
    expect(workspace.ui.oneLine).toBe(true);
  });

  it("keeps this browser's settings while the account loads", () => {
    account.isLoading = true;
    window.localStorage.setItem("content-editor-density:v1", "comfortable");
    const { workspace } = renderWithWorkspace(<ContentEditorRowPreferencesSync />);

    expect(workspace.ui.density).toBe("comfortable");
  });

  it("changes the grid and saves to the account from the Row size menu", async () => {
    const user = userEvent.setup();
    const { workspace } = renderWithWorkspace(<ContentEditorRowSizeMenu />);

    await user.click(screen.getByRole("button", { name: "Row size" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Compact" }));

    expect(workspace.ui.density).toBe("compact");
    expect(account.update).toHaveBeenCalledWith({ editorDensity: "compact" });

    await user.click(screen.getByRole("button", { name: "Row size" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "One line per segment" }));

    expect(workspace.ui.oneLine).toBe(true);
    expect(account.update).toHaveBeenCalledWith({ editorOneLine: true });
  });

  it("does not save to the account before it loads", async () => {
    account.isLoading = true;
    const user = userEvent.setup();
    const { workspace } = renderWithWorkspace(<ContentEditorRowSizeMenu />);

    await user.click(screen.getByRole("button", { name: "Row size" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Compact" }));

    expect(workspace.ui.density).toBe("compact");
    expect(account.update).not.toHaveBeenCalled();
  });

  it("offers Compact rows to Comfortable accounts once", async () => {
    const user = userEvent.setup();
    const { workspace, unmount } = renderWithWorkspace(<ContentEditorDensityPrompt />);

    await user.click(screen.getByRole("button", { name: "Try it" }));

    expect(workspace.ui.density).toBe("compact");
    expect(account.update).toHaveBeenCalledWith({ editorDensity: "compact" });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Try it" })).not.toBeInTheDocument(),
    );
    unmount();

    renderWithWorkspace(<ContentEditorDensityPrompt />);
    expect(screen.queryByRole("button", { name: "Try it" })).not.toBeInTheDocument();
  });

  it("closes for good on Keep current without changing rows", async () => {
    const user = userEvent.setup();
    const { workspace, unmount } = renderWithWorkspace(<ContentEditorDensityPrompt />);

    await user.click(screen.getByRole("button", { name: "Keep current" }));

    expect(workspace.ui.density).toBe("comfortable");
    expect(account.update).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Keep current" })).not.toBeInTheDocument();
    unmount();

    renderWithWorkspace(<ContentEditorDensityPrompt />);
    expect(screen.queryByRole("button", { name: "Keep current" })).not.toBeInTheDocument();
  });

  it("does not show to accounts already on Compact or still loading", () => {
    account.preferences = { editorDensity: "compact", editorOneLine: false };
    const { unmount } = renderWithWorkspace(<ContentEditorDensityPrompt />);
    expect(screen.queryByRole("button", { name: "Try it" })).not.toBeInTheDocument();
    unmount();

    account.isLoading = true;
    account.preferences = { editorDensity: "comfortable", editorOneLine: false };
    renderWithWorkspace(<ContentEditorDensityPrompt />);
    expect(screen.queryByRole("button", { name: "Try it" })).not.toBeInTheDocument();
  });
});
