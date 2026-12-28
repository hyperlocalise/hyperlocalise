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
import { describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { ContentEditorWorkspaceContext } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { createCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";
import { ContentEditorPageHeader, type ContentEditorPageBack } from "./content-editor-page-header";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn() }),
}));

describe("ContentEditorPageHeader", () => {
  const defaultActions = {
    onSelectFile: vi.fn(),
    onLocaleChange: vi.fn(),
  };

  it("keeps the header file picker for narrow screens, beside the docked files panel", () => {
    const state = createContentEditorWorkspaceState();
    const orchestrator = createCatWorkspace(state);
    orchestrator.page.files = [
      { sourcePath: "assets/logo.png", targetLocales: ["fr"], stringCount: 1 } as never,
    ];

    renderWithContentEditorProviders(
      <ContentEditorWorkspaceContext.Provider value={orchestrator}>
        <ContentEditorPageHeader actions={defaultActions} />
      </ContentEditorWorkspaceContext.Provider>,
    );

    const pickerButton = screen.getByRole("button", { name: /^Source file/ });
    expect(pickerButton.parentElement).toHaveClass("lg:hidden");
  });

  it("renders headerTrailing in the header chrome", () => {
    const state = createContentEditorWorkspaceState();
    const orchestrator = createCatWorkspace(state);

    renderWithContentEditorProviders(
      <ContentEditorWorkspaceContext.Provider value={orchestrator}>
        <ContentEditorPageHeader
          actions={defaultActions}
          headerTrailing={<button type="button">Push to Intercom</button>}
        />
      </ContentEditorWorkspaceContext.Provider>,
    );

    expect(screen.getByRole("button", { name: "Push to Intercom" })).toBeInTheDocument();
  });

  function renderHeader(
    { showFileSidebar, isCompact = false }: { showFileSidebar: boolean; isCompact?: boolean },
    back?: ContentEditorPageBack,
  ) {
    const orchestrator = createCatWorkspace(createContentEditorWorkspaceState());
    orchestrator.page.showFileSidebar = showFileSidebar;
    orchestrator.viewInputs.setCompact(isCompact);
    orchestrator.ui.setFilesPanelCollapsed(false, { persist: false });
    renderWithContentEditorProviders(
      <ContentEditorWorkspaceContext.Provider value={orchestrator}>
        <ContentEditorPageHeader back={back} actions={defaultActions} />
      </ContentEditorWorkspaceContext.Provider>,
    );
    return orchestrator;
  }

  it("leaves the files panel to its own rail", () => {
    renderHeader({ showFileSidebar: true });
    expect(screen.queryByRole("button", { name: /files panel/i })).not.toBeInTheDocument();
  });

  it("closes the files panel from the header where the panels have no rail", () => {
    const orchestrator = renderHeader({ showFileSidebar: true, isCompact: true });
    const toggle = screen.getByRole("button", { name: "Hide files panel" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    act(() => toggle.click());
    expect(orchestrator.ui.filesPanelCollapsed).toBe(true);
  });

  it.each([
    { to: "files", name: "Back to files" },
    { to: "job", name: "Back to job" },
  ] as const)("links $name in narrow windows only, beside a files panel", ({ to, name }) => {
    renderHeader({ showFileSidebar: true }, { to, href: "/there" });
    const link = screen.getByRole("link", { name });
    expect(link).toHaveAttribute("href", "/there");
    expect(link.parentElement).toHaveClass("lg:hidden");
  });

  it("names the job to go back to where there is no files panel", () => {
    renderHeader({ showFileSidebar: false }, { to: "job", href: "/job" });
    const link = screen.getByRole("link", { name: "Back to job" });
    expect(link).toHaveTextContent("Back to job");
    expect(link.parentElement).not.toHaveClass("lg:hidden");
  });
});
