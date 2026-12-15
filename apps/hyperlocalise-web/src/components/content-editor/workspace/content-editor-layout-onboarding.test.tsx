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

import { CONTENT_EDITOR_NUDGE_TOAST_ID } from "./content-editor-layout-onboarding";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { ContentEditorWorkspaceHost } from "./content-editor-workspace-host";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import { createContentEditorLayoutPreset } from "./views/content-editor-layout-presets";
import type { ContentEditorViewId } from "./views/content-editor-view-registry";
import { replaceLayoutTabsets } from "./views/content-editor-workspace-layout-slots";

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

/** Clicks a tab of the right sidebar, as the workspace reports it. */
function selectRightTab(
  workspace: ReturnType<typeof createCatWorkspace>,
  view: ContentEditorViewId,
) {
  const model = replaceLayoutTabsets(workspace.layout.model!, (tabset) =>
    tabset.id === "right" ? { ...tabset, selectedId: view, collapsed: false } : tabset,
  );
  act(() =>
    workspace.layout.handleModelChanged(model, { reason: "select", isUserInteraction: true }),
  );
}

function lastToastFor(id: string) {
  return toast.mock.calls.filter(([, options]) => options?.id === id).at(-1);
}

describe("content editor layout onboarding", () => {
  beforeEach(() => {
    localStorage.clear();
    toast.mockClear();
  });

  it("asks how someone likes to work on their first visit, then tours the layout once", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();

    const picker = await screen.findByRole("dialog", { name: "How do you like to work?" });
    await user.click(within(picker).getByRole("button", { name: /^Review:/ }));

    await waitFor(() =>
      expect(workspace.layout.model).toEqual(createContentEditorLayoutPreset("review", "strings")),
    );
    expect(workspace.guidance.hasSeen(CONTENT_EDITOR_TIPS.firstRun)).toBe(true);

    expect(await screen.findByText("This is where you translate")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Your tools live in panels")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Change everything from View")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => expect(workspace.guidance.active).toBeNull());
    expect(workspace.guidance.hasSeen(CONTENT_EDITOR_TIPS.tour)).toBe(true);
  });

  it("keeps the layout when the first-run card is skipped, and reopens it from View", async () => {
    const user = userEvent.setup();
    const workspace = renderEditor();
    const before = workspace.layout.model;

    const picker = await screen.findByRole("dialog", { name: "How do you like to work?" });
    await user.click(within(picker).getByRole("button", { name: "Skip" }));
    expect(workspace.layout.model).toBe(before);
    // The tour still follows; skip it too.
    await user.click(await screen.findByRole("button", { name: "Skip tour" }));
    await waitFor(() => expect(workspace.guidance.active).toBeNull());

    await user.click(screen.getByRole("button", { name: "View options" }));
    screen.getByRole("menuitem", { name: "Help" }).focus();
    await user.keyboard("{ArrowRight}");
    await user.click(await screen.findByRole("menuitem", { name: "Change starting layout" }));
    expect(
      await screen.findByRole("dialog", { name: "How do you like to work?" }),
    ).toBeInTheDocument();
  });

  it("explains how to move tabs until a panel has been moved", async () => {
    markContentEditorFirstRunSeen();
    const workspace = renderEditor();
    expect(workspace.guidance.hasSeen(CONTENT_EDITOR_TIPS.tabTooltip)).toBe(false);

    act(() => workspace.layout.moveViewToSlot("qa", "bottom"));

    await waitFor(() =>
      expect(workspace.guidance.hasSeen(CONTENT_EDITOR_TIPS.tabTooltip)).toBe(true),
    );
  });

  it("offers once to show two panels side by side after switching between them", async () => {
    markContentEditorFirstRunSeen();
    const workspace = renderEditor();
    await waitFor(() => expect(workspace.layout.model).not.toBeNull());

    for (const view of ["qa", "tm", "qa"] as const) selectRightTab(workspace, view);
    expect(lastToastFor(CONTENT_EDITOR_NUDGE_TOAST_ID)).toBeUndefined();
    selectRightTab(workspace, "tm");

    const [text, options] = lastToastFor(CONTENT_EDITOR_NUDGE_TOAST_ID)!;
    expect(text).toBe("Switching between QA checks and TM a lot? Show them side by side.");
    expect(options.action.label).toBe("Show side by side");
    expect(options.cancel.label).toBe("Not now");

    act(() => {
      options.action.onClick();
    });
    await waitFor(() => {
      expect(workspace.layout.isVisible("tm")).toBe(true);
      expect(workspace.layout.isVisible("qa")).toBe(true);
    });
    expect(toast).toHaveBeenLastCalledWith(
      expect.stringMatching(/moved next to/),
      expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }),
    );

    // Never again for this pair.
    toast.mockClear();
    for (const view of ["qa", "tm", "qa", "tm", "qa"] as const) selectRightTab(workspace, view);
    expect(lastToastFor(CONTENT_EDITOR_NUDGE_TOAST_ID)).toBeUndefined();
  });
});
