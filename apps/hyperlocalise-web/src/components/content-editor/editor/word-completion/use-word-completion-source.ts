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
import { useCallback, useMemo, useRef } from "react";

import {
  parseProjectFileCatSegmentTargetQueryKey,
  SEGMENT_TARGET_QUERY_KEY_PREFIX,
} from "@/components/content-editor/project-file/content-editor-segment-target-key";
import { hasInternalMarkup } from "@/components/content-editor/message-format/content-editor-internal-markup";
import type { ContentEditorMessageToken } from "@/components/content-editor/message-format/content-editor-message-format";
import type { ContentEditorSegmentIntelligence } from "@/components/content-editor/shared/types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { resolveSegmentIntelligenceForDisplay } from "@/components/content-editor/workspace/store/content-editor-workspace-store-utils";

import { buildVocabulary, collectProjectWords, type ProjectWord } from "./suggest-words";

/**
 * Where a text box gets the words it offers. Both are called while typing, and read only what the
 * editor has already loaded.
 */
export type WordCompletionSource = {
  targetLocale: string;
  /** The string's glossary terms, memory matches and AI suggestion. */
  getIntelligence: () => ContentEditorSegmentIntelligence | null;
  /** Saved translations of other strings into the same language. */
  getOtherTranslations: () => readonly string[];
};

/** The newest translations are plenty. Going through more could be felt while typing. */
const MAX_TRANSLATIONS = 2_000;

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
        return [...loaded].slice(-MAX_TRANSLATIONS).flatMap((id) => {
          const saved = workspace.targetState(id)?.savedTargetText;
          return saved ? [saved] : [];
        });
      },
    }),
    [queryClient, workspace, segmentId, targetLocale, queueLocale, organizationSlug, projectId],
  );
}

/**
 * The words a text box can offer right now, for its editor to ask on every typed character. The
 * string's own matches can arrive while people type, so they are read each time. The words of the
 * other translations are many, and collected again only when there are more translations.
 */
export function useWordVocabulary(
  source: WordCompletionSource | undefined,
  sourceTokens: readonly ContentEditorMessageToken[],
) {
  const latest = useRef({ source, sourceTokens });
  latest.current = { source, sourceTokens };
  const collected = useRef<{ source: WordCompletionSource; count: number; words: ProjectWord[] }>(
    undefined,
  );

  return useCallback(() => {
    const { source: current, sourceTokens: tokens } = latest.current;
    if (!current) return null;
    const translations = current.getOtherTranslations();
    if (collected.current?.source !== current || collected.current.count !== translations.length) {
      collected.current = {
        source: current,
        count: translations.length,
        words: collectProjectWords(translations.slice(-MAX_TRANSLATIONS), current.targetLocale),
      };
    }
    return buildVocabulary({
      targetLocale: current.targetLocale,
      intelligence: current.getIntelligence(),
      // A plural message is a whole sentence, and an internal marker is nothing people type.
      placeholders: tokens
        .filter((token) => token.kind !== "icu" && !hasInternalMarkup(token.literal))
        .map((token) => token.literal),
      projectWords: collected.current.words,
    });
  }, []);
}
