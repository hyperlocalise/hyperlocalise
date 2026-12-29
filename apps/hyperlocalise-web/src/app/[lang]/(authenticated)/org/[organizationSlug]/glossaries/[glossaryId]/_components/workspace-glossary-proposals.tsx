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
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { GlossaryProposalReview } from "@/packages/glossaries/reviewing-proposals/glossary-proposal";
import { glossaryProposalsMessages as messages } from "@/packages/glossaries/reviewing-proposals/glossary-proposals.messages";
import { GlossaryProposalsTable } from "@/packages/glossaries/reviewing-proposals/glossary-proposals-table";

import { invalidateGlossaryContents } from "./invalidate-glossary";

const PAGE_SIZE = 50;

/** `GlossaryProposalsTable` with the terms that wait in one glossary. */
export function WorkspaceGlossaryProposals({
  organizationSlug,
  glossaryId,
  canReview,
}: {
  organizationSlug: string;
  glossaryId: string;
  canReview: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const proposalsQuery = useInfiniteQuery({
    queryKey: ["glossary-proposals", organizationSlug, glossaryId],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      goSvcClient.glossary.proposals.list(
        organizationSlug,
        glossaryId,
        { limit: PAGE_SIZE, offset: pageParam },
        { signal },
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((total, page) => total + page.proposals.length, 0);
      return lastPage.proposals.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });

  const review = async (body: GlossaryProposalReview) => {
    try {
      return await goSvcClient.glossary.proposals.review(organizationSlug, glossaryId, body);
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.reviewFailed)));
    } finally {
      // After a failure too: someone else may have reviewed these terms first.
      void invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);
    }
  };

  return (
    <GlossaryProposalsTable
      proposals={proposalsQuery.data?.pages.flatMap((page) => page.proposals) ?? []}
      total={proposalsQuery.data?.pages.at(-1)?.total ?? 0}
      status={proposalsQuery.isPending ? "loading" : proposalsQuery.isError ? "failed" : "ready"}
      loadError={proposalsQuery.error?.message}
      retrying={proposalsQuery.isFetching}
      onRetry={() => void proposalsQuery.refetch()}
      canReview={canReview}
      hasMore={proposalsQuery.hasNextPage}
      loadingMore={proposalsQuery.isFetchingNextPage}
      onLoadMore={() => void proposalsQuery.fetchNextPage()}
      onReview={review}
    />
  );
}
