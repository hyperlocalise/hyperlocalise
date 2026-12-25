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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { livePollInterval } from "@/lib/harmonia/use-project-status";
import { syncedIssueFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQuery } from "@/lib/harmonia/use-synced-queries";

import type { IssueDetailIssue } from "@/packages/queries/answering-queries/issue-detail";

/**
 * How often an open query is read again without live sync, so that people who share it see each
 * other's changes.
 */
const REFRESH_MS = 15_000;
/**
 * The same with live sync, for a query about a string. An edit of the string's source text, which
 * the query shows, is not a change to the query, so live sync does not report it.
 */
const LIVE_STRING_REFRESH_MS = 60_000;

export function issueDetailQueryKey(organizationSlug: string, projectId: string, issueId: string) {
  return ["issue-detail", organizationSlug, projectId, issueId] as const;
}

/** The query was deleted, or the person may no longer open it. */
function isGone(error: unknown) {
  return error instanceof GoSvcClientError && (error.status === 404 || error.status === 403);
}

export function useIssueDetailQuery({
  organizationSlug,
  projectId,
  issueId,
  enabled = true,
}: {
  organizationSlug: string;
  projectId: string | undefined;
  issueId: string | undefined;
  enabled?: boolean;
}) {
  const { client: goSvcClient } = useGoSvcClient();
  const queryClient = useQueryClient();
  const queryKey = issueDetailQueryKey(organizationSlug, projectId ?? "", issueId ?? "");

  const { isLive, queryAfter } = useSyncedQuery({
    projectId,
    queryId: issueId,
    enabled,
    onChange: (changed) => {
      if (changed === "query") void queryClient.invalidateQueries({ queryKey });
    },
  });

  return useQuery({
    queryKey,
    enabled: enabled && Boolean(projectId && issueId),
    refetchInterval: (query) =>
      livePollInterval(isLive, query, REFRESH_MS) ||
      (query.state.data?.translationKeyId ? LIVE_STRING_REFRESH_MS : false),
    refetchOnWindowFocus: "always",
    select: (issue): IssueDetailIssue => {
      const synced = queryAfter(queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0);
      return synced ? { ...issue, ...syncedIssueFields(synced) } : issue;
    },
    queryFn: async () => {
      try {
        const body = await goSvcClient.issueSheet.get(organizationSlug, projectId!, issueId!);
        return body.issue;
      } catch (error) {
        // A lost connection must not close a query that is open, with what was typed in it.
        const open = queryClient.getQueryData<IssueDetailIssue>(queryKey);
        if (open && !isGone(error)) {
          return open;
        }
        throw new Error(goSvcErrorMessage(error, "Couldn't load the issue"), { cause: error });
      }
    },
  });
}
