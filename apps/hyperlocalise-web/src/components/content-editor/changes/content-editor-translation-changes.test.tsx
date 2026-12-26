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
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorWorkspaceSegmentActionsMenu } from "@/components/content-editor/segment/content-editor-workspace-segment-actions-menu";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { readContentEditorTrackChanges } from "@/components/content-editor/workspace/content-editor-density";
import { type ContentEditorChangesBaseline } from "@/packages/content-editor/comparing-versions/changes-baseline";
import { ContentEditorWorkspaceContext } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { createCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";

import { ContentEditorTranslationChanges } from "./content-editor-translation-changes";
import {
  ContentEditorSavedVersionsContext,
  type ContentEditorSavedVersions,
} from "./content-editor-saved-versions-context";

const segment: ContentEditorSegment = {
  id: "key-1",
  index: 0,
  key: "checkout.greeting",
  sourceText: "Hello everyone",
  targetText: "Bonjour à tous",
  sourceLocale: "en",
  targetLocale: "fr",
  sourcePath: "app.json",
  status: "needs_review",
};

const translated: CatSegmentRevision = {
  id: "revision-1",
  text: "Salut à tous",
  status: "approved",
  provenance: "translation_job",
  origin: "machine",
  sourceJobId: null,
  operationId: null,
  restoredFromRevisionId: null,
  isCurrent: false,
  createdAt: "2026-12-24T09:00:00.000Z",
  actor: { kind: "agent", displayName: "Hyperlocalise AI", userId: null },
};

function versionsWith({ revisions = [translated] } = {}) {
  const cat = { segmentRevisions: vi.fn(async () => ({ revisions, nextCursor: null })) };
  const versions: ContentEditorSavedVersions = {
    client: { cat } as unknown as ContentEditorSavedVersions["client"],
    organizationSlug: "acme",
    projectId: "project-1",
    sourcePath: "*",
    branch: "spring",
  };
  return { cat, versions };
}

function renderInWorkspace(
  menuSegment: ContentEditorSegment,
  versions: ContentEditorSavedVersions,
) {
  const store = createCatWorkspace(
    createContentEditorWorkspaceState({
      segments: [menuSegment],
      selectedSegmentId: menuSegment.id,
    }),
  );
  renderWithContentEditorProviders(
    <ContentEditorWorkspaceContext.Provider value={store}>
      <ContentEditorSavedVersionsContext.Provider value={versions}>
        <ContentEditorWorkspaceSegmentActionsMenu segment={menuSegment} />
      </ContentEditorSavedVersionsContext.Provider>
    </ContentEditorWorkspaceContext.Provider>,
  );
  return { store };
}

beforeEach(() => {
  localStorage.clear();
});

describe("ContentEditorTranslationChanges", () => {
  function renderChanges(
    versions: ContentEditorSavedVersions,
    {
      baseline = "before_edits" as ContentEditorChangesBaseline,
      targetText = segment.targetText,
    } = {},
  ) {
    return renderWithContentEditorProviders(
      <ContentEditorTranslationChanges
        segment={{ ...segment, targetText }}
        versions={versions}
        baseline={baseline}
        onBaselineChange={vi.fn()}
        onHide={vi.fn()}
      />,
    );
  }

  it("marks what is removed and what is added in the text in the editor", async () => {
    const { versions, cat } = versionsWith({
      revisions: [
        { ...translated, id: "revision-2", text: "Bonjour à tous", origin: "human" },
        translated,
      ],
    });
    renderChanges(versions, { targetText: "Salut à toutes" });

    expect(await screen.findByText("tous")).toHaveProperty("tagName", "DEL");
    expect(screen.getByText("toutes")).toHaveProperty("tagName", "INS");
    expect(screen.getByText(/Hyperlocalise AI/)).toBeTruthy();
    expect(cat.segmentRevisions).toHaveBeenCalledWith(
      "acme",
      "project-1",
      "key-1",
      { sourcePath: "app.json", targetLocale: "fr", limit: 100 },
      expect.objectContaining({ query: { branch: "spring" } }),
    );
  });

  it("shows the old and new text whole when little of it is the same", async () => {
    const { versions } = versionsWith();
    renderChanges(versions, { targetText: "Bonjour à toutes" });

    expect(await screen.findByText("Salut à tous")).toHaveProperty("tagName", "DEL");
    expect(screen.getByText("Bonjour à toutes")).toHaveProperty("tagName", "INS");
  });

  it("says when nothing changed since the approval", async () => {
    const { versions } = versionsWith();
    renderChanges(versions, { baseline: "approved", targetText: translated.text });
    expect(await screen.findByText("Nothing has changed since then.")).toBeTruthy();
  });

  it("says when the translation was never approved", async () => {
    const { versions } = versionsWith({
      revisions: [{ ...translated, status: "needs_review" }],
    });
    renderChanges(versions, { baseline: "approved" });
    expect(await screen.findByText("This translation has not been approved yet.")).toBeTruthy();
  });
});

describe("the string menu", () => {
  function renderMenu(menuSegment: ContentEditorSegment) {
    const { versions } = versionsWith();
    const { store } = renderInWorkspace(menuSegment, versions);
    return store;
  }

  it("shows and hides changes, and remembers the choice", async () => {
    const store = renderMenu(segment);
    await userEvent.click(screen.getByRole("button"));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Show changes" }));
    expect(store.ui.trackChanges).toBe(true);
    expect(readContentEditorTrackChanges()).toBe(true);
    await userEvent.click(screen.getByRole("button"));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Hide changes" }));
    expect(readContentEditorTrackChanges()).toBe(false);
  });

  it("opens the Activity panel with Compact rows, and counts as shown only while it is open", async () => {
    const store = renderMenu(segment);
    // The layout's host is not rendered here, so apply what it was asked to show.
    const applyLayout = () =>
      store.layout.handleModelChanged(store.layout.pendingModel!, {
        reason: "set-model",
        isUserInteraction: false,
      });
    act(() => {
      store.ui.setDensity("compact");
      store.layout.openFamily("strings");
      store.layout.setHostMounted(true);
    });
    expect(store.showsGrid).toBe(true);
    await userEvent.click(screen.getByRole("button"));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Show changes" }));
    expect(store.ui.trackChanges).toBe(true);
    expect(store.ui.detailsTab).toBe("activity");

    act(applyLayout);
    expect(store.layout.isVisible("activity")).toBe(true);
    await userEvent.click(screen.getByRole("button"));
    expect(await screen.findByRole("menuitem", { name: "Hide changes" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    act(() => {
      store.layout.openView("tm");
      applyLayout();
    });
    await userEvent.click(screen.getByRole("button"));
    expect(await screen.findByRole("menuitem", { name: "Show changes" })).toBeTruthy();
  });

  it("offers nothing for images", () => {
    renderMenu({ ...segment, contentKind: "image_file" });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
