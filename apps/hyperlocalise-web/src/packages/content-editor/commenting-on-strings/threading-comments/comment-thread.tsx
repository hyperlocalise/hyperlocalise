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
import { ArrowCounterClockwiseIcon, CheckIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  CommentReply,
  CommentReplyButton,
  CommentThread as CommentThreadRow,
} from "@/components/ui/comment";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { stripMarkdown } from "@/lib/markdown/strip-markdown";
import { CommentComposer } from "@/packages/documents/commenting/comment-composer";
import { LongThread } from "@/packages/documents/commenting/long-thread";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";
import type {
  ContentEditorSegmentComment,
  ContentEditorSegmentCommentInput,
} from "@/packages/strings/describing-strings/string-types";

import { contentEditorCommentThreadsMessages as threadMessages } from "../comment-threads.messages";
import type { ContentEditorCommentThreads } from "../comment-threads-context";
import { commentAuthor } from "./comment-author";
import type { CommentThread } from "./group-comment-threads";
import { ThreadComment } from "./thread-comment";
import type { FollowedThreads } from "./use-followed-threads";

const commentKey = (comment: ContentEditorSegmentComment) => comment.id;

/** A comment with its replies, which people can answer, resolve and open again. */
export function ContentEditorCommentThreadItem({
  thread,
  segmentId,
  targetLocale,
  threads,
  followed,
  canAddComment,
  isBusy,
  deletedMark,
  onDeleted,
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
  /** For the first comment, which stays for a moment once it is deleted with its replies. */
  deletedMark: ReactNode;
  onDeleted: () => void;
  isResolvingComment: boolean;
  resolvingCommentId: string | null;
  onAddComment?: (input: ContentEditorSegmentCommentInput) => void | Promise<void>;
  onResolveComment?: (commentId: string) => void | Promise<void>;
}) {
  const intl = useIntl();
  const { root, replies } = thread;
  const shownReplies = useRemovedRow(replies, commentKey);
  const isResolved = Boolean(root.resolvedAt);
  // A thread that was resolved before folds. One resolved here stays open, with a way back.
  const [isOpen, setIsOpen] = useState(!isResolved);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const [isSavingFollow, setIsSavingFollow] = useState(false);
  const failure = useFailureNotice();
  const isThreadRoot = root.type === "comment" && !root.parentId;
  const canResolve = isThreadRoot && threads.canResolve(root);
  const canReply =
    !deletedMark && isThreadRoot && !isResolved && canAddComment && Boolean(onAddComment);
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

  const shown = (comment: ContentEditorSegmentComment) => {
    const isRoot = comment.id === root.id;
    return (
      <ThreadComment
        key={comment.id}
        comment={comment}
        segmentId={segmentId}
        threads={threads}
        replyCount={isRoot ? replies.length : 0}
        actions={isRoot ? resolveButton : null}
        following={
          isRoot && isThreadRoot && !isResolved && followed
            ? { isFollowed, onToggle: () => void toggleFollowing() }
            : null
        }
        deletedMark={isRoot ? deletedMark : shownReplies.markAt(comment.id)}
        onDeleted={() =>
          isRoot
            ? onDeleted()
            : shownReplies.remove(comment, intl.formatMessage(threadMessages.deleted))
        }
      />
    );
  };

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
      <LongThread
        comments={deletedMark ? [root] : [root, ...shownReplies.rows]}
        authorOf={(comment) => commentAuthor(comment, threads.writer)}
      >
        {shown}
      </LongThread>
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
