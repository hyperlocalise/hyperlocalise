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
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";

import type { IssueTypeValue } from "@/packages/queries/tracking-queries/issue-labels";
import { CommentList } from "@/components/ui/comment";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { CommentComposer } from "@/packages/documents/commenting/comment-composer";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";

import { contentEditorCommentThreadsMessages as threadMessages } from "./comment-threads.messages";
import { useContentEditorCommentThreads } from "./comment-threads-context";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import { commentsMessages } from "./comments.messages";
import type {
  ContentEditorSegment,
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentCommentType,
} from "@/packages/strings/describing-strings/string-types";

import { ContentEditorCommentThreadItem } from "./threading-comments/comment-thread";
import {
  ContentEditorEditorCommentItem,
  ContentEditorEditorCommentsList,
} from "./threading-comments/comments-list";
import {
  groupCommentThreads,
  type CommentThread,
} from "./threading-comments/group-comment-threads";
import { TmsCommentBox } from "./threading-comments/tms-comment-box";
import { useFollowedThreads } from "./threading-comments/use-followed-threads";

const threadKey = (thread: CommentThread) => thread.root.id;

/** An observer: the segment reads its comments from the store, and they can arrive by themselves. */
export const ContentEditorEditorCommentsSection = observer(
  function ContentEditorEditorCommentsSection({
    segment,
    isLoading,
    canAddComment,
    supportsIssueComments,
    isPostingComment,
    isResolvingComment,
    resolvingCommentId,
    commentPostError,
    onAddComment,
    onOpenIssueSheet,
    onResolveComment,
    targetLocale,
    variant = "default",
  }: {
    segment: ContentEditorSegment;
    isLoading: boolean;
    canAddComment: boolean;
    supportsIssueComments: boolean;
    isPostingComment: boolean;
    isResolvingComment: boolean;
    resolvingCommentId: string | null;
    commentPostError?: string;
    onAddComment?: (input: ContentEditorSegmentCommentInput) => void | Promise<void>;
    onOpenIssueSheet?: () => void;
    onResolveComment?: (commentId: string) => void | Promise<void>;
    /** The language of the comments shown, when that is not the file's. */
    targetLocale?: string;
    variant?: "default" | "inspector";
  }) {
    const intl = useIntl();
    const threads = useContentEditorCommentThreads();
    const segmentComments = segment.comments ?? [];
    const followed = useFollowedThreads(segment.id, segmentComments, targetLocale);
    const shownThreads = useRemovedRow(groupCommentThreads(segmentComments), threadKey, segment.id);
    const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
    const [commentInputTypes, setCommentInputTypes] = useState<
      Record<string, ContentEditorSegmentCommentType>
    >({});
    // A failed reply says so in its thread, so the store's error is not repeated here.
    const [isReplyError, setIsReplyError] = useState(false);
    const [issueTypes, setIssueTypes] = useState<Record<string, IssueTypeValue>>({});

    const commentDraft = commentDrafts[segment.id] ?? "";
    const commentInputType = commentInputTypes[segment.id] ?? "comment";
    const issueType = issueTypes[segment.id] ?? "general_question";
    const trimmedCommentDraft = commentDraft.trim();
    const hasIssueComments = segmentComments.some((comment) => comment.type === "issue");
    const showIssueSheetCta =
      Boolean(onOpenIssueSheet) &&
      supportsIssueComments &&
      (commentInputType === "issue" || hasIssueComments);

    function handleCommentDraftChange(value: string) {
      setCommentDrafts((current) => ({ ...current, [segment.id]: value }));
    }

    async function handleAddComment() {
      if (!trimmedCommentDraft || !onAddComment || isPostingComment) {
        return;
      }

      const isIssue = supportsIssueComments && commentInputType === "issue";
      const input: ContentEditorSegmentCommentInput = {
        text: trimmedCommentDraft,
        ...(isIssue ? { type: "issue" as const, issueType } : {}),
        ...(threads && !isIssue
          ? {
              mentionedUserIds: extractMentionIdsFromMarkdown(trimmedCommentDraft).mentionedUserIds,
            }
          : {}),
      };

      setIsReplyError(false);
      try {
        await onAddComment(input);
      } catch {
        // `commentPostError` says why, and the text stays in the box.
        return;
      }
      handleCommentDraftChange("");
    }

    function handleCommentInputTypeChange(value: string) {
      if (value !== "comment" && value !== "issue") {
        return;
      }

      setCommentInputTypes((current) => ({ ...current, [segment.id]: value }));
    }

    function handleIssueTypeChange(value: IssueTypeValue) {
      setIssueTypes((current) => ({ ...current, [segment.id]: value }));
    }

    return (
      <Box
        tagName="section"
        display="flex"
        flexDirection="column"
        spacing="1.5u"
        border={variant === "inspector" ? "none" : "top"}
        paddingTop={variant === "inspector" ? "0" : "2u"}
      >
        {/* The inspector's tab already says Comments. */}
        {variant === "inspector" ? null : (
          <Row spacing="1u" alignY="center" width="auto">
            <Title tagName="h3" typographyRole="group-title" tone="content">
              <FormattedMessage {...commentsMessages.comments} />
            </Title>
            {isLoading || segmentComments.length === 0 ? null : (
              <Text tagName="span" size="small" tone="subtle" numeric="tabular">
                {segmentComments.length}
              </Text>
            )}
          </Row>
        )}
        {threads && !isLoading && shownThreads.rows.length > 0 ? (
          <CommentList>
            {shownThreads.rows.map((thread) =>
              thread.root.type === "issue" ? (
                <ContentEditorEditorCommentItem
                  key={thread.root.id}
                  comment={thread.root}
                  isResolvingComment={isResolvingComment}
                  isPostingComment={isPostingComment}
                  resolvingCommentId={resolvingCommentId}
                  onResolveComment={threads.canResolve(thread.root) ? onResolveComment : undefined}
                />
              ) : (
                <ContentEditorCommentThreadItem
                  key={thread.root.id}
                  thread={thread}
                  segmentId={segment.id}
                  targetLocale={targetLocale}
                  threads={threads}
                  followed={followed}
                  canAddComment={canAddComment}
                  isBusy={isPostingComment || isResolvingComment}
                  deletedMark={shownThreads.markAt(thread.root.id)}
                  onDeleted={() =>
                    shownThreads.remove(thread, intl.formatMessage(threadMessages.deleted))
                  }
                  isResolvingComment={isResolvingComment}
                  resolvingCommentId={resolvingCommentId}
                  onAddComment={
                    onAddComment
                      ? (input) => {
                          setIsReplyError(true);
                          return onAddComment(input);
                        }
                      : undefined
                  }
                  onResolveComment={onResolveComment}
                />
              ),
            )}
          </CommentList>
        ) : (
          <ContentEditorEditorCommentsList
            comments={segmentComments}
            isLoading={isLoading}
            isResolvingComment={isResolvingComment}
            isPostingComment={isPostingComment}
            resolvingCommentId={resolvingCommentId}
            onResolveComment={onResolveComment}
          />
        )}
        {!canAddComment ? (
          <Text size="small" tone="content">
            <FormattedMessage
              {...(followed ? threadMessages.readOnly : threadMessages.readOnlyNoFollow)}
            />
          </Text>
        ) : threads && !supportsIssueComments ? (
          <Box position="relative" data-cat-comment-input="true">
            <CommentComposer
              key={segment.id}
              mentions={threads.mentions}
              images={threads.imagesFor?.(segment.id, { targetLocale })}
              value={commentDraft}
              onChange={handleCommentDraftChange}
              onSend={() => void handleAddComment()}
              sendLabel={<FormattedMessage {...commentsMessages.addComment} />}
              sending={isPostingComment && !isReplyError}
              disabled={isPostingComment || isResolvingComment || !onAddComment}
              placeholder={intl.formatMessage(threadMessages.commentPlaceholder)}
            />
            <ContentEditorShortcutHint shortcut="addComment" />
          </Box>
        ) : (
          <TmsCommentBox
            value={commentDraft}
            onChange={handleCommentDraftChange}
            onSend={onAddComment ? () => void handleAddComment() : undefined}
            supportsIssueComments={supportsIssueComments}
            type={commentInputType}
            onTypeChange={handleCommentInputTypeChange}
            issueType={issueType}
            onIssueTypeChange={handleIssueTypeChange}
            isPosting={isPostingComment}
            isResolving={isResolvingComment}
            onOpenIssueSheet={showIssueSheetCta ? onOpenIssueSheet : undefined}
          />
        )}
        {commentPostError && !isReplyError ? <FailureNotice title={commentPostError} /> : null}
      </Box>
    );
  },
);
