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
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import type { MemoryArchiveResult } from "@/lib/go-svc/go-svc-client.types";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import { ChooseTranslationsPage } from "@/packages/memories/choosing-translations/choose-translations-page";
import { chooseTranslationsPageMessages as messages } from "@/packages/memories/choosing-translations/choose-translations-page.messages";

import { tmEntryReviewSummaryQueryKey } from "../../_components/tm-entry-review";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "../../_components/tm-entry-search";

const PAGE_SIZE = 50;

/** Somebody changed an entry of the text after it was loaded. */
const isOutdated = (error: unknown) =>
  error instanceof Error &&
  error.cause instanceof GoSvcClientError &&
  error.cause.code === "stale_memory_entry";

/** Cleans up the texts of a memory that have more than one translation in a language. */
export function WorkspaceChooseTranslationsPage({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [language, setLanguage] = useState<string | null>(null);
  const targetLocale = language ?? undefined;
  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.loadFailed),
      }),
  });
  const memory = memoryQuery.data;
  const canReview = memory?.capabilities?.review.allowed ?? false;
  const textsQuery = useInfiniteQuery({
    queryKey: ["translation-memory-differing-texts", organizationSlug, memoryId, language],
    enabled: !loading && canReview,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      withGoSvcErrorReason(
        client.memory.entries.differingTexts(
          organizationSlug,
          memoryId,
          { targetLocale, cursor: pageParam, limit: PAGE_SIZE },
          { signal },
        ),
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    // The list stays as it is while people decide. Each visit starts with fresh texts.
    staleTime: Infinity,
    gcTime: 0,
  });
  const { data, fetchNextPage, refetch } = textsQuery;
  const texts = useMemo(() => data?.pages.flatMap((page) => page.texts) ?? null, [data]);
  const onLoadMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);

  /** The memory's own page counts and lists its entries again when people go back to it. */
  const markChanged = () => {
    for (const queryKey of [
      [TM_ENTRY_SEARCH_QUERY_KEY, organizationSlug, memoryId],
      tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
      translationMemoryQueryKey(organizationSlug, memoryId),
    ]) {
      void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
    }
  };
  const save = async <Result,>(request: Promise<Result>) => {
    const result = await withGoSvcErrorReason(request);
    markChanged();
    return result;
  };
  const { entries } = client.memory;
  const error = memoryQuery.error ?? (data ? null : textsQuery.error);

  return (
    <ChooseTranslationsPage
      memory={memory ? { name: memory.name, canReview } : null}
      texts={texts}
      summary={data?.pages[0]?.summary ?? null}
      language={language}
      onLanguageChange={setLanguage}
      loadError={error?.message}
      isRetrying={memoryQuery.isFetching || textsQuery.isFetching}
      onRetry={() => void (memoryQuery.error ? memoryQuery.refetch() : refetch())}
      hasMore={textsQuery.hasNextPage}
      onLoadMore={onLoadMore}
      isOutdated={isOutdated}
      memoryLink={<OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />}
      onDecide={async (decision) =>
        (await save(entries.decideDiffering(organizationSlug, memoryId, decision))).archive
      }
      onUndo={async ({ id, archivedAt }) => {
        for (;;) {
          const { undo } = await save(
            entries.undoDiffering(organizationSlug, memoryId, {
              id,
              archivedAt: archivedAt ?? undefined,
            }),
          );
          if (!undo.hasMore) return undo.text;
        }
      }}
      onArchiveDrafts={async () => {
        let archived = 0;
        let archivedAt: string | null = null;
        for (;;) {
          let archive: MemoryArchiveResult;
          try {
            ({ archive } = await save(
              entries.archiveDifferingDrafts(organizationSlug, memoryId, {
                targetLocale,
                archivedAt: archivedAt ?? undefined,
              }),
            ));
          } catch (error) {
            // Undo still brings back what is archived, and the other drafts stay in the list.
            if (archived > 0) return { archived, archivedAt };
            throw error;
          }
          archived += archive.archived;
          archivedAt ??= archive.archivedAt;
          if (!archive.hasMore) return { archived, archivedAt };
        }
      }}
      onReload={async () => {
        await refetch({ throwOnError: true });
      }}
    />
  );
}
