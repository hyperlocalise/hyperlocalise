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
import { Column } from "@/components/ui/layout/column";
import { ChatTextIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";

import type { IssueTypeValue } from "@/packages/queries/tracking-queries/issue-labels";
import { IssueTypePicker } from "@/packages/queries/tracking-queries/issue-type-picker";
import { List } from "@/components/ui/list";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

import { ContentEditorCommentMentionComposer } from "./comment-box";
import { contentEditorCommentThreadsMessages as threadMessages } from "./comment-threads.messages";
import { useContentEditorCommentThreads } from "./comment-threads-context";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import { commentsMessages } from "./comments.messages";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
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
import { groupCommentThreads } from "./threading-comments/group-comment-threads";
import { useFollowedThreads } from "./threading-comments/use-followed-threads";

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
    // Bumped after posting so the rich-text composer starts empty again.
    const [composerKey, setComposerKey] = useState(0);
    const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
    const [commentInputTypes, setCommentInputTypes] = useState<
      Record<string, ContentEditorSegmentCommentType>
    >({});
    const [isUploadingImage, setIsUploadingImage] = useState(false);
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
      if (!trimmedCommentDraft || !onAddComment || isPostingComment || isUploadingImage) {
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

      await onAddComment(input);
      handleCommentDraftChange("");
      setComposerKey((key) => key + 1);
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
          <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
            <Title tagName="h3" typographyRole="group-title" tone="content">
              <FormattedMessage {...commentsMessages.comments} />
            </Title>
            {isLoading ? (
              <Skeleton shape="round" height={3} width={6} />
            ) : (
              <Box
                tagName="span"
                borderRadius="full"
                border="standard"
                paddingX="1u"
                paddingY="0.25u"
                textSize="xsmall"
                textWeight="medium"
                textTone="content"
                textNumeric="tabular"
              >
                {segmentComments.length}
              </Box>
            )}
          </Row>
        )}
        {threads && !isLoading && segmentComments.length > 0 ? (
          <List spacing="1.5u">
            {groupCommentThreads(segmentComments).map((thread) =>
              thread.root.type === "issue" ? (
                <ContentEditorEditorCommentItem
                  key={thread.root.id}
                  comment={thread.root}
                  intl={intl}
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
                  intl={intl}
                  canAddComment={canAddComment}
                  isBusy={isPostingComment || isResolvingComment}
                  isResolvingComment={isResolvingComment}
                  resolvingCommentId={resolvingCommentId}
                  onAddComment={onAddComment}
                  onResolveComment={onResolveComment}
                />
              ),
            )}
          </List>
        ) : (
          <ContentEditorEditorCommentsList
            comments={segmentComments}
            isLoading={isLoading}
            intl={intl}
            isResolvingComment={isResolvingComment}
            isPostingComment={isPostingComment}
            resolvingCommentId={resolvingCommentId}
            onResolveComment={onResolveComment}
          />
        )}
        {threads && commentInputType === "comment" ? (
          <Box position="relative">
            <ContentEditorCommentMentionComposer
              key={`${segment.id}:${composerKey}`}
              mentions={threads.mentions}
              images={threads.imagesFor?.(segment.id, { targetLocale })}
              onUploadingChange={setIsUploadingImage}
              value={commentDraft}
              onChange={handleCommentDraftChange}
              placeholder={intl.formatMessage(threadMessages.commentPlaceholder)}
              disabled={!canAddComment || isPostingComment || isResolvingComment}
              focusTarget
            />
            {canAddComment ? <ContentEditorShortcutHint shortcut="addComment" /> : null}
          </Box>
        ) : (
          <Box position="relative">
            <Textarea
              aria-label={intl.formatMessage(commentsMessages.commentPlaceholder)}
              value={commentDraft}
              onChange={(event) => handleCommentDraftChange(event.currentTarget.value)}
              minHeight="medium"
              resize="vertical"
              placeholder={intl.formatMessage(commentsMessages.commentPlaceholder)}
              disabled={!canAddComment || isPostingComment || isResolvingComment}
              data-cat-comment-input="true"
            />
            {canAddComment ? <ContentEditorShortcutHint shortcut="addComment" /> : null}
          </Box>
        )}
        {supportsIssueComments ? (
          <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <Tabs value={commentInputType} onValueChange={handleCommentInputTypeChange}>
              <TabsList size="small">
                <TabsTrigger value="comment">
                  <FormattedMessage {...commentsMessages.commentTypeComment} />
                </TabsTrigger>
                <TabsTrigger value="issue">
                  <FormattedMessage {...commentsMessages.commentTypeIssue} />
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {commentInputType === "issue" ? (
              <Column minWidth="12rem" alignY="center">
                <Row spacing="1u" alignY="center">
                  <Text tagName="span" size="xsmall" tone="subtlest">
                    <FormattedMessage {...commentsMessages.issueTypeLabel} />
                  </Text>
                  <IssueTypePicker
                    value={issueType}
                    onValueChange={handleIssueTypeChange}
                    disabled={!canAddComment || isPostingComment || isResolvingComment}
                    aria-label={intl.formatMessage(commentsMessages.issueTypeLabel)}
                  />
                </Row>
              </Column>
            ) : null}
          </Row>
        ) : null}
        {commentPostError ? (
          <Text size="small" tone="critical">
            {commentPostError}
          </Text>
        ) : null}
        <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
          {showIssueSheetCta ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenIssueSheet}
              disabled={isPostingComment || isResolvingComment}
            >
              <ChatTextIcon className="size-4" />
              <FormattedMessage {...stringTextActionsMessages.addToIssueSheet} />
            </Button>
          ) : (
            <Text tagName="span" size="inherit" />
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleAddComment()}
            pending={isPostingComment}
            pendingLabel={<FormattedMessage {...commentsMessages.postingComment} />}
            disabled={
              !canAddComment ||
              !trimmedCommentDraft ||
              isUploadingImage ||
              isResolvingComment ||
              !onAddComment
            }
          >
            {supportsIssueComments && commentInputType === "issue" ? (
              <FormattedMessage {...commentsMessages.addIssue} />
            ) : (
              <FormattedMessage {...commentsMessages.addComment} />
            )}
          </Button>
        </Row>
      </Box>
    );
  },
);
