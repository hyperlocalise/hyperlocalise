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

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { UserPreferences } from "@/lib/user-preferences/user-preferences";

import { ContentEditorViewMenu } from "@/components/content-editor/queue/content-editor-view-menu";

import { ContentEditorDensityPrompt } from "./content-editor-density-prompt";
import {
  ContentEditorRowPreferencesSync,
  ContentEditorTextSizeShortcuts,
} from "./content-editor-row-preferences";
import { ContentEditorRowSizeMenu } from "./content-editor-row-size-menu";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";

const account = vi.hoisted(() => ({
  isLoading: false,
  preferences: { editorDensity: "comfortable", editorOneLine: false, editorTextSize: 100 } as Pick<
    UserPreferences,
    "editorDensity" | "editorOneLine" | "editorTextSize"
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
    account.preferences = {
      editorDensity: "comfortable",
      editorOneLine: false,
      editorTextSize: 100,
    };
    account.update = vi.fn().mockResolvedValue(undefined);
  });

  it("follows the account's settings once they load", () => {
    account.preferences = { editorDensity: "compact", editorOneLine: true, editorTextSize: 100 };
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
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "One line per string" }));

    expect(workspace.ui.oneLine).toBe(true);
    expect(account.update).toHaveBeenCalledWith({ editorOneLine: true });
  });

  it("follows the account's text size", () => {
    account.preferences = { ...account.preferences, editorTextSize: 150 };
    const { workspace } = renderWithWorkspace(<ContentEditorRowPreferencesSync />);

    expect(workspace.ui.textSize).toBe(150);
  });

  it("changes the text size from the Row size menu and saves it to the account", async () => {
    const user = userEvent.setup();
    const { workspace } = renderWithWorkspace(<ContentEditorRowSizeMenu />);

    await user.click(screen.getByRole("button", { name: "Row size" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "125%" }));

    expect(workspace.ui.textSize).toBe(125);
    expect(account.update).toHaveBeenCalledWith({ editorTextSize: 125 });
  });

  it("steps the text size in the View menu, which stays open", async () => {
    const user = userEvent.setup();
    const { workspace } = renderWithWorkspace(<ContentEditorViewMenu />);
    act(() => workspace.layout.setHostMounted(true));

    await user.click(screen.getByRole("button", { name: "View options" }));
    const stepper = within(await screen.findByRole("group", { name: "Text size" }));
    expect(stepper.getByRole("button", { name: "Smaller text" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(stepper.getByRole("button", { name: "Larger text" }));
    await user.click(stepper.getByRole("button", { name: "Larger text" }));
    expect(workspace.ui.textSize).toBe(125);
    expect(account.update).toHaveBeenLastCalledWith({ editorTextSize: 125 });

    await user.click(stepper.getByRole("button", { name: "Reset text size, now 125%" }));
    expect(workspace.ui.textSize).toBe(100);
    expect(account.update).toHaveBeenLastCalledWith({ editorTextSize: 100 });
  });

  it.each([
    { keyboard: "US", larger: [">", "Period"], smaller: ["<", "Comma"] },
    { keyboard: "German", larger: [":", "Period"], smaller: [";", "Comma"] },
  ] as const)(
    "steps the text size from a $keyboard keyboard while typing, up to 200%",
    ({ larger, smaller }) => {
      const { workspace } = renderWithWorkspace(
        <>
          <textarea />
          <ContentEditorTextSizeShortcuts />
        </>,
      );
      const field = screen.getByRole("textbox");
      const press = ([key, code]: readonly [string, string]) =>
        fireEvent.keyDown(field, { key, code, ctrlKey: true, shiftKey: true });

      press(larger);
      expect(workspace.ui.textSize).toBe(110);
      expect(account.update).toHaveBeenLastCalledWith({ editorTextSize: 110 });
      expect(screen.getByRole("status")).toHaveTextContent("Text size 110%");
      press(smaller);
      press(smaller);
      expect(workspace.ui.textSize).toBe(100);

      for (let step = 0; step < 7; step++) press(larger);
      expect(workspace.ui.textSize).toBe(200);
      expect(account.update).toHaveBeenCalledTimes(7);
    },
  );

  it("goes by the typed full stop, which a French keyboard has in the comma's place", () => {
    const { workspace } = renderWithWorkspace(<ContentEditorTextSizeShortcuts />);

    fireEvent.keyDown(document.body, { key: ".", code: "Comma", ctrlKey: true, shiftKey: true });
    expect(workspace.ui.textSize).toBe(110);
  });

  it("leaves the browser's zoom and a US keyboard's semicolon alone", () => {
    const { workspace } = renderWithWorkspace(<ContentEditorTextSizeShortcuts />);

    for (const [key, code] of [
      ["+", "Equal"],
      [":", "Semicolon"],
    ]) {
      fireEvent.keyDown(document.body, { key, code, ctrlKey: true, shiftKey: true });
    }
    expect(workspace.ui.textSize).toBe(100);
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
    account.preferences = { editorDensity: "compact", editorOneLine: false, editorTextSize: 100 };
    const { unmount } = renderWithWorkspace(<ContentEditorDensityPrompt />);
    expect(screen.queryByRole("button", { name: "Try it" })).not.toBeInTheDocument();
    unmount();

    account.isLoading = true;
    account.preferences = {
      editorDensity: "comfortable",
      editorOneLine: false,
      editorTextSize: 100,
    };
    renderWithWorkspace(<ContentEditorDensityPrompt />);
    expect(screen.queryByRole("button", { name: "Try it" })).not.toBeInTheDocument();
  });
});
