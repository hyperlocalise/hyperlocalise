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
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { buildOrganizationPath } from "@/components/app-shell/navigation-config";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  NotionConnection,
  NotionPages,
} from "@/packages/notion/choosing-pages/notion-page-picker";

function connectionOf(error: unknown): NotionConnection {
  const code = error instanceof GoSvcClientError ? error.code : null;
  if (code === "pipes_not_connected") return "missing";
  return code === "pipes_needs_reauthorization" ? "expired" : "connected";
}

/** What `NotionPagePicker` offers: pages, or databases, that the person's Notion account can read. */
export function useNotionPages({
  organizationSlug,
  kind,
}: {
  organizationSlug: string;
  kind: "page" | "database";
}) {
  const { client, loading } = useGoSvcClient();
  const [search, onSearchChange] = useState("");
  const query = useInfiniteQuery({
    queryKey: ["notion-pages", organizationSlug, kind, search],
    enabled: !loading,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.notion.listPages(
        organizationSlug,
        { query: search, cursor: pageParam, kind },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: (count, error) => connectionOf(error) === "connected" && count < 2,
  });
  const found: NotionPages = {
    pages: query.data?.pages.flatMap((page) => page.pages) ?? [],
    loading: loading || query.isPending,
    searching: query.isFetching,
    loadFailed: query.isError,
    onRetry: () => void query.refetch(),
    hasMore: query.hasNextPage,
    loadingMore: query.isFetchingNextPage,
    onLoadMore: () => void query.fetchNextPage(),
  };
  return {
    connection: connectionOf(query.error),
    found,
    onSearchChange,
    integrationsLink: <OrgNavLink href={buildOrganizationPath(organizationSlug, "integrations")} />,
  };
}
