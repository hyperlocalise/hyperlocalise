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

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { ContentEditorViewMenu } from "@/components/content-editor/queue/content-editor-view-menu";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorWorkspaceUiStore } from "./store/content-editor-workspace-ui-store";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { ContentEditorWorkspaceHost } from "./content-editor-workspace-host";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import { createContentEditorLayoutPreset } from "@/packages/content-editor/arranging-panels/starting-layouts";

vi.mock("./views/content-editor-view-outlet", () => ({
  ContentEditorViewOutlet: ({ id }: { id: string }) => <div data-testid={`view-${id}`} />,
}));

const toast = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

function renderEditor() {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  renderWithContentEditorProviders(
    <ContentEditorWorkspaceContext.Provider value={workspace}>
      <ContentEditorViewMenu />
      <div style={{ width: 1200, height: 800 }}>
        <ContentEditorWorkspaceHost />
      </div>
    </ContentEditorWorkspaceContext.Provider>,
  );
  return workspace;
}

type User = ReturnType<typeof userEvent.setup>;

/** The display menu, where the docked workspace's layout lives. */
async function openLayoutMenu(user: User) {
  await user.click(screen.getByRole("button", { name: "View options" }));
}

describe("content editor View menu's layout items", () => {
  beforeEach(() => {
    localStorage.clear();
    // The first-run card is a modal; these tests are about what's behind it.
    markContentEditorFirstRunSeen();
    toast.mockClear();
    toast.dismiss.mockClear();
  });

  it("picks a starting layout, with an undo toast", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();

    await openLayoutMenu(user);
    await user.click(await screen.findByRole("radio", { name: /^Review/ }));

    await waitFor(() =>
      expect(workspace.layout.model).toEqual(createContentEditorLayoutPreset("review", "strings")),
    );
    expect(toast).toHaveBeenLastCalledWith(
      "Layout changed to Review",
      expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }),
    );

    const [, options] = toast.mock.lastCall!;
    act(() => {
      options.action.onClick();
    });
    await waitFor(() => expect(workspace.layout.slotOf("right")).toBe("right"));
    expect(workspace.layout.isVisible("files")).toBe(true);
  });

  it("lists every panel, hidden ones unchecked, and shows a hidden one again", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();

    act(() => workspace.layout.hideView("qa"));
    await waitFor(() => expect(workspace.layout.isHidden("qa")).toBe(true));

    await openLayoutMenu(user);
    expect(await screen.findByText("Panels")).toBeTruthy();
    const qa = await screen.findByRole("button", { name: "QA checks" });
    expect(qa.getAttribute("aria-pressed")).toBe("false");
    // The centre's only surface can't be hidden.
    expect(screen.getByRole("button", { name: "Grid" })).toBeDisabled();

    await user.click(qa);
    await waitFor(() => expect(workspace.layout.isVisible("qa")).toBe(true));
  });

  it("keeps row size on the first level and shows Undo only when there is a change", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();

    await openLayoutMenu(user);
    const rowSize = screen.getByRole("combobox", { name: "Row size" });
    expect(within(rowSize).getByRole("option", { name: "Compact" })).toBeTruthy();
    await screen.findByRole("button", { name: "Reset layout" });
    expect(screen.queryByRole("button", { name: "Undo layout change" })).toBeNull();
    await user.keyboard("{Escape}");

    act(() => workspace.layout.hideView("qa"));
    await waitFor(() => expect(workspace.layout.canUndo).toBe(true));
    await openLayoutMenu(user);
    await user.click(await screen.findByRole("button", { name: "Undo layout change" }));
    await waitFor(() => expect(workspace.layout.isHidden("qa")).toBe(false));
  });

  it("marks spaces and line breaks, and remembers it in this browser", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();

    await openLayoutMenu(user);
    await user.click(await screen.findByRole("switch", { name: "Spaces and line breaks" }));
    expect(workspace.ui.showSpaces).toBe(true);
    expect(new ContentEditorWorkspaceUiStore().showSpaces).toBe(true);
  });

  it("locks the layout: tab close buttons go, but the panel menu still works", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();
    act(() => workspace.layout.openView("comments"));
    act(() => workspace.layout.moveViewToSlot("comments", "bottom"));
    await waitFor(() => expect(workspace.layout.slotOf("bottom")).toBe("bottom"));
    expect(screen.getByRole("button", { name: "Hide Comments" })).toBeTruthy();

    await openLayoutMenu(user);
    await user.click(await screen.findByRole("switch", { name: "Lock layout" }));
    expect(workspace.layout.locked).toBe(true);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hide Comments" })).toBeNull());

    await user.click(screen.getByRole("button", { name: "Comments options" }));
    await user.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Hide" }));
    await waitFor(() => expect(workspace.layout.isHidden("comments")).toBe(true));
  });

  it("offers the starting layouts by their view names, and Multilingual only with data", async () => {
    const user = userEvent.setup();
    renderEditor();

    await openLayoutMenu(user);
    await screen.findByRole("radio", { name: "Side by side" });
    for (const name of ["Grid + context", "Review", "File view"]) {
      expect(screen.getByRole("radio", { name })).toBeTruthy();
    }
    // Side by side already shows the grid, so there is no separate Grid layout.
    expect(screen.queryByRole("radio", { name: "Grid" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Multilingual" })).toBeNull();
  });

  it("hides a panel from its ⋯ menu", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();

    await user.click(screen.getByRole("button", { name: "TM options" }));
    await user.click(screen.getByRole("menuitem", { name: "Hide" }));

    await waitFor(() => expect(workspace.layout.isHidden("tm")).toBe(true));
    expect(toast).toHaveBeenLastCalledWith(
      "TM hidden. Show it again from View.",
      expect.anything(),
    );
  });
});
