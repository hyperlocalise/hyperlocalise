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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vite-plus/test";

import { projectFileCatSegmentTargetQueryKey } from "@/components/content-editor/project-file/content-editor-segment-target-key";
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { ContentEditorWorkspaceContext } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { createCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";

import { useWordCompletionSource } from "./use-word-completion-source";

function setUp() {
  const queryClient = new QueryClient();
  const workspace = createCatWorkspace(createContentEditorWorkspaceState());
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ContentEditorWorkspaceContext.Provider value={workspace}>
        {children}
      </ContentEditorWorkspaceContext.Provider>
    </QueryClientProvider>
  );
  const source = (input: Parameters<typeof useWordCompletionSource>[0]) =>
    renderHook(() => useWordCompletionSource(input), { wrapper }).result.current;
  return { queryClient, workspace, source };
}

describe("useWordCompletionSource", () => {
  it("reads the other strings' saved translations, without the string's own and unsaved text", () => {
    const { workspace, source } = setUp();
    workspace.segments.drafts.clear();
    for (const [id, text] of [
      ["own", "Eigener Text"],
      ["other", "Gespeichert"],
      ["empty", ""],
    ] as const) {
      workspace.segments.markSaved(id, text, undefined, true);
    }
    workspace.segments.setTargetText("other", "Noch nicht gesp", true);

    expect(source({ segmentId: "own", targetLocale: "de-DE" }).getOtherTranslations()).toEqual([
      "Gespeichert",
    ]);
  });

  it("reads loaded translations that nobody has edited", () => {
    const { workspace, source } = setUp();
    const [segment] = workspace.queue.segmentMeta.values();
    workspace.queue.replace([
      { ...segment!, id: "own" },
      { ...segment!, id: "other" },
      { ...segment!, id: "loading" },
    ]);
    workspace.segments.drafts.clear();
    const detach = workspace.attachServerTargetSource({
      get: (id) =>
        id === "loading"
          ? undefined
          : { text: `Text of ${id}`, externalTranslationId: null, isApproved: false },
      subscribe: () => () => undefined,
    });

    expect(source({ segmentId: "own", targetLocale: "de-DE" }).getOtherTranslations()).toEqual([
      "Text of other",
    ]);
    detach();
  });

  it("reads one language of one project where a view loads translations itself", () => {
    const { queryClient, source } = setUp();
    const cache = (projectId: string, targetLocale: string, externalStringId: string) =>
      queryClient.setQueryData(
        projectFileCatSegmentTargetQueryKey({
          organizationSlug: "acme",
          projectId,
          sourcePath: "en.json",
          targetLocale,
          externalStringId,
        }),
        { text: `${projectId} ${targetLocale} ${externalStringId}` },
      );
    cache("p1", "fr-FR", "own");
    cache("p1", "fr-FR", "other");
    cache("p1", "de-DE", "other");
    cache("p2", "fr-FR", "other");

    const words = source({
      segmentId: "own",
      targetLocale: "fr-FR",
      queueLocale: "de-DE",
      organizationSlug: "acme",
      projectId: "p1",
    });
    expect(words.getOtherTranslations()).toEqual(["p1 fr-FR other"]);
  });

  it("knows a string's matches in the queue's language only", () => {
    const { workspace, source } = setUp();
    workspace.intelligenceState.bySegment = {
      own: { glossaryTerms: [], aiSuggestion: "Arbeitsbereich" },
    };
    const read = (targetLocale: string) =>
      source({ segmentId: "own", targetLocale, queueLocale: "de-DE" }).getIntelligence();
    expect(read("de-DE")?.aiSuggestion).toBe("Arbeitsbereich");
    expect(read("fr-FR")).toBeNull();
  });
});
