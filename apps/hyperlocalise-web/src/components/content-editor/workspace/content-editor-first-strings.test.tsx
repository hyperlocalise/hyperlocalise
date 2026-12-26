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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  AppShellSessionProvider,
  type AppShellSession,
} from "@/components/app-shell/store/app-shell-session-context";
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";

// The grid view builds a go-svc client for the Match % column; these tests render no AuthKit provider.
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: null, loading: false, accessToken: undefined }),
}));

function renderEditor(session: Partial<AppShellSession> = {}, { canEdit = true } = {}) {
  const state = createContentEditorWorkspaceState();
  const onSaveDraft = vi.fn(async () => "needs_review" as const);
  renderWithContentEditorProviders(
    <AppShellSessionProvider
      canDeleteQueries={false}
      currentUser={{ name: "Mina Tran", email: "mina@example.com", avatarUrl: null }}
      {...session}
    >
      <div style={{ height: "900px", width: "1280px" }}>
        <ContentEditorWorkspaceContainer
          initialState={{
            ...state,
            fileContext: { ...state.fileContext, canEditTranslations: canEdit },
          }}
          // Its string editor shows here; the grid's list renders no rows without a real layout.
          layoutPreset="visual"
          review={{ onSaveDraft }}
        />
      </div>
    </AppShellSessionProvider>,
  );
  return { onSaveDraft };
}

const findBar = () => screen.findByRole("region", { name: "Your first strings" });
const queryBar = () => screen.queryByRole("region", { name: "Your first strings" });

describe("ContentEditorFirstStrings", () => {
  beforeEach(() => localStorage.clear());

  it("ticks a step when a translator has done it, and stays hidden once hidden", async () => {
    const user = userEvent.setup();
    const { onSaveDraft } = renderEditor();
    const bar = within(await findBar());
    expect(bar.getByRole("status")).toHaveTextContent("0 of 3");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: /^Save draft/ }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalled());
    await waitFor(() => expect(bar.getByRole("status")).toHaveTextContent("1 of 3"));

    await user.click(bar.getByRole("button", { name: "Hide" }));
    expect(queryBar()).not.toBeInTheDocument();
  });

  it("shows for vendors", async () => {
    renderEditor({ isVendor: true });
    expect(await findBar()).toBeInTheDocument();
  });

  it.each([
    ["localization managers", { canManageJobs: true, canWriteProjects: true }, true],
    ["developers", { canWriteProjects: true }, true],
    ["people who can't translate the file", {}, false],
  ])("stays away from %s", async (_who, session, canEdit) => {
    renderEditor(session, { canEdit });
    await screen.findByRole("region", { name: "Editor panels" });
    expect(queryBar()).not.toBeInTheDocument();
  });

  it("stays away from people who used the editor before", async () => {
    markContentEditorFirstRunSeen();
    renderEditor();
    await screen.findByRole("region", { name: "Editor panels" });
    expect(queryBar()).not.toBeInTheDocument();
  });
});
