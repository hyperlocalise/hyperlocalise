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
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorLayoutMenu } from "./content-editor-layout-menu";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { ContentEditorWorkspaceHost } from "./content-editor-workspace-host";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import { createContentEditorLayoutPreset } from "./views/content-editor-layout-presets";

vi.mock("./views/content-editor-view-outlet", () => ({
  ContentEditorViewOutlet: ({ id }: { id: string }) => <div data-testid={`view-${id}`} />,
}));

const toast = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

function renderEditor() {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  renderWithContentEditorProviders(
    <ContentEditorWorkspaceContext.Provider value={workspace}>
      <ContentEditorLayoutMenu />
      <div style={{ width: 1200, height: 800 }}>
        <ContentEditorWorkspaceHost />
      </div>
    </ContentEditorWorkspaceContext.Provider>,
  );
  return workspace;
}

describe("content editor Layout menu", () => {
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

    await user.click(screen.getByRole("button", { name: "Layout" }));
    await user.click(screen.getByRole("menuitem", { name: /^Review/ }));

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

    await user.click(screen.getByRole("button", { name: "Layout" }));
    const qa = screen.getByRole("menuitemcheckbox", { name: "QA checks" });
    expect(qa.getAttribute("aria-checked")).toBe("false");
    // The centre's only surface can't be hidden.
    expect(
      screen.getByRole("menuitemcheckbox", { name: "Grid" }).getAttribute("aria-disabled"),
    ).toBe("true");

    await user.click(qa);
    await waitFor(() => expect(workspace.layout.isVisible("qa")).toBe(true));
  });

  it("locks the layout: tab close buttons go, but the panel menu still works", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();
    act(() => workspace.layout.openView("comments"));
    act(() => workspace.layout.moveViewToSlot("comments", "bottom"));
    await waitFor(() => expect(workspace.layout.slotOf("bottom")).toBe("bottom"));
    expect(screen.getByRole("button", { name: "Hide Comments" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Layout" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Lock layout" }));
    expect(workspace.layout.locked).toBe(true);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hide Comments" })).toBeNull());

    await user.click(screen.getByRole("button", { name: "Comments options" }));
    await user.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Hide" }));
    await waitFor(() => expect(workspace.layout.isHidden("comments")).toBe(true));
  });

  it("switches to Compact rows for the Grid presets, and offers All languages only with data", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();
    expect(workspace.ui.density).not.toBe("compact");

    await user.click(screen.getByRole("button", { name: "Layout" }));
    expect(screen.queryByRole("menuitem", { name: /^All languages/ })).toBeNull();
    await user.click(screen.getByRole("menuitem", { name: /^Grid \+ context/ }));
    await waitFor(() => expect(workspace.layout.slotOf("top")).toBe("top"));
    expect(workspace.ui.density).toBe("compact");
  });

  it("hides a panel from its ⋯ menu", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();

    await user.click(screen.getByRole("button", { name: "TM options" }));
    await user.click(screen.getByRole("menuitem", { name: "Hide" }));

    await waitFor(() => expect(workspace.layout.isHidden("tm")).toBe(true));
    expect(toast).toHaveBeenLastCalledWith(
      "TM hidden. Show it again from Layout.",
      expect.anything(),
    );
  });
});
