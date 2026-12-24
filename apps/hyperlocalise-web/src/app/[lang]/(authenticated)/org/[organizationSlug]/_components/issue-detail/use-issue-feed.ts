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
import { useInfiniteQuery } from "@tanstack/react-query";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import type { IssueComment, IssueCommentAgentReply } from "./use-issue-comments";
import type { IssueActivity } from "./use-issue-activities";

export type IssueFeedItem =
  | { kind: "activity"; activity: IssueActivity }
  | {
      kind: "comment_thread";
      root: IssueComment;
      replies: IssueComment[];
    };

export type IssueFeedPage = {
  items: IssueFeedItem[];
  total: number;
  nextCursor: string | null;
};

/** How often the feed is read while the agent works on a reply. */
export const AGENT_REPLY_POLL_MS = 3_000;

export const ISSUE_FEED_PAGE_SIZE = 100;

export function issueFeedQueryKey(organizationSlug: string, projectId: string, issueId: string) {
  return ["issue-feed", organizationSlug, projectId, issueId] as const;
}

export function feedComments(pages: readonly IssueFeedPage[]): IssueComment[] {
  return pages.flatMap((page) =>
    page.items.flatMap((item) =>
      item.kind === "comment_thread" ? [item.root, ...item.replies] : [],
    ),
  );
}

export function isAgentReplyRunning({ agentReply }: IssueComment) {
  return agentReply?.status === "queued" || agentReply?.status === "running";
}

export type IssueCurrentAgentReply = IssueCommentAgentReply & {
  /** The comment that asked for it. */
  askedInCommentId: string;
};

/**
 * The agent's reply to show for the query as a whole: one it is working on, or else the one asked
 * for last. A reply that was deleted no longer counts.
 */
export function currentAgentReply(
  comments: readonly IssueComment[],
): IssueCurrentAgentReply | null {
  const asked = comments
    .filter(({ agentReply }) => agentReply && !isDeletedReply(agentReply))
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const comment = asked.find(isAgentReplyRunning) ?? asked[0];
  return comment?.agentReply ? { ...comment.agentReply, askedInCommentId: comment.id } : null;
}

/** When the query got the status it has. Null while the loaded activity does not reach that far. */
export function currentStatusSince(
  issue: { status: string; createdAt: string } | undefined,
  pages: readonly IssueFeedPage[],
) {
  if (!issue || pages.length === 0) return null;
  const changes = pages.flatMap(({ items }) =>
    items.flatMap((item) =>
      item.kind === "activity" && item.activity.type === "status_changed" ? [item.activity] : [],
    ),
  );
  const latest = changes.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (latest) return latest.nextStatus === issue.status ? latest.createdAt : null;
  return pages.at(-1)?.nextCursor ? null : issue.createdAt;
}

function isDeletedReply({ status, replyCommentId }: IssueCommentAgentReply) {
  return status === "done" && !replyCommentId;
}

export function useIssueFeedQuery({
  organizationSlug,
  projectId,
  issueId,
  enabled = true,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
  enabled?: boolean;
}) {
  const { client: goSvcClient } = useGoSvcClient();

  return useInfiniteQuery({
    queryKey: issueFeedQueryKey(organizationSlug, projectId, issueId),
    enabled: Boolean(organizationSlug && projectId && issueId && enabled),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      try {
        return (await goSvcClient.issueSheet.feed(organizationSlug, projectId, issueId, {
          limit: ISSUE_FEED_PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        })) as IssueFeedPage;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Failed to load issue feed"), { cause: error });
      }
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: ({ state }) =>
      feedComments(state.data?.pages ?? []).some(isAgentReplyRunning) ? AGENT_REPLY_POLL_MS : false,
  });
}
