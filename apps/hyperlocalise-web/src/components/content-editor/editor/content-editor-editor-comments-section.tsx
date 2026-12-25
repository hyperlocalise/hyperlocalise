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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Column } from "@/components/ui/layout/column";
import { ArrowBendUpLeftIcon, ChatTextIcon, CheckIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";

import type { IssueTypeValue } from "@/packages/queries/tracking-queries/issue-labels";
import { IssueTypePicker } from "@/packages/queries/tracking-queries/issue-type-picker";
import { List } from "@/components/ui/list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

import { ContentEditorCommentAvatar } from "@/packages/content-editor/working-together/person-avatar";
import { ContentEditorCommentMentionComposer } from "@/components/content-editor/editor/content-editor-comment-mention-composer";
import { contentEditorCommentThreadsMessages as threadMessages } from "@/components/content-editor/editor/content-editor-comment-threads.messages";
import {
  useContentEditorCommentThreads,
  type ContentEditorCommentThreads,
} from "@/components/content-editor/editor/content-editor-comment-threads-context";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import { isOpenIssueStatus } from "@/packages/content-editor/filtering-strings/queue-filter";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import type {
  ContentEditorSegment,
  ContentEditorSegmentComment,
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentCommentType,
} from "@/packages/strings/describing-strings/string-types";

function formatCommentTimestamp(intl: IntlShape, createdAt: string) {
  const parsed = Date.parse(createdAt);
  if (Number.isNaN(parsed)) {
    return createdAt;
  }

  return intl.formatDate(parsed, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function ContentEditorEditorCommentItem({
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
                <FormattedMessage {...contentEditorEditorPanelMessages.commentIssueLabel} />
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
            pendingLabel={<FormattedMessage {...contentEditorEditorPanelMessages.resolvingIssue} />}
            disabled={
              isResolvingComment ||
              isPostingComment ||
              (resolvingCommentId !== null && resolvingCommentId !== comment.id)
            }
          >
            <FormattedMessage {...contentEditorEditorPanelMessages.resolveIssue} />
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}

function ContentEditorEditorCommentsList({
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
        <FormattedMessage {...contentEditorEditorPanelMessages.noComments} />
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

type CommentThread = {
  root: ContentEditorSegmentComment;
  replies: ContentEditorSegmentComment[];
};

/** Root comments in order, each with its replies. A reply whose root is missing stands alone. */
export function groupCommentThreads(comments: ContentEditorSegmentComment[]): CommentThread[] {
  const ids = new Set(comments.map((comment) => comment.id));
  const repliesByParent = new Map<string, ContentEditorSegmentComment[]>();
  const threads: CommentThread[] = [];
  for (const comment of comments) {
    if (comment.parentId && ids.has(comment.parentId)) {
      const replies = repliesByParent.get(comment.parentId) ?? [];
      replies.push(comment);
      repliesByParent.set(comment.parentId, replies);
    } else {
      threads.push({ root: comment, replies: [] });
    }
  }
  for (const thread of threads) {
    thread.replies = repliesByParent.get(thread.root.id) ?? [];
  }
  return threads;
}

function ThreadCommentBody({
  comment,
  intl,
}: {
  comment: ContentEditorSegmentComment;
  intl: IntlShape;
}) {
  return (
    <Row spacing="1u" width="auto">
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
        </Row>
        <MarkdownPreview
          value={comment.text}
          variant="minimal"
          className="border-0 bg-transparent p-0 text-sm leading-relaxed wrap-anywhere"
        />
      </Box>
    </Row>
  );
}

function ContentEditorCommentThreadItem({
  thread,
  segmentId,
  threads,
  intl,
  canAddComment,
  isBusy,
  isResolvingComment,
  resolvingCommentId,
  onAddComment,
  onResolveComment,
}: {
  thread: CommentThread;
  segmentId: string;
  threads: ContentEditorCommentThreads;
  intl: IntlShape;
  canAddComment: boolean;
  isBusy: boolean;
  isResolvingComment: boolean;
  resolvingCommentId: string | null;
  onAddComment?: (input: ContentEditorSegmentCommentInput) => void | Promise<void>;
  onResolveComment?: (commentId: string) => void | Promise<void>;
}) {
  const { root, replies } = thread;
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const [replyKey, setReplyKey] = useState(0);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const isThreadRoot = root.type === "comment" && !root.parentId;
  const isResolved = Boolean(root.resolvedAt);
  const failure = useFailureNotice();
  const canResolve = threads.canResolve(root);
  const resolvingThis = isResolvingComment && resolvingCommentId === root.id;

  async function sendReply() {
    const text = replyDraft.trim();
    if (!text || !onAddComment || isSendingReply) {
      return;
    }
    setIsSendingReply(true);
    try {
      await onAddComment({
        text,
        parentCommentId: root.id,
        mentionedUserIds: extractMentionIdsFromMarkdown(text).mentionedUserIds,
      });
      setReplyDraft("");
      setReplyKey((key) => key + 1);
      setReplyOpen(false);
    } finally {
      setIsSendingReply(false);
    }
  }

  async function reopen() {
    failure.clear();
    setIsReopening(true);
    try {
      await threads.onReopenComment(
        segmentId,
        root.id,
        root.locale ? { targetLocale: root.locale } : undefined,
      );
    } catch {
      failure.show(intl.formatMessage(threadMessages.reopenFailed));
    } finally {
      setIsReopening(false);
    }
  }

  return (
    <li
      className={
        isResolved
          ? "space-y-3 rounded-lg border border-border bg-background p-3 opacity-70"
          : "space-y-3 rounded-lg border border-border bg-background p-3"
      }
    >
      {isResolved ? (
        <Badge variant="outline">
          <CheckIcon className="size-3" />
          {root.resolvedBy
            ? intl.formatMessage(threadMessages.resolvedBy, { name: root.resolvedBy })
            : intl.formatMessage(threadMessages.resolved)}
        </Badge>
      ) : null}
      <ThreadCommentBody comment={root} intl={intl} />
      {replies.length > 0 ? (
        <Box
          tagName="ul"
          display="flex"
          flexDirection="column"
          spacing="1.5u"
          border="start"
          paddingStart="1.5u"
        >
          {replies.map((reply) => (
            <Box tagName="li" key={reply.id}>
              <ThreadCommentBody comment={reply} intl={intl} />
            </Box>
          ))}
        </Box>
      ) : null}
      {replyOpen ? (
        <Rows spacing="1u">
          <ContentEditorCommentMentionComposer
            key={replyKey}
            organizationSlug={threads.organizationSlug}
            projectId={threads.projectId}
            value={replyDraft}
            onChange={setReplyDraft}
            placeholder={intl.formatMessage(threadMessages.replyPlaceholder)}
            disabled={isSendingReply}
          />
          <Row spacing="1u" alignX="end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setReplyOpen(false)}
              disabled={isSendingReply}
            >
              <FormattedMessage {...threadMessages.cancel} />
            </Button>
            <Button
              size="sm"
              onClick={() => void sendReply()}
              pending={isSendingReply}
              disabled={!replyDraft.trim()}
            >
              <FormattedMessage {...threadMessages.sendReply} />
            </Button>
          </Row>
        </Rows>
      ) : isThreadRoot && (canResolve || (canAddComment && !isResolved)) ? (
        <Row spacing="0.5u" alignX="end" width="auto">
          {!isResolved && canAddComment && onAddComment ? (
            <Button variant="ghost" size="sm" onClick={() => setReplyOpen(true)} disabled={isBusy}>
              <ArrowBendUpLeftIcon className="size-4" />
              <FormattedMessage {...threadMessages.reply} />
            </Button>
          ) : null}
          {!canResolve ? null : isResolved ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void reopen()}
              pending={isReopening}
              disabled={isBusy}
            >
              <FormattedMessage {...threadMessages.reopen} />
            </Button>
          ) : onResolveComment ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void onResolveComment(root.id)}
              pending={resolvingThis}
              disabled={isBusy || isResolvingComment}
            >
              <CheckIcon className="size-4" data-icon="inline-start" />
              <FormattedMessage {...threadMessages.resolve} />
            </Button>
          ) : null}
        </Row>
      ) : null}
      {failure.notice}
    </li>
  );
}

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
    variant?: "default" | "inspector";
  }) {
    const intl = useIntl();
    const threads = useContentEditorCommentThreads();
    const segmentComments = segment.comments ?? [];
    // Bumped after posting so the rich-text composer starts empty again.
    const [composerKey, setComposerKey] = useState(0);
    const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
    const [commentInputTypes, setCommentInputTypes] = useState<
      Record<string, ContentEditorSegmentCommentType>
    >({});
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
              <FormattedMessage {...contentEditorEditorPanelMessages.comments} />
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
                  threads={threads}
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
              organizationSlug={threads.organizationSlug}
              projectId={threads.projectId}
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
              aria-label={intl.formatMessage(contentEditorEditorPanelMessages.commentPlaceholder)}
              value={commentDraft}
              onChange={(event) => handleCommentDraftChange(event.currentTarget.value)}
              minHeight="medium"
              resize="vertical"
              placeholder={intl.formatMessage(contentEditorEditorPanelMessages.commentPlaceholder)}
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
                  <FormattedMessage {...contentEditorEditorPanelMessages.commentTypeComment} />
                </TabsTrigger>
                <TabsTrigger value="issue">
                  <FormattedMessage {...contentEditorEditorPanelMessages.commentTypeIssue} />
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {commentInputType === "issue" ? (
              <Column minWidth="12rem" alignY="center">
                <Row spacing="1u" alignY="center">
                  <Text tagName="span" size="xsmall" tone="subtlest">
                    <FormattedMessage {...contentEditorEditorPanelMessages.issueTypeLabel} />
                  </Text>
                  <IssueTypePicker
                    value={issueType}
                    onValueChange={handleIssueTypeChange}
                    disabled={!canAddComment || isPostingComment || isResolvingComment}
                    aria-label={intl.formatMessage(contentEditorEditorPanelMessages.issueTypeLabel)}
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
            variant={trimmedCommentDraft ? "default" : "outline"}
            size="sm"
            onClick={() => void handleAddComment()}
            pending={isPostingComment}
            pendingLabel={<FormattedMessage {...contentEditorEditorPanelMessages.postingComment} />}
            disabled={!canAddComment || !trimmedCommentDraft || isResolvingComment || !onAddComment}
          >
            {supportsIssueComments && commentInputType === "issue" ? (
              <FormattedMessage {...contentEditorEditorPanelMessages.addIssue} />
            ) : (
              <FormattedMessage {...contentEditorEditorPanelMessages.addComment} />
            )}
          </Button>
        </Row>
      </Box>
    );
  },
);
