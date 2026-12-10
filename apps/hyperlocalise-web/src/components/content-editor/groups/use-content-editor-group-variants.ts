"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { withCatBranch } from "@/lib/go-svc/go-svc-cat-api";

import { flattenCatGroupCopies } from "./content-editor-group-copies";
import { useContentEditorGrouping } from "./content-editor-grouping-context";

type GroupedSegment = { occurrenceCount?: number; divergentLocales?: string[] };

/** True when the copies behind a grouped row do not share one translation in `locale`. */
export function isGroupTranslationDivergent(segment: GroupedSegment, locale: string) {
  return (segment.occurrenceCount ?? 0) > 1 && Boolean(segment.divergentLocales?.includes(locale));
}

export function useHasGroupTranslationVariants(segment: GroupedSegment, locale: string) {
  const grouping = useContentEditorGrouping();
  return grouping?.view === "grouped" && isGroupTranslationDivergent(segment, locale);
}

export function catGroupVariantsQueryKeyRoot(organizationSlug: string, projectId: string) {
  return ["cat-group-variants", organizationSlug, projectId] as const;
}

function useCatGroupVariantsQuery(input: { segmentId: string; locale: string; enabled: boolean }) {
  const grouping = useContentEditorGrouping();
  return useQuery({
    queryKey: [
      ...catGroupVariantsQueryKeyRoot(grouping?.organizationSlug ?? "", grouping?.projectId ?? ""),
      grouping?.sourcePath ?? "",
      grouping?.sourcePaths ?? null,
      grouping?.branch ?? null,
      input.locale,
      input.segmentId,
    ],
    queryFn: async ({ signal }) => {
      const body = await grouping!.client.cat.groupVariants(
        grouping!.organizationSlug,
        grouping!.projectId,
        input.segmentId,
        {
          targetLocale: input.locale,
          sourcePath: grouping!.sourcePath,
          groupSourcePath: grouping!.sourcePath,
          ...(grouping!.sourcePaths ? { groupSourcePaths: grouping!.sourcePaths } : {}),
        },
        withCatBranch(grouping!.branch, { signal }),
      );
      return body.variants;
    },
    enabled: input.enabled && grouping !== null,
    staleTime: 30_000,
  });
}

/**
 * Distinct translations among the identical source strings a grouped row stands for.
 * Only fetched for rows the queue reports as divergent in `locale`.
 */
export function useContentEditorGroupVariants(input: {
  segment: GroupedSegment & { id: string };
  locale: string;
}) {
  const enabled = useHasGroupTranslationVariants(input.segment, input.locale);
  return useCatGroupVariantsQuery({ segmentId: input.segment.id, locale: input.locale, enabled });
}

/**
 * Every copy a merged row stands for, with each copy's key, note and character limit.
 * Shares the variants request, so a divergent row does not fetch twice.
 */
export function useContentEditorGroupCopies(input: {
  segmentId?: string;
  occurrenceCount?: number;
  locale?: string;
}) {
  const grouping = useContentEditorGrouping();
  const enabled =
    grouping?.view === "grouped" &&
    Boolean(input.segmentId) &&
    Boolean(input.locale) &&
    (input.occurrenceCount ?? 0) > 1;
  const query = useCatGroupVariantsQuery({
    segmentId: input.segmentId ?? "",
    locale: input.locale ?? "",
    enabled,
  });
  const copies = useMemo(
    () => (query.data ? flattenCatGroupCopies(query.data) : undefined),
    [query.data],
  );
  return {
    enabled,
    isLoading: enabled && query.isPending,
    isError: enabled && query.isError,
    copies,
  };
}
