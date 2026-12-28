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
import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { InfiniteData } from "@tanstack/react-query";

import type { QueryReply } from "@/lib/harmonia/gen/harmonia/v1/entities_pb";
import { isoTime } from "@/lib/harmonia/synced-query-fields";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import type {
  IssueComment,
  IssueCommentAgentReply,
} from "@/packages/queries/answering-queries/issue-feed";
import type { IssueFeedPage } from "./use-issue-feed";
import type { IssueFeedItem } from "@/packages/queries/answering-queries/issue-feed";

/** go-svc's agentReplyStaleAfter: an answer that nothing has worked on for this long has failed. */
const AGENT_REPLY_STALE_MS = 15 * 60 * 1000;
const AGENT_REPLY_STATUSES: readonly string[] = ["queued", "running", "done", "failed"];

function agentReply({ agentAnswer }: QueryReply): IssueCommentAgentReply | undefined {
  if (!agentAnswer || !AGENT_REPLY_STATUSES.includes(agentAnswer.status)) return undefined;
  const { status, updatedAt } = agentAnswer;
  const isWorking = status === "queued" || status === "running";
  if (isWorking && updatedAt && Date.now() - timestampMs(updatedAt) > AGENT_REPLY_STALE_MS)
    return {
      status: "failed",
      errorCode: "agent_reply_timed_out",
      replyCommentId: agentAnswer.replyId || null,
    };
  return {
    status: status as IssueCommentAgentReply["status"],
    errorCode: agentAnswer.errorCode || null,
    replyCommentId: agentAnswer.replyId || null,
  };
}

export type SyncedCommentContext = {
  projectId: string;
  organizationId: string;
  /** The person who reads, and their name for a reply that is not sent yet. */
  userId: string;
  userName: string;
};

function commentFromReply(
  reply: QueryReply,
  known: IssueComment | undefined,
  { projectId, organizationId, userId, userName }: SyncedCommentContext,
): IssueComment {
  const isOwn = !reply.byAgent && reply.authorUserId === userId;
  const answer = agentReply(reply);
  return {
    id: reply.id,
    issueId: reply.queryId,
    projectId,
    organizationId,
    parentId: reply.parentId || null,
    path: reply.path,
    depth: reply.depth,
    body: reply.body,
    author: reply.byAgent
      ? {
          kind: "agent",
          userId: null,
          displayName: AGENT_DISPLAY_NAME,
          email: null,
          avatarUrl: null,
        }
      : reply.authorUserId
        ? (known?.author ?? {
            kind: "user",
            userId: reply.authorUserId,
            displayName: reply.authorName || (isOwn ? userName : "") || "Unknown",
            email: null,
            avatarUrl: reply.authorAvatarUrl || null,
          })
        : null,
    mentionedUserIds: reply.mentionedUserIds,
    mentionedIssueIds: reply.mentionedQueryIds,
    createdAt: isoTime(reply.createdAt),
    updatedAt: isoTime(reply.updatedAt),
    // Whether the person is an admin does not sync, so for others' replies REST says it. A reply
    // that the server does not have yet cannot be changed.
    canEdit: known?.canEdit ?? (isOwn && reply.path !== ""),
    canDelete: known?.canDelete ?? (isOwn && reply.path !== ""),
    ...(answer ? { agentReply: answer } : {}),
  };
}

const itemTime = (item: IssueFeedItem) =>
  item.kind === "activity" ? item.activity.createdAt : item.root.createdAt;

/** Activity before replies at the same moment, as in the API. */
function byTime(left: IssueFeedItem, right: IssueFeedItem) {
  const order = itemTime(left).localeCompare(itemTime(right));
  if (order !== 0 || left.kind === right.kind) return order;
  return left.kind === "activity" ? -1 : 1;
}

/** The query's discussion from its synced replies, with the thread of each top-level one in order. */
function threadsOf(replies: readonly QueryReply[], toComment: (reply: QueryReply) => IssueComment) {
  const answers = Map.groupBy(replies, (reply) => reply.parentId);
  // An unsent reply has no path, and goes after the others.
  const inOrder = (list: readonly QueryReply[]) =>
    list.toSorted((left, right) => {
      if (!left.path || !right.path) return Number(!left.path) - Number(!right.path);
      return left.path < right.path ? -1 : left.path > right.path ? 1 : 0;
    });
  const under = (id: string): IssueComment[] =>
    inOrder(answers.get(id) ?? []).flatMap((reply) => [toComment(reply), ...under(reply.id)]);
  return inOrder(answers.get("") ?? []).map((root): IssueFeedItem => ({
    kind: "comment_thread",
    root: toComment(root),
    replies: under(root.id),
  }));
}

/** The discussion as REST gave it, with the replies that it does not have yet. */
function withAddedReplies(
  threads: readonly Extract<IssueFeedItem, { kind: "comment_thread" }>[],
  added: readonly QueryReply[],
  toComment: (reply: QueryReply) => IssueComment,
): IssueFeedItem[] {
  const answered = threads.map((thread) => {
    const ids = new Set([thread.root.id, ...thread.replies.map(({ id }) => id)]);
    const answers = added.filter(({ id, parentId }) => ids.has(parentId) && ids.add(id));
    return answers.length > 0
      ? { ...thread, replies: [...thread.replies, ...answers.map(toComment)] }
      : thread;
  });
  return [...answered, ...threadsOf(added, toComment)];
}

/**
 * The feed with its discussion replaced by the synced replies, or with them added when they are not
 * all there are. Activity stays as REST gave it. A
 * reply later than the pages that are loaded waits for its page, as before.
 */
export function feedWithReplies<PageParam>(
  data: InfiniteData<IssueFeedPage, PageParam>,
  replies: readonly QueryReply[],
  context: SyncedCommentContext,
  hasAllReplies = true,
): InfiniteData<IssueFeedPage, PageParam> {
  const known = new Map<string, IssueComment>();
  const threads = data.pages.flatMap(({ items }) =>
    items.filter((item) => item.kind === "comment_thread"),
  );
  for (const { root, replies: answers } of threads)
    for (const comment of [root, ...answers]) known.set(comment.id, comment);
  const toComment = (reply: QueryReply) => commentFromReply(reply, known.get(reply.id), context);
  let rest = hasAllReplies
    ? threadsOf(replies, toComment)
    : withAddedReplies(
        threads,
        replies.filter(({ id }) => !known.has(id)),
        toComment,
      );
  const pages = data.pages.map((page): IssueFeedPage => {
    const last = page.items.at(-1);
    const end = page.nextCursor && last ? itemTime(last) : undefined;
    const isHere = (item: IssueFeedItem) => end === undefined || itemTime(item) <= end;
    const threads = rest.filter(isHere);
    rest = rest.filter((item) => !isHere(item));
    const activities = page.items.filter((item) => item.kind === "activity");
    return { ...page, items: [...activities, ...threads].toSorted(byTime) };
  });
  return { ...data, pages };
}
