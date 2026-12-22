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
import { ArrowBendUpLeftIcon, ChatTextIcon, CheckIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import {
  extractMentionIdsFromMarkdown,
  MarkdownPreview,
} from "@/components/markdown-editor/markdown-editor";

import {
  IssueTypePicker,
  type IssueTypeValue,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-type-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

import { ContentEditorCommentAvatar } from "@/components/content-editor/editor/content-editor-comment-avatar";
import { ContentEditorCommentMentionComposer } from "@/components/content-editor/editor/content-editor-comment-mention-composer";
import { contentEditorCommentThreadsMessages as threadMessages } from "@/components/content-editor/editor/content-editor-comment-threads.messages";
import {
  useContentEditorCommentThreads,
  type ContentEditorCommentThreads,
} from "@/components/content-editor/editor/content-editor-comment-threads-context";
import { ContentEditorShortcutHint } from "@/components/content-editor/editor/content-editor-shortcut-hints";
import { isOpenIssueStatus } from "@/components/content-editor/queue/content-editor-queue-filter";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type {
  ContentEditorSegment,
  ContentEditorSegmentComment,
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentCommentType,
} from "@/components/content-editor/shared/types";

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
    <li className="space-y-1 rounded-lg border border-border bg-background p-3">
      <div className="flex gap-2.5">
        <ContentEditorCommentAvatar author={comment.author} authorUserId={comment.authorUserId} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-subtle-foreground">
            {comment.type === "issue" ? (
              <Badge
                variant="outline"
                className="border-destructive-border bg-destructive-muted text-destructive"
              >
                <FormattedMessage {...contentEditorEditorPanelMessages.commentIssueLabel} />
              </Badge>
            ) : null}
            {comment.author ? (
              <span className="font-medium text-foreground">{comment.author}</span>
            ) : null}
            {comment.createdAt ? (
              <span>{formatCommentTimestamp(intl, comment.createdAt)}</span>
            ) : null}
            {comment.status ? <span className="capitalize">{comment.status}</span> : null}
          </div>
          <p className="text-sm leading-relaxed text-foreground">{comment.text}</p>
        </div>
      </div>
      {comment.type === "issue" && isOpenIssueStatus(comment.status) && onResolveComment ? (
        <div className="flex justify-end pt-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void onResolveComment(comment.id)}
            disabled={
              isResolvingComment ||
              isPostingComment ||
              (resolvingCommentId !== null && resolvingCommentId !== comment.id)
            }
          >
            {isResolvingComment && resolvingCommentId === comment.id ? (
              <Spinner className="size-4" />
            ) : null}
            {isResolvingComment && resolvingCommentId === comment.id ? (
              <FormattedMessage {...contentEditorEditorPanelMessages.resolvingIssue} />
            ) : (
              <FormattedMessage {...contentEditorEditorPanelMessages.resolveIssue} />
            )}
          </Button>
        </div>
      ) : null}
    </li>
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
          <li
            key={`comment-skeleton-${index}`}
            className="space-y-2 rounded-lg border border-border p-3"
          >
            <Skeleton className="h-3 w-24 rounded-full bg-skeleton" />
            <Skeleton className="h-4 w-full rounded-full bg-skeleton" />
            <Skeleton className="h-3 w-32 rounded-full bg-skeleton" />
          </li>
        ))}
      </ul>
    );
  }

  if (comments.length === 0) {
    return (
      <p className="text-sm text-subtle-foreground">
        <FormattedMessage {...contentEditorEditorPanelMessages.noComments} />
      </p>
    );
  }

  return (
    <ul className="space-y-3">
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
    </ul>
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
    <div className="flex gap-2.5">
      <ContentEditorCommentAvatar author={comment.author} authorUserId={comment.authorUserId} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-subtle-foreground">
          {comment.author ? (
            <span className="font-medium text-foreground">{comment.author}</span>
          ) : null}
          {comment.createdAt ? (
            <span>{formatCommentTimestamp(intl, comment.createdAt)}</span>
          ) : null}
        </div>
        <MarkdownPreview
          value={comment.text}
          chrome="minimal"
          className="border-0 bg-transparent p-0 text-sm leading-relaxed"
        />
      </div>
    </div>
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
    setIsReopening(true);
    try {
      await threads.onReopenComment(
        segmentId,
        root.id,
        root.locale ? { targetLocale: root.locale } : undefined,
      );
    } catch {
      toast.error(intl.formatMessage(threadMessages.reopenFailed));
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
        <Badge variant="outline" className="gap-1">
          <CheckIcon className="size-3" />
          {root.resolvedBy
            ? intl.formatMessage(threadMessages.resolvedBy, { name: root.resolvedBy })
            : intl.formatMessage(threadMessages.resolved)}
        </Badge>
      ) : null}
      <ThreadCommentBody comment={root} intl={intl} />
      {replies.length > 0 ? (
        <ul className="space-y-3 border-l border-border pl-3">
          {replies.map((reply) => (
            <li key={reply.id}>
              <ThreadCommentBody comment={reply} intl={intl} />
            </li>
          ))}
        </ul>
      ) : null}
      {replyOpen ? (
        <div className="space-y-2">
          <ContentEditorCommentMentionComposer
            key={replyKey}
            organizationSlug={threads.organizationSlug}
            projectId={threads.projectId}
            value={replyDraft}
            onChange={setReplyDraft}
            placeholder={intl.formatMessage(threadMessages.replyPlaceholder)}
            disabled={isSendingReply}
          />
          <div className="flex justify-end gap-2">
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
              disabled={!replyDraft.trim() || isSendingReply}
            >
              {isSendingReply ? <Spinner className="size-4" /> : null}
              <FormattedMessage {...threadMessages.sendReply} />
            </Button>
          </div>
        </div>
      ) : isThreadRoot && (canResolve || (canAddComment && !isResolved)) ? (
        <div className="flex justify-end gap-1">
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
              disabled={isBusy || isReopening}
            >
              {isReopening ? <Spinner className="size-4" /> : null}
              <FormattedMessage {...threadMessages.reopen} />
            </Button>
          ) : onResolveComment ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void onResolveComment(root.id)}
              disabled={isBusy || isResolvingComment}
            >
              {resolvingThis ? <Spinner className="size-4" /> : <CheckIcon className="size-4" />}
              <FormattedMessage {...threadMessages.resolve} />
            </Button>
          ) : null}
        </div>
      ) : null}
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
      <section
        className={variant === "inspector" ? "space-y-3" : "space-y-3 border-t border-border pt-5"}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-foreground">
            <FormattedMessage {...contentEditorEditorPanelMessages.comments} />
          </h3>
          {isLoading ? (
            <Skeleton className="h-3 w-6 rounded-full bg-skeleton" />
          ) : (
            <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-foreground tabular-nums">
              {segmentComments.length}
            </span>
          )}
        </div>
        {threads && !isLoading && segmentComments.length > 0 ? (
          <ul className="space-y-3">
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
          </ul>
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
          <div className="relative">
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
          </div>
        ) : (
          <div className="relative">
            <Textarea
              value={commentDraft}
              onChange={(event) => handleCommentDraftChange(event.currentTarget.value)}
              className="min-h-20 resize-y rounded-lg border-border bg-background px-3 py-3 text-sm leading-relaxed text-foreground placeholder:text-subtle-foreground"
              placeholder={intl.formatMessage(contentEditorEditorPanelMessages.commentPlaceholder)}
              disabled={!canAddComment || isPostingComment || isResolvingComment}
              data-cat-comment-input="true"
            />
            {canAddComment ? <ContentEditorShortcutHint shortcut="addComment" /> : null}
          </div>
        )}
        {supportsIssueComments ? (
          <div className="flex flex-wrap items-center gap-3">
            <Tabs value={commentInputType} onValueChange={handleCommentInputTypeChange}>
              <TabsList className="h-8">
                <TabsTrigger value="comment" className="px-3 text-xs">
                  <FormattedMessage {...contentEditorEditorPanelMessages.commentTypeComment} />
                </TabsTrigger>
                <TabsTrigger value="issue" className="px-3 text-xs">
                  <FormattedMessage {...contentEditorEditorPanelMessages.commentTypeIssue} />
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {commentInputType === "issue" ? (
              <div className="flex min-w-48 flex-1 items-center gap-2">
                <span className="text-xs text-subtle-foreground">
                  <FormattedMessage {...contentEditorEditorPanelMessages.issueTypeLabel} />
                </span>
                <IssueTypePicker
                  value={issueType}
                  onValueChange={handleIssueTypeChange}
                  disabled={!canAddComment || isPostingComment || isResolvingComment}
                  aria-label={intl.formatMessage(contentEditorEditorPanelMessages.issueTypeLabel)}
                  triggerClassName="h-8 border-border bg-background"
                />
              </div>
            ) : null}
          </div>
        ) : null}
        {commentPostError ? <p className="text-sm text-destructive">{commentPostError}</p> : null}
        <div className="flex items-center justify-between gap-2">
          {showIssueSheetCta ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenIssueSheet}
              disabled={isPostingComment || isResolvingComment}
            >
              <ChatTextIcon className="size-4" />
              <FormattedMessage {...contentEditorEditorPanelMessages.addToIssueSheet} />
            </Button>
          ) : (
            <span />
          )}
          <Button
            variant={trimmedCommentDraft ? "default" : "outline"}
            size="sm"
            onClick={() => void handleAddComment()}
            disabled={
              !canAddComment ||
              !trimmedCommentDraft ||
              isPostingComment ||
              isResolvingComment ||
              !onAddComment
            }
          >
            {isPostingComment ? <Spinner className="size-4" /> : null}
            {isPostingComment ? (
              <FormattedMessage {...contentEditorEditorPanelMessages.postingComment} />
            ) : supportsIssueComments && commentInputType === "issue" ? (
              <FormattedMessage {...contentEditorEditorPanelMessages.addIssue} />
            ) : (
              <FormattedMessage {...contentEditorEditorPanelMessages.addComment} />
            )}
          </Button>
        </div>
      </section>
    );
  },
);
