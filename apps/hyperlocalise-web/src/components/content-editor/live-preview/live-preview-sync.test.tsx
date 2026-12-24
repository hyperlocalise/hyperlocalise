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
import { act } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { ContentEditorWorkspaceContext } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { createCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";

import { LivePreviewContext, type LivePreview } from "./live-preview-context";
import { ContentEditorLivePreviewSync } from "./live-preview-sync";
import type { LivePreviewDraft } from "./store/live-preview-controller";
import { LivePreviewStore } from "./store/live-preview-store";

function renderSync() {
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  const store = new LivePreviewStore();
  const show = vi.fn<(draft: LivePreviewDraft) => void>();
  const livePreview: LivePreview = {
    sites: ["https://staging.example.com"],
    store,
    controller: { open: vi.fn(), focus: vi.fn(), close: vi.fn(), changeLocale: vi.fn(), show },
  };
  renderWithContentEditorProviders(
    <ContentEditorWorkspaceContext.Provider value={workspace}>
      <LivePreviewContext.Provider value={livePreview}>
        <ContentEditorLivePreviewSync />
      </LivePreviewContext.Provider>
    </ContentEditorWorkspaceContext.Provider>,
  );
  return { workspace, store, show };
}

describe("ContentEditorLivePreviewSync", () => {
  it("sends the page's strings as the editor has them, and the draft as it is typed", () => {
    const { workspace, store, show } = renderSync();
    expect(show).not.toHaveBeenCalled();

    const selected = workspace.queue.segmentMeta.get("seg-02")!;
    const other = workspace.queue.segments.find(({ id }) => id !== selected.id)!;
    const { sourcePath, targetLocale } = workspace.fileContext;
    act(() =>
      store.showStrings([
        { id: "s1", key: other.key, count: 1 },
        { id: "s2", key: selected.key, count: 1 },
        { id: "s3", key: selected.key, sourcePath, count: 1 },
        { id: "s4", key: selected.key, sourcePath: "another/file.json", count: 1 },
        { id: "s5", key: "not.in.this.file", count: 1 },
      ]),
    );
    act(() => workspace.setTargetText(selected.id, "Brouillon"));

    const draft = show.mock.lastCall![0];
    expect(draft).toMatchObject({ locale: targetLocale, activeId: "s2" });
    expect(draft.texts.map(({ id }) => id)).toEqual(["s1", "s2", "s3"]);
    expect(draft.texts.slice(1).map(({ text }) => text)).toEqual(["Brouillon", "Brouillon"]);

    act(() => workspace.queue.select(other.id));
    expect(show.mock.lastCall![0].activeId).toBe("s1");
  });
});
