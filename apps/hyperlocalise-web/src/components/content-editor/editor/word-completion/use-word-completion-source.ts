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
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  parseProjectFileCatSegmentTargetQueryKey,
  SEGMENT_TARGET_QUERY_KEY_PREFIX,
} from "@/components/content-editor/project-file/content-editor-segment-target-key";
import {
  MAX_WORD_TRANSLATIONS,
  type WordCompletionSource,
} from "@/packages/content-editor/writing-translations/word-completion-source";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { resolveSegmentIntelligenceForDisplay } from "@/components/content-editor/workspace/store/content-editor-workspace-store-utils";

/** Loaded translations into a language, from any file of the project that is still in the cache. */
function cachedTranslations(
  queryClient: QueryClient,
  input: { organizationSlug: string; projectId: string; targetLocale: string; segmentId: string },
) {
  return queryClient
    .getQueriesData<{ text: string } | null>({
      queryKey: [SEGMENT_TARGET_QUERY_KEY_PREFIX, input.organizationSlug, input.projectId],
    })
    .flatMap(([key, translation]) => {
      const identity = parseProjectFileCatSegmentTargetQueryKey(key);
      return translation?.text &&
        identity?.targetLocale === input.targetLocale &&
        identity.externalStringId !== input.segmentId
        ? [translation.text]
        : [];
    });
}

/**
 * Words for a text box in the content editor. Matches are known for the queue's language only, so a
 * column of another language gets words from its other translations alone.
 */
export function useWordCompletionSource({
  segmentId,
  targetLocale,
  queueLocale = targetLocale,
  organizationSlug,
  projectId,
}: {
  segmentId: string;
  targetLocale: string;
  /** The language the editor is open in, where the text box can be for another one. */
  queueLocale?: string;
  /** Set in the views that load translations themselves, outside the workspace's drafts. */
  organizationSlug?: string;
  projectId?: string;
}): WordCompletionSource {
  const queryClient = useQueryClient();
  const workspace = useOptionalCatWorkspace();
  return useMemo(
    () => ({
      targetLocale,
      getIntelligence: () => {
        if (!workspace || targetLocale !== queueLocale) return null;
        const { bySegment, fileIntelligence } = workspace.intelligenceState;
        return resolveSegmentIntelligenceForDisplay(
          { intelligence: fileIntelligence, segmentIntelligence: bySegment },
          segmentId,
        );
      },
      getOtherTranslations: () => {
        if (organizationSlug && projectId) {
          return cachedTranslations(queryClient, {
            organizationSlug,
            projectId,
            targetLocale,
            segmentId,
          });
        }
        if (!workspace) return [];
        // Most strings have no draft: a loaded translation gets one only while people edit it.
        const loaded = new Set([
          ...workspace.queue.segmentMeta.keys(),
          ...workspace.segments.drafts.keys(),
        ]);
        loaded.delete(segmentId);
        return [...loaded].slice(-MAX_WORD_TRANSLATIONS).flatMap((id) => {
          const saved = workspace.targetState(id)?.savedTargetText;
          return saved ? [saved] : [];
        });
      },
    }),
    [queryClient, workspace, segmentId, targetLocale, queueLocale, organizationSlug, projectId],
  );
}
