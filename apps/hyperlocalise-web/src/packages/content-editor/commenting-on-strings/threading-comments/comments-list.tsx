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
import { CheckIcon } from "@phosphor-icons/react/ssr";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Comment, CommentList, CommentThread } from "@/components/ui/comment";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { isOpenIssueStatus } from "@/packages/content-editor/filtering-strings/queue-filter";
import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

import { commentsMessages } from "../comments.messages";
import { commentAuthor } from "./comment-author";

/** A comment without replies, or an issue that can be resolved. */
export function ContentEditorEditorCommentItem({
  comment,
  isResolvingComment,
  isPostingComment,
  resolvingCommentId,
  onResolveComment,
}: {
  comment: ContentEditorSegmentComment;
  isResolvingComment: boolean;
  isPostingComment: boolean;
  resolvingCommentId: string | null;
  onResolveComment?: (commentId: string) => void | Promise<void>;
}) {
  const isIssue = comment.type === "issue";
  const isOpenIssue = isIssue && isOpenIssueStatus(comment.status);
  return (
    <CommentThread>
      <Comment
        author={commentAuthor(comment)}
        at={comment.createdAt}
        mark={
          isIssue ? (
            <StatusBadge status={isOpenIssue ? "waiting" : "done"}>
              <FormattedMessage
                {...(isOpenIssue
                  ? commentsMessages.commentIssueLabel
                  : commentsMessages.resolvedIssueLabel)}
              />
            </StatusBadge>
          ) : null
        }
        actions={
          isOpenIssue && onResolveComment ? (
            <Button
              variant="quiet"
              size="compact"
              onClick={() => void onResolveComment(comment.id)}
              pending={isResolvingComment && resolvingCommentId === comment.id}
              pendingLabel={<FormattedMessage {...commentsMessages.resolvingIssue} />}
              disabled={
                isResolvingComment ||
                isPostingComment ||
                (resolvingCommentId !== null && resolvingCommentId !== comment.id)
              }
            >
              <CheckIcon />
              <FormattedMessage {...commentsMessages.resolveIssue} />
            </Button>
          ) : null
        }
      >
        {/* A TMS sends plain text, where a # or * is only that. */}
        <Text
          breakBehavior="anywhere"
          size="small"
          lineHeight="loose"
          tone="content"
          preserveWhitespace
        >
          {comment.text}
        </Text>
      </Comment>
    </CommentThread>
  );
}

function CommentsSkeleton() {
  return (
    <CommentList busy>
      {Array.from({ length: 2 }, (_, index) => (
        <li key={index} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2.5">
          <Skeleton shape="round" height={6} width={6} />
          <Rows spacing="1u">
            <Skeleton shape="round" height={4} width={24} />
            <Skeleton shape="round" height={4} width="full" />
          </Rows>
        </li>
      ))}
    </CommentList>
  );
}

/** The comments of a connected TMS, which has no threads, and what shows before there are any. */
export function ContentEditorEditorCommentsList({
  comments,
  isLoading,
  isResolvingComment,
  isPostingComment,
  resolvingCommentId,
  onResolveComment,
}: {
  comments: ContentEditorSegmentComment[];
  isLoading: boolean;
  isResolvingComment: boolean;
  isPostingComment: boolean;
  resolvingCommentId: string | null;
  onResolveComment?: (commentId: string) => void | Promise<void>;
}) {
  if (isLoading) {
    return <CommentsSkeleton />;
  }

  if (comments.length === 0) {
    return (
      <Text size="small" tone="content">
        <FormattedMessage {...commentsMessages.noComments} />
      </Text>
    );
  }

  return (
    <CommentList>
      {comments.map((comment) => (
        <ContentEditorEditorCommentItem
          key={comment.id}
          comment={comment}
          isResolvingComment={isResolvingComment}
          isPostingComment={isPostingComment}
          resolvingCommentId={resolvingCommentId}
          onResolveComment={onResolveComment}
        />
      ))}
    </CommentList>
  );
}
