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
import { createContext, useContext, useMemo, type ReactNode } from "react";

import type {
  ContentEditorQueueFilter,
  ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import type { ContentEditorWorkspaceState } from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorWorkspaceOrchestrator,
  createCatWorkspace,
  type CreateCatWorkspaceOptions,
} from "./content-editor-workspace-orchestrator";
import type { ContentEditorLayoutPresetId } from "@/packages/content-editor/arranging-panels/starting-layouts";

export const ContentEditorWorkspaceContext =
  createContext<ContentEditorWorkspaceOrchestrator | null>(null);

export function ContentEditorWorkspaceProvider({
  initialState,
  initialSegmentKeyOrId,
  layoutPreset,
  initialQueueFilter,
  initialQueueSort,
  initialSearch,
  usesServerQueueFilter = false,
  children,
}: {
  initialState: ContentEditorWorkspaceState;
  initialSegmentKeyOrId?: string | null;
  layoutPreset?: ContentEditorLayoutPresetId;
  initialQueueFilter?: ContentEditorQueueFilter;
  initialQueueSort?: ContentEditorQueueSort;
  initialSearch?: string;
  /** The host filters the queue on the server, so the first render lists its page as is. */
  usesServerQueueFilter?: boolean;
  children: ReactNode;
}) {
  const store = useMemo(
    () => {
      const options: CreateCatWorkspaceOptions | undefined =
        layoutPreset ||
        initialQueueFilter ||
        initialQueueSort ||
        initialSearch ||
        usesServerQueueFilter
          ? {
              ...(layoutPreset ? { layoutPreset } : {}),
              ...(initialQueueFilter ? { initialQueueFilter } : {}),
              ...(initialQueueSort ? { initialQueueSort } : {}),
              ...(initialSearch ? { initialSearch } : {}),
              ...(usesServerQueueFilter ? { usesServerQueueFilter } : {}),
            }
          : undefined;
      return createCatWorkspace(initialState, initialSegmentKeyOrId, options);
    },
    // Store is scoped to workspace mount; parent key handles remounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <ContentEditorWorkspaceContext.Provider value={store}>
      {children}
    </ContentEditorWorkspaceContext.Provider>
  );
}

export function useContentEditorWorkspace() {
  const store = useContext(ContentEditorWorkspaceContext);
  if (!store) {
    throw new Error("useContentEditorWorkspace must be used within ContentEditorWorkspaceProvider");
  }

  return store;
}

/** The queue's rows, filter, search and tick boxes, for views that read nothing else. */
export function useContentEditorQueueStore() {
  return useContentEditorWorkspace().queue;
}

/** Drafts, comments and pending writes. */
export function useContentEditorSegmentStore() {
  return useContentEditorWorkspace().segments;
}

/** Checks, AI suggestions, context and their loading flags. */
export function useContentEditorIntelligenceStore() {
  return useContentEditorWorkspace().intelligenceState;
}

/** Progress of the running bulk action. */
export function useContentEditorBulkActionStore() {
  return useContentEditorWorkspace().bulk;
}

export function useOptionalCatWorkspace() {
  return useContext(ContentEditorWorkspaceContext);
}
