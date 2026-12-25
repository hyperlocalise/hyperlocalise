// @vitest-environment happy-dom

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
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorWorkspaceContext } from "../content-editor-workspace-context";
import { createCatWorkspace } from "../content-editor-workspace-orchestrator";
import { ContentEditorViewOutlet } from "./content-editor-view-outlet";
import { CONTENT_EDITOR_VIEW_MODULES } from "./content-editor-view-modules";

describe("ContentEditorViewOutlet", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows an error only in the panel that could not be loaded, and loads it again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(CONTENT_EDITOR_VIEW_MODULES, "comments")
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValue({ default: () => <p>The comments</p> });
    renderWithContentEditorProviders(
      <ContentEditorWorkspaceContext.Provider
        value={createCatWorkspace(createContentEditorWorkspaceState())}
      >
        <p>The strings</p>
        <ContentEditorViewOutlet id="comments" />
      </ContentEditorWorkspaceContext.Provider>,
    );

    const tryAgain = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByText("The strings")).toBeInTheDocument();
    await userEvent.click(tryAgain);

    expect(await screen.findByText("The comments")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});
