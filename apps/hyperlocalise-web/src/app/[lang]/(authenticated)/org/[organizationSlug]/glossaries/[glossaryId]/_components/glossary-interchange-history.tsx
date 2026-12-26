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
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import type { GlossaryInterchangeRun } from "@/lib/go-svc/go-svc-client.types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GlossaryRunHistory } from "@/packages/glossaries/exchanging-terms/glossary-run-history";

const PAGE_SIZE = 20;

/** How long a run may wait for its file before the history stops checking on it. */
const UPLOAD_WAIT_MS = 15 * 60 * 1000;

/** A run that waits for a file longer than this was left on the import page. */
function isAbandonedUpload(run: GlossaryInterchangeRun) {
  return (
    run.status === "upload_pending" &&
    Date.now() - new Date(run.createdAt).getTime() > UPLOAD_WAIT_MS
  );
}

/** `GlossaryRunHistory` with the imports and exports of one glossary. */
export function GlossaryInterchangeHistory({
  organizationSlug,
  glossaryId,
}: {
  organizationSlug: string;
  glossaryId: string;
}) {
  const { client, loading } = useGoSvcClient();
  const glossaryQuery = useQuery({
    queryKey: ["glossary", organizationSlug, glossaryId],
    enabled: !loading,
    queryFn: () => client.glossary.get(organizationSlug, glossaryId),
  });
  const query = useInfiniteQuery({
    queryKey: ["glossary-interchange-runs", organizationSlug, glossaryId],
    enabled: !loading,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.glossary.listRuns(
        organizationSlug,
        glossaryId,
        { limit: PAGE_SIZE, cursor: pageParam },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: (current) =>
      current.state.data?.pages.some((page) =>
        page.runs.some(
          (run) => !["completed", "failed"].includes(run.status) && !isAbandonedUpload(run),
        ),
      )
        ? 3000
        : false,
  });
  const glossaryHref = `/org/${organizationSlug}/glossaries/${glossaryId}`;

  return (
    <GlossaryRunHistory
      runs={query.data?.pages.flatMap((page) => page.runs) ?? []}
      status={loading || query.isPending ? "loading" : query.isError ? "failed" : "ready"}
      onRetry={() => void query.refetch()}
      glossaryName={glossaryQuery.data?.glossary.name}
      backLink={<OrgNavLink href={glossaryHref} />}
      reportLink={(runId) => <OrgNavLink href={`${glossaryHref}/imports/${runId}`} />}
      hasMore={query.hasNextPage}
      loadingMore={query.isFetchingNextPage}
      onLoadMore={() => void query.fetchNextPage()}
    />
  );
}
