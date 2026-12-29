"use client";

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
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { ContentEditorPageRoot } from "@/components/content-editor/page/content-editor-page-root";
import type { ContentEditorWorkspaceState } from "@/packages/strings/describing-strings/string-types";

import { readStoryAddedGlossaryConcepts } from "@/components/content-editor/intelligence/content-editor-glossary-concepts-msw-handlers";
import {
  addStoryComment,
  resolveStoryComment,
  saveStoryTranslation,
} from "@/components/content-editor/multilingual/content-editor-multilingual-story-msw-handlers";
import {
  ContentEditorKeyDetailsEditingContext,
  type ContentEditorKeyDetailsEditing,
} from "@/packages/content-editor/describing-keys/key-details";

import {
  ContentEditorTmSearchContext,
  type ContentEditorTmSearch,
} from "@/packages/content-editor/reusing-translations/tm-search-context";
import {
  contentEditorIntelligenceFixture,
  contentEditorSegmentsFixture,
} from "@/components/content-editor/shared/content-editor.fixture";

import type { ProjectFileContentEditorTranslation } from "@/api/routes/project/project.schema";
import type { ContentEditorPageActions } from "@/components/content-editor/page/content-editor-page-shell";
import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { useOptionalCatWorkspace } from "./content-editor-workspace-context";

import { ContentEditorWorkspaceSkeleton } from "./content-editor-workspace";
import { createContentEditorLoadingWorkspaceState } from "../project-file/project-file-content-editor-mapper";

type ContentEditorPageShellWorkspaceEntry = {
  state: ContentEditorWorkspaceState;
};

type ContentEditorPageShellStoryViewProps = {
  simulateLoad?: boolean;
  files: ProjectFileRecord[];
  initialSelectedSourcePath: string;
  workspaceBySourcePath: Record<string, ContentEditorPageShellWorkspaceEntry>;
  targetLocales?: string[];
  headerTrailing?: ReactNode;
  /** Opens the files as part of a project, for panels that read the project (Activity). */
  inProject?: boolean;
  onSetFileHidden?: ContentEditorPageActions["onSetFileHidden"];
  /** Who wrote each saved translation, which a project page loads with the text. */
  originOf?: (segmentId: string) => Pick<ProjectFileContentEditorTranslation, "origin" | "version">;
} & Omit<ComponentProps<typeof ContentEditorWorkspaceContainer>, "initialState">;

export function ContentEditorPageShellStoryView({
  files,
  initialSelectedSourcePath,
  workspaceBySourcePath,
  targetLocales = ["vi", "fr-FR"],
  headerTrailing,
  className,
  simulateLoad = false,
  inProject = false,
  onSetFileHidden,
  originOf,
  ...workspaceProps
}: ContentEditorPageShellStoryViewProps) {
  const [selectedSourcePath, setSelectedSourcePath] = useState(initialSelectedSourcePath);
  const fallbackEntry =
    workspaceBySourcePath[initialSelectedSourcePath] ?? Object.values(workspaceBySourcePath)[0];
  if (!fallbackEntry) {
    throw new Error("ContentEditorPageShellStoryView requires at least one workspace entry.");
  }

  const activeEntry = workspaceBySourcePath[selectedSourcePath] ?? fallbackEntry;
  const [targetLocale, setTargetLocale] = useState(
    activeEntry.state.fileContext.targetLocale ?? targetLocales[0] ?? "vi",
  );

  const workspaceState = useMemo(
    () => ({
      ...activeEntry.state,
      fileContext: {
        ...activeEntry.state.fileContext,
        sourcePath: selectedSourcePath,
        filename:
          files.find((file) => file.sourcePath === selectedSourcePath)?.filename ??
          activeEntry.state.fileContext.filename,
        targetLocale,
      },
    }),
    [activeEntry.state, files, selectedSourcePath, targetLocale],
  );

  const [phase, setPhase] = useState(simulateLoad ? "project" : "ready");
  useEffect(() => {
    if (!simulateLoad) return;
    const file = setTimeout(() => setPhase("file"), 1200);
    const ready = setTimeout(() => setPhase("ready"), 2400);
    return () => {
      clearTimeout(file);
      clearTimeout(ready);
    };
  }, [simulateLoad]);
  const state =
    phase === "ready"
      ? workspaceState
      : createContentEditorLoadingWorkspaceState({
          sourcePath: selectedSourcePath,
          sourceLocale: "en",
          targetLocale,
        });
  return (
    <ContentEditorPageRoot
      initialState={state}
      chrome={{
        files: phase === "project" ? [] : files,
        selectedSourcePath,
        allFiles: false,
        canUseAllFiles: false,
        targetLocale,
        targetLocales: phase === "project" ? [] : targetLocales,
        repositoryFullNames: [],
        selectedRepositoryFullName: null,
        activitySourcePath: selectedSourcePath,
        organizationSlug: "story",
        projectId: "story",
        showFileSidebar: true,
        showActivityLog: false,
      }}
      back={{ to: "files", href: "#files" }}
      actions={{
        filesHref: "#files",
        onSelectFile: setSelectedSourcePath,
        onLocaleChange: setTargetLocale,
        onSetFileHidden,
      }}
      headerTrailing={headerTrailing}
      className="mx-0 my-0 h-svh sm:mx-0 lg:mx-0"
    >
      {phase === "project" ? (
        <ContentEditorWorkspaceSkeleton />
      ) : (
        <ContentEditorTmSearchContext.Provider value={inProject ? storyTmSearch : null}>
          {(simulateLoad || originOf) && phase === "ready" ? (
            <StoryTargets state={state} originOf={originOf} />
          ) : null}
          <StoryKeyDetailsEditing enabled={inProject}>
            <StoryWorkspaceContainer
              inProject={inProject}
              initialState={state}
              queueSnapshot={state}
              isTranslationViewLoading={phase === "file"}
              fileScopeKey={`${selectedSourcePath}:${targetLocale}`}
              className={className ?? "min-h-0 flex-1"}
              lazySegment={
                inProject
                  ? {
                      organizationSlug: "story",
                      projectId: "story",
                      sourcePath: selectedSourcePath,
                      targetLocale,
                      contentEditorFile: null,
                      // The fixtures already hold every string; nothing loads lazily.
                      enabled: false,
                    }
                  : undefined
              }
              // Every language's translations, as a project page loads them for Multilingual.
              multilingual={
                inProject
                  ? {
                      organizationSlug: "story",
                      projectId: "story",
                      sourcePath: selectedSourcePath,
                      sourceLocale: workspaceState.segments?.[0]?.sourceLocale ?? "en-US",
                      targetLocales,
                      // Reads go to the app route the story mocks.
                      externalResourceId: "story-file",
                      canEdit: true,
                      onOpenTranslation: (_segment, locale) => setTargetLocale(locale),
                      onSaveTranslation: async (segment, locale, text) => {
                        saveStoryTranslation(segment.id, locale, text);
                      },
                    }
                  : undefined
              }
              {...workspaceProps}
            />
          </StoryKeyDetailsEditing>
        </ContentEditorTmSearchContext.Provider>
      )}
    </ContentEditorPageRoot>
  );
}

/** The project fetches targets separately when the store starts with an empty queue. */
function StoryTargets({
  state,
  originOf,
}: {
  state: ContentEditorWorkspaceState;
  originOf?: ContentEditorPageShellStoryViewProps["originOf"];
}) {
  const store = useOptionalCatWorkspace();
  useEffect(() => {
    if (!store) return;
    for (const segment of state.segments ?? []) {
      if (originOf || !store.hasHydratedTarget(segment.id)) {
        store.applySegmentTarget(
          segment.id,
          segment.targetText
            ? {
                text: segment.targetText,
                externalTranslationId: null,
                isApproved: segment.status === "reviewed",
                ...(segment.status === "reviewed" ? { status: "approved" as const } : {}),
                ...originOf?.(segment.id),
              }
            : null,
        );
      }
    }
  }, [originOf, state, store]);
  return null;
}

/**
 * Lets a project story edit tags and design links as the project page does. Saves go
 * straight into the workspace, so the panel shows the new values.
 */
function StoryKeyDetailsEditing({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const store = useOptionalCatWorkspace();
  const editing = useMemo<ContentEditorKeyDetailsEditing | null>(
    () =>
      enabled && store
        ? {
            isSaving: false,
            canEditSegment: () => true,
            onSetTags: async ({ segmentIds, addTags, removeTags }) => {
              for (const segmentId of segmentIds) {
                const current = store.intelligenceState.bySegment[segmentId]?.keyTags ?? [];
                const next = [...new Set([...current, ...addTags])].filter(
                  (tag) => !removeTags.includes(tag),
                );
                store.mergeSegmentIntelligence(segmentId, { keyTags: next });
              }
            },
            onSetDesignUrl: async ({ segmentId, designUrl }) => {
              store.mergeSegmentIntelligence(segmentId, { designUrl: designUrl ?? undefined });
            },
          }
        : null,
    [enabled, store],
  );
  return (
    <ContentEditorKeyDetailsEditingContext.Provider value={editing}>
      {children}
    </ContentEditorKeyDetailsEditingContext.Provider>
  );
}

type StoryWorkspaceContainerProps = ComponentProps<typeof ContentEditorWorkspaceContainer> & {
  inProject: boolean;
};

/**
 * In a project story, edits from the panels land in the workspace as the project page's
 * saves do: comments, resolving them, character limits, screenshot uploads and glossary
 * concepts.
 */
function StoryWorkspaceContainer({
  inProject,
  editing,
  review,
  services,
  ...props
}: StoryWorkspaceContainerProps) {
  const store = useOptionalCatWorkspace();
  const queryClient = useQueryClient();
  if (!inProject || !store) {
    return (
      <ContentEditorWorkspaceContainer
        editing={editing}
        review={review}
        services={services}
        {...props}
      />
    );
  }

  const comments = (segmentId: string) => store.getSegmentView(segmentId)?.comments ?? [];
  return (
    <ContentEditorWorkspaceContainer
      {...props}
      services={{
        ...services,
        // Keeps what the string already shows and adds concepts saved in this story.
        lookupSegmentConcordance: async (segment) => {
          const current = store.intelligenceState.bySegment[segment.id];
          const concepts = current?.glossaryConcepts ?? [];
          const added = readStoryAddedGlossaryConcepts(segment.sourceText).filter(
            (concept) => !concepts.some((item) => item.id === concept.id),
          );
          return {
            glossaryTerms: current?.glossaryTerms ?? [],
            glossaryConcepts: [...concepts, ...added],
            translationMemoryMatches: current?.translationMemoryMatches ?? [],
          };
        },
      }}
      editing={{
        ...editing,
        onSetMaxLength: async (segmentId, maxLength) => {
          await editing?.onSetMaxLength?.(segmentId, maxLength);
          store.mergeSegmentIntelligence(segmentId, { maxLength: maxLength ?? undefined });
        },
        onUploadVisualContext: async (segmentId, file) => {
          const current =
            store.intelligenceState.bySegment[segmentId]?.visualContext?.screenshots ?? [];
          const visualContext = {
            screenshots: [
              ...current,
              {
                id: `story-upload-${current.length + 1}`,
                name: file.name,
                imageUrl: URL.createObjectURL(file),
                width: null,
                height: null,
                markers: [],
              },
            ],
          };
          store.mergeSegmentIntelligence(segmentId, { visualContext });
          return visualContext;
        },
      }}
      review={{
        ...review,
        onAddComment: async (segmentId, input) => {
          await review?.onAddComment?.(segmentId, input);
          if (input.targetLocale) {
            // A Multilingual cell in another language keeps its own comments.
            addStoryComment(segmentId, input.targetLocale, {
              text: input.text,
              type: input.type ?? "comment",
              parentCommentId: input.parentCommentId,
            });
            await queryClient.invalidateQueries({ queryKey: STORY_COMMENTS_QUERY_KEY });
            return;
          }
          const current = comments(segmentId);
          store.segments.setComments(segmentId, [
            ...current,
            {
              id: `story-comment-${current.length + 1}`,
              type: input.type ?? "comment",
              status: null,
              text: input.text,
              createdAt: new Date().toISOString(),
              locale: store.getSegmentView(segmentId)?.targetLocale ?? null,
              author: "You",
              parentId: input.parentCommentId ?? null,
            },
          ]);
        },
        onResolveComment: async (segmentId, commentId, options) => {
          await review?.onResolveComment?.(segmentId, commentId, options);
          if (options?.targetLocale) {
            resolveStoryComment(segmentId, options.targetLocale, commentId);
            await queryClient.invalidateQueries({ queryKey: STORY_COMMENTS_QUERY_KEY });
            return;
          }
          store.segments.setComments(
            segmentId,
            comments(segmentId).map((comment) =>
              comment.id === commentId
                ? { ...comment, resolvedAt: new Date().toISOString() }
                : comment,
            ),
          );
        },
      }}
    />
  );
}

/** Searches the story's own strings, TM and glossary, as the project's search would. */
const storyTmSearch: ContentEditorTmSearch = {
  search: async ({ query }) => {
    const needle = query.trim().toLocaleLowerCase();
    const matches = (...texts: (string | undefined)[]) =>
      texts.some((text) => text?.toLocaleLowerCase().includes(needle));
    return {
      translationMemoryEntries: (contentEditorIntelligenceFixture.translationMemoryMatches ?? [])
        .filter((match) => matches(match.sourceText, match.targetText))
        .map((match) => ({
          id: match.id,
          memoryName: "Product UI memory",
          sourceText: match.sourceText,
          targetText: match.targetText,
          sourceLocale: "en-US",
          targetLocale: "vi",
          updatedAt: "2026-12-01T00:00:00.000Z",
          modifiedByName: "Linh Tran",
        })),
      glossaryTerms: matches("Review", "Duyệt")
        ? [
            {
              conceptId: "concept-review",
              glossaryName: "Product UI",
              sourceTerm: "Review",
              targetTerm: "Duyệt",
              forbidden: false,
            },
          ]
        : [],
      translatedStrings: contentEditorSegmentsFixture
        .filter((segment) => segment.targetText && matches(segment.sourceText, segment.targetText))
        .map((segment) => ({
          translationKeyId: segment.id,
          key: segment.key,
          sourceText: segment.sourceText,
          targetText: segment.targetText,
          updatedAt: "2026-12-01T00:00:00.000Z",
        })),
    };
  },
};

/** Every story comment query; a post in another language refetches them. */
const STORY_COMMENTS_QUERY_KEY = ["project-file-content-editor-segment-comments"];
