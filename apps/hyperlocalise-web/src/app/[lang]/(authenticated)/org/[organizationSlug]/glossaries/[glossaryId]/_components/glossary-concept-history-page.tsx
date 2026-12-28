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
import {
  conceptHistoryCategories,
  GlossaryConceptHistory,
  NO_CONCEPT_HISTORY_FILTERS,
} from "@/packages/glossaries/tracking-glossary-changes/glossary-concept-history";
import { useMemo, useState } from "react";
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import type { GlossaryHistoryPageResponse } from "@/lib/glossary/glossary-api.schema";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  GlossaryCompareVersionsDialog,
  type ComparedVersions,
} from "@/packages/glossaries/tracking-glossary-changes/glossary-compare-versions-dialog";
import type { GlossaryWayBack } from "@/packages/glossaries/tracking-glossary-changes/glossary-changes";
import { glossaryConceptHistoryMessages as messages } from "@/packages/glossaries/tracking-glossary-changes/glossary-concept-history.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";
import { useGlossary } from "./use-glossary";

const PAGE_SIZE = 50;

/** Every change to one concept and its terms, with the way back from each one. */
export function GlossaryConceptHistoryPage({
  organizationSlug,
  glossaryId,
  conceptId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  conceptId: string;
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { glossary, canContribute } = useGlossary({
    organizationSlug,
    glossaryId,
    canManageGlossaries,
  });
  const [filters, setFilters] = useState(NO_CONCEPT_HISTORY_FILTERS);
  const { kind, locale } = filters;
  const [compared, setCompared] = useState<ComparedVersions | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const conceptHref = `/org/${organizationSlug}/glossaries/${glossaryId}/concepts/${conceptId}`;
  const category = conceptHistoryCategories(kind);

  const conceptQuery = useQuery({
    queryKey: ["glossary-concept", organizationSlug, glossaryId, conceptId],
    queryFn: async ({ signal }) => {
      const body = await goSvcClient.glossary.concepts.get(
        organizationSlug,
        glossaryId,
        conceptId,
        { includeTerms: false },
        { signal },
      );
      return body.concept;
    },
    // A deleted concept is a 404; its history still loads.
    retry: false,
  });

  const historyQuery = useInfiniteQuery({
    queryKey: [
      "glossary-history",
      organizationSlug,
      glossaryId,
      "concept",
      conceptId,
      kind,
      locale,
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) =>
      (await goSvcClient.glossary.concepts.history(
        organizationSlug,
        glossaryId,
        {
          conceptId,
          limit: PAGE_SIZE,
          ...(category ? { category } : {}),
          ...(locale ? { locale } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        { signal },
      )) as unknown as GlossaryHistoryPageResponse,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const events = useMemo(
    () => historyQuery.data?.pages.flatMap((page) => page.events) ?? [],
    [historyQuery.data?.pages],
  );
  const conceptName = conceptQuery.data?.primaryTerm ?? events[0]?.primaryTerm ?? null;

  useAppShellBreadcrumbAppend({
    id: "glossary-concept-history",
    label: conceptName ?? intl.formatMessage(messages.titleFallback),
    isLoading: conceptQuery.isLoading,
  });

  const restore = async (eventId: string, way: GlossaryWayBack) => {
    const change = [organizationSlug, glossaryId, conceptId, eventId] as const;
    try {
      await (way === "version"
        ? goSvcClient.glossary.concepts.historyRestoreVersion(...change)
        : goSvcClient.glossary.concepts.historyRestore(...change));
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.restoreFailed)), {
        cause: error,
      });
    } finally {
      await invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);
    }
  };

  const [before, after] = useQueries({
    queries: [compared?.before, compared?.after].map((eventId = "") => ({
      // A snapshot takes back every later change, so a new change does not alter it.
      queryKey: ["glossary-concept-snapshot", organizationSlug, glossaryId, conceptId, eventId],
      enabled: eventId !== "",
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        goSvcClient.glossary.concepts.historySnapshot(
          organizationSlug,
          glossaryId,
          conceptId,
          eventId,
          { signal },
        ),
    })),
  });
  const failedVersion = [before, after].find((query) => query?.isError);

  return (
    <>
      <GlossaryConceptHistory
        conceptName={conceptName}
        backLink={<OrgNavLink href={conceptHref} />}
        languages={glossary?.languages.map((language) => language.locale) ?? []}
        filters={filters}
        onFiltersChange={setFilters}
        events={events}
        loading={historyQuery.isPending}
        loadError={historyQuery.error?.message}
        retrying={historyQuery.isFetching}
        onRetry={() => void historyQuery.refetch()}
        hasMore={historyQuery.hasNextPage}
        loadingMore={historyQuery.isFetchingNextPage}
        onLoadMore={() => void historyQuery.fetchNextPage()}
        canRestore={canContribute}
        onRestore={restore}
        onCompare={() => {
          setCompared({ before: events[1]!.id, after: events[0]!.id });
          setCompareOpen(true);
        }}
      />
      {compared ? (
        <GlossaryCompareVersionsDialog
          open={compareOpen}
          onOpenChange={setCompareOpen}
          events={events}
          compared={compared}
          onComparedChange={setCompared}
          versions={
            before?.data && after?.data ? { before: before.data, after: after.data } : undefined
          }
          loadError={failedVersion?.error?.message}
          retrying={failedVersion?.isFetching ?? false}
          onRetry={() => void failedVersion?.refetch()}
        />
      ) : null}
    </>
  );
}
