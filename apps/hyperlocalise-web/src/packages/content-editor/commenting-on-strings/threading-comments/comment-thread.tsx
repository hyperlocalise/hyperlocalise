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
import {
  BellIcon,
  BellSlashIcon,
  CheckIcon,
  ArrowCounterClockwiseIcon,
  DotsThreeIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Comment,
  CommentReply,
  CommentReplyButton,
  CommentThread as CommentThreadRow,
  MoreReplies,
} from "@/components/ui/comment";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { stripMarkdown } from "@/lib/markdown/strip-markdown";
import { CommentComposer } from "@/packages/documents/commenting/comment-composer";
import { CommentText } from "@/packages/documents/commenting/comment-text";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";
import { useMentionReader } from "@/packages/documents/editing-markdown/mention-reader";
import type {
  ContentEditorSegmentComment,
  ContentEditorSegmentCommentInput,
} from "@/packages/strings/describing-strings/string-types";

import { contentEditorCommentThreadsMessages as threadMessages } from "../comment-threads.messages";
import type { ContentEditorCommentThreads } from "../comment-threads-context";
import { commentAuthor } from "./comment-author";
import type { CommentThread } from "./group-comment-threads";
import type { FollowedThreads } from "./use-followed-threads";

/** In a longer thread only the first two and the last two comments show at first. */
const MOST_SHOWN = 6;
const SHOWN_AT_EACH_END = 2;

/** A comment with its replies, which people can answer, resolve and open again. */
export function ContentEditorCommentThreadItem({
  thread,
  segmentId,
  targetLocale,
  threads,
  followed,
  canAddComment,
  isBusy,
  isResolvingComment,
  resolvingCommentId,
  onAddComment,
  onResolveComment,
}: {
  thread: CommentThread;
  segmentId: string;
  /** The language of the thread, when that is not the file's. */
  targetLocale?: string;
  threads: ContentEditorCommentThreads;
  /** The threads the person follows. Null where they can't, or until it is known. */
  followed: FollowedThreads | null;
  canAddComment: boolean;
  isBusy: boolean;
  isResolvingComment: boolean;
  resolvingCommentId: string | null;
  onAddComment?: (input: ContentEditorSegmentCommentInput) => void | Promise<void>;
  onResolveComment?: (commentId: string) => void | Promise<void>;
}) {
  const intl = useIntl();
  const readerId = useMentionReader();
  const { root, replies } = thread;
  const isResolved = Boolean(root.resolvedAt);
  // A thread that was resolved before folds. One resolved here stays open, with a way back.
  const [isOpen, setIsOpen] = useState(!isResolved);
  const [showsAll, setShowsAll] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const [isSavingFollow, setIsSavingFollow] = useState(false);
  const failure = useFailureNotice();
  const isThreadRoot = root.type === "comment" && !root.parentId;
  const canResolve = isThreadRoot && threads.canResolve(root);
  const canReply = isThreadRoot && !isResolved && canAddComment && Boolean(onAddComment);
  const isFollowed = followed?.ids.has(root.id) ?? false;

  async function sendReply() {
    const text = replyDraft.trim();
    if (!text || !onAddComment || isSendingReply) {
      return;
    }
    failure.clear();
    setIsSendingReply(true);
    try {
      await onAddComment({
        text,
        parentCommentId: root.id,
        mentionedUserIds: extractMentionIdsFromMarkdown(text).mentionedUserIds,
      });
      setReplyDraft("");
      setReplyOpen(false);
    } catch (error) {
      failure.show(
        intl.formatMessage(threadMessages.replyFailed),
        error instanceof Error ? error.message : undefined,
      );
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

  async function toggleFollowing() {
    if (isSavingFollow) {
      return;
    }
    failure.clear();
    setIsSavingFollow(true);
    try {
      await followed?.set(root.id, !isFollowed);
    } catch {
      failure.show(
        intl.formatMessage(
          isFollowed ? threadMessages.unfollowFailed : threadMessages.followFailed,
        ),
      );
    } finally {
      setIsSavingFollow(false);
    }
  }

  const resolveButton =
    canResolve && (isResolved || onResolveComment) ? (
      <Button
        type="button"
        variant="quiet"
        size="compact"
        onClick={() => void (isResolved ? reopen() : onResolveComment?.(root.id))}
        pending={isReopening || (isResolvingComment && resolvingCommentId === root.id)}
        disabled={isBusy || isResolvingComment}
      >
        {isResolved ? <ArrowCounterClockwiseIcon /> : <CheckIcon />}
        <FormattedMessage {...(isResolved ? threadMessages.reopen : threadMessages.resolve)} />
      </Button>
    ) : null;

  const menu =
    isThreadRoot && !isResolved && followed ? (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="quiet"
              size="icon-compact"
              aria-label={intl.formatMessage(threadMessages.more)}
            />
          }
        >
          <DotsThreeIcon weight="bold" className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void toggleFollowing()}>
            {isFollowed ? <BellSlashIcon /> : <BellIcon />}
            <FormattedMessage {...(isFollowed ? threadMessages.unfollow : threadMessages.follow)} />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  const hiddenReplies =
    showsAll || replies.length < MOST_SHOWN
      ? []
      : replies.slice(SHOWN_AT_EACH_END - 1, -SHOWN_AT_EACH_END);
  const shown = (comment: ContentEditorSegmentComment) => (
    <Comment
      key={comment.id}
      author={commentAuthor(comment, threads.writer)}
      at={comment.createdAt}
      mentionsReader={
        readerId !== null &&
        extractMentionIdsFromMarkdown(comment.text).mentionedUserIds.includes(readerId)
      }
      actions={
        comment === root && (resolveButton || menu) ? (
          <>
            {resolveButton}
            {menu}
          </>
        ) : null
      }
    >
      <CommentText value={comment.text} />
    </Comment>
  );

  return (
    <CommentThreadRow
      resolved={
        isResolved
          ? {
              excerpt: stripMarkdown(root.text),
              resolvedBy: root.resolvedBy,
              replyCount: replies.length,
              open: isOpen,
              onOpenChange: setIsOpen,
            }
          : null
      }
      notice={failure.notice}
    >
      {shown(root)}
      {hiddenReplies.length > 0 ? (
        <>
          {replies.slice(0, SHOWN_AT_EACH_END - 1).map(shown)}
          <MoreReplies
            count={hiddenReplies.length}
            authors={hiddenReplies.map((reply) => commentAuthor(reply, threads.writer))}
            onShow={() => setShowsAll(true)}
          />
          {replies.slice(-SHOWN_AT_EACH_END).map(shown)}
        </>
      ) : (
        replies.map(shown)
      )}
      {canReply ? (
        <CommentReply author={{ kind: "person", ...threads.writer }}>
          {replyOpen ? (
            <CommentComposer
              value={replyDraft}
              onChange={setReplyDraft}
              onSend={() => void sendReply()}
              sendLabel={<FormattedMessage {...threadMessages.sendReply} />}
              sending={isSendingReply}
              onCancel={() => {
                setReplyDraft("");
                setReplyOpen(false);
              }}
              placeholder={intl.formatMessage(threadMessages.replyPlaceholder)}
              mentions={threads.mentions}
              images={threads.imagesFor?.(segmentId, { targetLocale })}
              autoFocus
            />
          ) : (
            <CommentReplyButton disabled={isBusy} onClick={() => setReplyOpen(true)}>
              <FormattedMessage {...threadMessages.reply} />
            </CommentReplyButton>
          )}
        </CommentReply>
      ) : null}
    </CommentThreadRow>
  );
}
