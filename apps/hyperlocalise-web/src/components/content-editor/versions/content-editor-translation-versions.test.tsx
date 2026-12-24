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

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorSegmentActionsMenu } from "@/components/content-editor/segment/content-editor-segment-actions-menu";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import type { ContentEditorChangesBaseline } from "@/components/content-editor/workspace/content-editor-density";
import type { CatAlternative } from "@/lib/go-svc/go-svc-cat-alternatives.types";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { ContentEditorTranslationAlternatives } from "./content-editor-translation-alternatives";
import { ContentEditorTranslationChanges } from "./content-editor-translation-changes";
import {
  ContentEditorTranslationVersionsContext,
  type ContentEditorTranslationVersions,
} from "./content-editor-translation-versions-context";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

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

function alternative(id: string, text: string, canDelete = true): CatAlternative {
  return {
    id,
    text,
    canDelete,
    createdAt: "2026-12-24T09:00:00.000Z",
    author: { displayName: "Ana", userId: "ana" },
  };
}

/** The server's list, so that a refetch shows what was added and deleted. */
function versionsWith(
  initial: CatAlternative[],
  { revisions = [translated], canEdit = true } = {},
) {
  let list = initial;
  const cat = {
    segmentRevisions: vi.fn(async () => ({ revisions, nextCursor: null })),
    alternatives: vi.fn(async () => ({ alternatives: list })),
    addAlternative: vi.fn(
      async (_org: string, _project: string, _segment: string, body: { text: string }) => {
        const added = alternative(`added-${list.length}`, body.text);
        list = [...list, added];
        return { alternative: added };
      },
    ),
    deleteAlternative: vi.fn(
      async (_org: string, _project: string, _segment: string, id: string) => {
        list = list.filter((entry) => entry.id !== id);
        return { deleted: true as const };
      },
    ),
  };
  const versions: ContentEditorTranslationVersions = {
    client: { cat } as unknown as ContentEditorTranslationVersions["client"],
    organizationSlug: "acme",
    projectId: "project-1",
    sourcePath: "*",
    branch: "spring",
    canEdit,
  };
  return { cat, versions };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ContentEditorTranslationChanges", () => {
  function renderChanges(
    versions: ContentEditorTranslationVersions,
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
    const { versions, cat } = versionsWith([], {
      revisions: [
        { ...translated, id: "revision-2", text: "Bonjour à tous", origin: "human" },
        translated,
      ],
    });
    renderChanges(versions, { targetText: "Bonjour à toutes" });

    expect(await screen.findByText("Salut")).toHaveProperty("tagName", "DEL");
    expect(screen.getByText("Bonjour")).toHaveProperty("tagName", "INS");
    expect(screen.getByText("tous")).toHaveProperty("tagName", "DEL");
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

  it("says when nothing changed since the approval", async () => {
    const { versions } = versionsWith([]);
    renderChanges(versions, { baseline: "approved", targetText: translated.text });
    expect(await screen.findByText("Nothing has changed since then.")).toBeTruthy();
  });

  it("says when the translation was never approved", async () => {
    const { versions } = versionsWith([], {
      revisions: [{ ...translated, status: "needs_review" }],
    });
    renderChanges(versions, { baseline: "approved" });
    expect(await screen.findByText("This translation has not been approved yet.")).toBeTruthy();
  });
});

describe("ContentEditorTranslationAlternatives", () => {
  function renderAlternatives(
    versions: ContentEditorTranslationVersions,
    overrides: Partial<ContentEditorSegment> = {},
  ) {
    const onUse = vi.fn();
    renderWithContentEditorProviders(
      <ContentEditorTranslationAlternatives
        segment={{ ...segment, ...overrides }}
        versions={versions}
        onUse={onUse}
      />,
    );
    return onUse;
  }

  it("keeps the text that an alternative replaces", async () => {
    const { versions, cat } = versionsWith([alternative("a", "Salut tout le monde")]);
    const onUse = renderAlternatives(versions);

    await userEvent.click(await screen.findByRole("button", { name: "Use alternative 1" }));

    await waitFor(() => expect(onUse).toHaveBeenCalledWith("Salut tout le monde"));
    expect(cat.addAlternative).toHaveBeenCalledWith(
      "acme",
      "project-1",
      "key-1",
      { sourcePath: "app.json", targetLocale: "fr", text: "Bonjour à tous" },
      { query: { branch: "spring" } },
    );
    expect(await screen.findByText("Bonjour à tous")).toBeTruthy();
  });

  it("does not replace a text that could not be kept", async () => {
    const { versions, cat } = versionsWith([alternative("a", "Salut tout le monde")]);
    cat.addAlternative.mockRejectedValueOnce(
      new GoSvcClientError({ status: 409, code: "too_many_alternatives", message: "full" }),
    );
    const onUse = renderAlternatives(versions);

    await userEvent.click(await screen.findByRole("button", { name: "Use alternative 1" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "This string has the most alternatives it can hold. Delete one first.",
      ),
    );
    expect(onUse).not.toHaveBeenCalled();
  });

  it("marks the one in use, and keeps nothing twice", async () => {
    const { versions, cat } = versionsWith([
      alternative("a", "Bonjour à tous"),
      alternative("b", "Salut tout le monde"),
    ]);
    const onUse = renderAlternatives(versions);

    expect(await screen.findByText("In use")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use alternative 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Keep current text" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Use alternative 2" }));
    expect(onUse).toHaveBeenCalledWith("Salut tout le monde");
    expect(cat.addAlternative).not.toHaveBeenCalled();
  });

  it("deletes only where the person may, and offers it back", async () => {
    const { versions, cat } = versionsWith([
      alternative("a", "Salut tout le monde"),
      alternative("b", "Coucou", false),
    ]);
    renderAlternatives(versions);

    const remove = await screen.findByRole("button", { name: "Delete alternative 1" });
    expect(screen.queryByRole("button", { name: "Delete alternative 2" })).toBeNull();
    await userEvent.click(remove);

    await waitFor(() => expect(screen.queryByText("Salut tout le monde")).toBeNull());
    const [, options] = vi.mocked(toast).mock.calls[0]!;
    (options!.action as unknown as { onClick: () => void }).onClick();
    expect(await screen.findByText("Salut tout le monde")).toBeTruthy();
    expect(cat.addAlternative).toHaveBeenCalledTimes(1);
  });

  it("only lists them on a string the person can't change", async () => {
    const { versions } = versionsWith([alternative("a", "Salut tout le monde", false)]);
    renderAlternatives(versions, { isLocked: true });
    expect(await screen.findByText("Salut tout le monde")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the string menu", () => {
  it("keeps the current text as an alternative", async () => {
    const { versions, cat } = versionsWith([]);
    renderWithContentEditorProviders(
      <ContentEditorTranslationVersionsContext.Provider value={versions}>
        <ContentEditorSegmentActionsMenu segment={segment} />
      </ContentEditorTranslationVersionsContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button"));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Keep as alternative" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Kept as alternative"));
    expect(cat.addAlternative).toHaveBeenCalledTimes(1);
  });

  it("offers nothing for images", () => {
    const { versions } = versionsWith([]);
    renderWithContentEditorProviders(
      <ContentEditorTranslationVersionsContext.Provider value={versions}>
        <ContentEditorSegmentActionsMenu segment={{ ...segment, contentKind: "image_file" }} />
      </ContentEditorTranslationVersionsContext.Provider>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
