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
import { ArrowBendUpLeftIcon, BellIcon, BellSlashIcon, CheckIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, type IntlShape } from "react-intl";

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import { ContentEditorCommentAvatar } from "@/packages/content-editor/working-together/person-avatar";
import { ContentEditorCommentMentionComposer } from "../comment-box";
import { contentEditorCommentThreadsMessages as threadMessages } from "../comment-threads.messages";
import { type ContentEditorCommentThreads } from "../comment-threads-context";
import type {
  ContentEditorSegmentComment,
  ContentEditorSegmentCommentInput,
} from "@/packages/strings/describing-strings/string-types";

import { formatCommentTimestamp } from "./format-comment-time";
import type { CommentThread } from "./group-comment-threads";
import type { FollowedThreads } from "./use-followed-threads";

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
          contentClassName="[&_img]:max-h-40 [&_img]:w-auto"
          openImages
        />
      </Box>
    </Row>
  );
}

/** A comment with its replies, which people can answer, resolve and open again. */
export function ContentEditorCommentThreadItem({
  thread,
  segmentId,
  targetLocale,
  threads,
  followed,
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
  /** The language of the thread, when that is not the file's. */
  targetLocale?: string;
  threads: ContentEditorCommentThreads;
  /** The threads the person follows. Null where they can't, or until it is known. */
  followed: FollowedThreads | null;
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
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const [isSavingFollow, setIsSavingFollow] = useState(false);
  const isThreadRoot = root.type === "comment" && !root.parentId;
  const isResolved = Boolean(root.resolvedAt);
  const failure = useFailureNotice();
  const canResolve = threads.canResolve(root);
  const isFollowed = followed?.ids.has(root.id) ?? false;
  const resolvingThis = isResolvingComment && resolvingCommentId === root.id;

  async function sendReply() {
    const text = replyDraft.trim();
    if (!text || !onAddComment || isSendingReply || isUploadingImage) {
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

  return (
    <li
      className={
        isResolved
          ? "space-y-3 rounded-lg border border-border-faint bg-muted-faint p-3"
          : "space-y-3 rounded-lg border border-border bg-background p-3"
      }
    >
      {isResolved ? (
        <StatusBadge status="done" maxWidth="full">
          {root.resolvedBy
            ? intl.formatMessage(threadMessages.resolvedBy, { name: root.resolvedBy })
            : intl.formatMessage(threadMessages.resolved)}
        </StatusBadge>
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
            mentions={threads.mentions}
            images={threads.imagesFor?.(segmentId, { targetLocale })}
            onUploadingChange={setIsUploadingImage}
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
              disabled={!replyDraft.trim() || isUploadingImage}
            >
              <FormattedMessage {...threadMessages.sendReply} />
            </Button>
          </Row>
        </Rows>
      ) : isThreadRoot && (canResolve || (!isResolved && (canAddComment || followed))) ? (
        <Row spacing="0.5u" alignX="end" wrap="wrap" width="auto">
          {!isResolved && followed ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button variant="ghost" size="sm" onClick={() => void toggleFollowing()}>
                    {isFollowed ? (
                      <BellSlashIcon className="size-4" />
                    ) : (
                      <BellIcon className="size-4" />
                    )}
                    <FormattedMessage
                      {...(isFollowed ? threadMessages.unfollow : threadMessages.follow)}
                    />
                  </Button>
                }
              />
              <TooltipContent>
                <FormattedMessage
                  {...(isFollowed ? threadMessages.unfollowHint : threadMessages.followHint)}
                />
              </TooltipContent>
            </Tooltip>
          ) : null}
          {!isResolved && canAddComment && onAddComment ? (
            <Button variant="ghost" size="sm" onClick={() => setReplyOpen(true)} disabled={isBusy}>
              <ArrowBendUpLeftIcon className="size-4 rtl:-scale-x-100" />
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
