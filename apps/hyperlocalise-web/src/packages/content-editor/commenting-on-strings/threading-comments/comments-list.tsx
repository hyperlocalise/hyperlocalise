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
import { FormattedMessage, type IntlShape } from "react-intl";

import { List } from "@/components/ui/list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";

import { ContentEditorCommentAvatar } from "@/packages/content-editor/working-together/person-avatar";
import { isOpenIssueStatus } from "@/packages/content-editor/filtering-strings/queue-filter";
import { commentsMessages } from "../comments.messages";
import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

import { formatCommentTimestamp } from "./format-comment-time";

/** A comment without replies, or an issue that can be resolved. */
export function ContentEditorEditorCommentItem({
  comment,
  intl,
  isResolvingComment,
  isPostingComment,
  resolvingCommentId,
  onResolveComment,
}: {
  comment: ContentEditorSegmentComment;
  intl: IntlShape;
  isResolvingComment: boolean;
  isPostingComment: boolean;
  resolvingCommentId: string | null;
  onResolveComment?: (commentId: string) => void | Promise<void>;
}) {
  return (
    <Box
      tagName="li"
      borderRadius="medium"
      border="standard"
      background="canvas"
      padding="1.5u"
      display="flex"
      flexDirection="column"
      spacing="0.5u"
    >
      <Row spacing="1u">
        <ContentEditorCommentAvatar author={comment.author} authorUserId={comment.authorUserId} />
        <Box minWidth="0" flexSize="grow" display="flex" flexDirection="column" spacing="0.5u">
          <Row
            spacing="1u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            textSize="xsmall"
            textTone="subtlest"
          >
            {comment.type === "issue" ? (
              <Badge intent="destructive" appearance="muted">
                <FormattedMessage {...commentsMessages.commentIssueLabel} />
              </Badge>
            ) : null}
            {comment.author ? (
              <Text
                tagName="span"
                weight="medium"
                tone="content"
                size="inherit"
                breakBehavior="anywhere"
              >
                {comment.author}
              </Text>
            ) : null}
            {comment.createdAt ? (
              <Text tagName="span" size="inherit">
                {formatCommentTimestamp(intl, comment.createdAt)}
              </Text>
            ) : null}
            {comment.status ? <span className="capitalize">{comment.status}</span> : null}
          </Row>
          <Text breakBehavior="anywhere" size="small" lineHeight="relaxed" tone="content">
            {comment.text}
          </Text>
        </Box>
      </Row>
      {comment.type === "issue" && isOpenIssueStatus(comment.status) && onResolveComment ? (
        <Box display="flex" alignX="end" paddingTop="0.5u">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void onResolveComment(comment.id)}
            pending={isResolvingComment && resolvingCommentId === comment.id}
            pendingLabel={<FormattedMessage {...commentsMessages.resolvingIssue} />}
            disabled={
              isResolvingComment ||
              isPostingComment ||
              (resolvingCommentId !== null && resolvingCommentId !== comment.id)
            }
          >
            <FormattedMessage {...commentsMessages.resolveIssue} />
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}

/** The comments of a string one after another, for projects without threads. */
export function ContentEditorEditorCommentsList({
  comments,
  isLoading,
  intl,
  isResolvingComment,
  isPostingComment,
  resolvingCommentId,
  onResolveComment,
}: {
  comments: ContentEditorSegmentComment[];
  isLoading: boolean;
  intl: IntlShape;
  isResolvingComment: boolean;
  isPostingComment: boolean;
  resolvingCommentId: string | null;
  onResolveComment?: (commentId: string) => void | Promise<void>;
}) {
  if (isLoading) {
    return (
      <ul className="animate-skeleton-reveal space-y-3" aria-busy="true">
        {Array.from({ length: 2 }, (_, index) => (
          <Box
            tagName="li"
            key={`comment-skeleton-${index}`}
            borderRadius="medium"
            border="standard"
            padding="1.5u"
            display="flex"
            flexDirection="column"
            spacing="1u"
          >
            <Skeleton shape="round" height={3} width={24} />
            <Skeleton shape="round" height={4} width="full" />
            <Skeleton shape="round" height={3} width={32} />
          </Box>
        ))}
      </ul>
    );
  }

  if (comments.length === 0) {
    return (
      <Text size="small" tone="subtlest">
        <FormattedMessage {...commentsMessages.noComments} />
      </Text>
    );
  }

  return (
    <List spacing="1.5u">
      {comments.map((comment) => (
        <ContentEditorEditorCommentItem
          key={comment.id}
          comment={comment}
          intl={intl}
          isResolvingComment={isResolvingComment}
          isPostingComment={isPostingComment}
          resolvingCommentId={resolvingCommentId}
          onResolveComment={onResolveComment}
        />
      ))}
    </List>
  );
}
