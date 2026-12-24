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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { useUndoToast } from "@/components/content-editor/intelligence/use-undo-toast";
import type { CatAlternative } from "@/lib/go-svc/go-svc-cat-alternatives.types";
import { withCatBranch } from "@/lib/go-svc/go-svc-cat-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import type {
  ContentEditorTranslationVersions,
  TranslationVersionsSegment,
} from "./content-editor-translation-versions-context";
import { contentEditorTranslationVersionsMessages as messages } from "./content-editor-translation-versions.messages";

function alternativesRequest(
  versions: ContentEditorTranslationVersions,
  segment: TranslationVersionsSegment,
) {
  return {
    address: [versions.organizationSlug, versions.projectId, segment.id] as const,
    query: {
      sourcePath: segment.sourcePath ?? versions.sourcePath,
      targetLocale: segment.targetLocale,
    },
    options: withCatBranch(versions.branch),
    queryKey: [
      "content-editor-translation-alternatives",
      versions.organizationSlug,
      versions.projectId,
      versions.branch ?? null,
      segment.id,
      segment.targetLocale,
    ] as const,
  };
}

export function useTranslationAlternatives(
  versions: ContentEditorTranslationVersions,
  segment: TranslationVersionsSegment,
) {
  const { address, query, options, queryKey } = alternativesRequest(versions, segment);
  return useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      versions.client.cat.alternatives(...address, query, { ...options, signal }),
    select: (response) => response.alternatives,
  });
}

/** Keeps a text as an alternative of the string, and says why when it can't. */
export function useKeepTranslationAlternative(
  versions: ContentEditorTranslationVersions,
  segment: TranslationVersionsSegment,
) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { address, query, options, queryKey } = alternativesRequest(versions, segment);
  return useMutation({
    mutationFn: (text: string) =>
      versions.client.cat.addAlternative(...address, { ...query, text }, options),
    onError: (error) => {
      const code = error instanceof GoSvcClientError ? error.code : null;
      toast.error(
        intl.formatMessage(
          code === "too_many_alternatives"
            ? messages.tooMany
            : code === "cat_segment_locked"
              ? messages.locked
              : messages.keepFailed,
        ),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}

export function useDeleteTranslationAlternative(
  versions: ContentEditorTranslationVersions,
  segment: TranslationVersionsSegment,
) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const showUndo = useUndoToast();
  const { address, query, options, queryKey } = alternativesRequest(versions, segment);
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  return useMutation({
    mutationFn: (alternative: CatAlternative) =>
      versions.client.cat.deleteAlternative(...address, alternative.id, query, options),
    onSuccess: (_result, { text }) =>
      showUndo(messages.deleted, async () => {
        await versions.client.cat.addAlternative(...address, { ...query, text }, options);
        await refresh();
      }),
    onError: () => {
      toast.error(intl.formatMessage(messages.deleteFailed));
    },
    onSettled: refresh,
  });
}
