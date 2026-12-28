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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { ContentEditorWorkspaceProvider } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";

import { ContentEditorOverflowMenu } from "./content-editor-overflow-menu";

function renderOverflowMenu(props: Partial<Parameters<typeof ContentEditorOverflowMenu>[0]> = {}) {
  return renderWithContentEditorProviders(
    <ContentEditorWorkspaceProvider initialState={createContentEditorWorkspaceState()}>
      <ContentEditorOverflowMenu filterLabel="All strings" {...props} />
    </ContentEditorWorkspaceProvider>,
  );
}

describe("ContentEditorOverflowMenu", () => {
  it("offers bilingual import next to filtered download for native editors", async () => {
    const user = userEvent.setup();
    const onImportBilingualFile = vi.fn();

    renderOverflowMenu({
      onDownloadFilteredView: vi.fn(),
      onImportBilingualFile,
    });

    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: "Download filtered view…" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Import bilingual file…" })).toBeInTheDocument();
  });

  it("hides bilingual import when the callback is omitted", async () => {
    const user = userEvent.setup();

    renderOverflowMenu({
      onDownloadFilteredView: vi.fn(),
    });

    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(
      screen.queryByRole("menuitem", { name: "Import bilingual file…" }),
    ).not.toBeInTheDocument();
  });

  it("copies the whole translation, and waits while it is being copied", async () => {
    const user = userEvent.setup();
    const onCopyTranslation = vi.fn();

    const { unmount } = renderOverflowMenu({ onCopyTranslation });
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Copy whole translation" }));
    expect(onCopyTranslation).toHaveBeenCalledExactlyOnceWith(0);
    unmount();

    renderOverflowMenu({ onCopyTranslation, isCopyingTranslation: true });
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: "Copy whole translation" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("offers find and replace, and its shortcut, only with find and replace handlers", async () => {
    const user = userEvent.setup();
    const findReplace = {
      scopes: ["file"] as const,
      preview: vi.fn(),
      apply: vi.fn(),
    } as unknown as NonNullable<Parameters<typeof ContentEditorOverflowMenu>[0]["findReplace"]>;

    const { unmount } = renderOverflowMenu({ findReplace });
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: /^Find and replace…/ })).toBeInTheDocument();
    unmount();

    // A translator's editor has no handlers: no menu item, and the shortcut opens nothing.
    renderOverflowMenu();
    await user.keyboard("{Control>}{Shift>}h{/Shift}{/Control}");
    await user.keyboard("{Meta>}{Shift>}h{/Shift}{/Meta}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.queryByRole("menuitem", { name: /^Find and replace…/ })).not.toBeInTheDocument();
  });

  it("opens the app's shortcut list", async () => {
    const user = userEvent.setup();
    renderOverflowMenu();
    expect(shortcutStore.helpOpen).toBe(false);

    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: /^Keyboard shortcuts/ }));

    expect(shortcutStore.helpOpen).toBe(true);
    shortcutStore.setHelpOpen(false);
  });
});
