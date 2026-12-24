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

import type { IssueDetailIssue } from "./issue-detail-utils";

/** How often an open query is read again, so that people who share it see each other's changes. */
const REFRESH_MS = 15_000;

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

  return useQuery({
    queryKey,
    enabled: enabled && Boolean(projectId && issueId),
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: "always",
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
        throw new Error(goSvcErrorMessage(error, "Failed to load issue"), { cause: error });
      }
    },
  });
}
