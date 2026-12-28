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
  DotsThreeIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Comment } from "@/components/ui/comment";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";
import { CommentEditor } from "@/packages/documents/commenting/comment-editor";
import { CommentText } from "@/packages/documents/commenting/comment-text";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";
import { useMentionReader } from "@/packages/documents/editing-markdown/mention-reader";
import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

import { contentEditorCommentThreadsMessages as messages } from "../comment-threads.messages";
import type { ContentEditorCommentThreads } from "../comment-threads-context";
import { commentAuthor } from "./comment-author";

/** One comment of a thread, which its author can change and delete. */
export function ThreadComment({
  comment,
  segmentId,
  threads,
  replyCount,
  actions,
  following,
  deletedMark,
  onDeleted,
}: {
  comment: ContentEditorSegmentComment;
  segmentId: string;
  threads: ContentEditorCommentThreads;
  /** How many replies are deleted with it. */
  replyCount: number;
  /** Buttons before the menu. */
  actions?: ReactNode;
  /** For a first comment, whose menu follows the thread. */
  following?: { isFollowed: boolean; onToggle: () => void } | null;
  /** The `markAt()` of `useRemovedRow`: the comment is gone and stays for a moment to say so. */
  deletedMark: ReactNode;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const readerId = useMentionReader();
  const saved = useDoneMark();
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  const { changing } = threads;
  const inItsLanguage = comment.locale ? { targetLocale: comment.locale } : undefined;
  const deleteComment = useAction({
    onStart: () => setDeleteError(null),
    run: async () =>
      changing?.delete(
        segmentId,
        comment.id,
        () => {
          setIsDeleteOpen(false);
          onDeleted();
        },
        inItsLanguage,
      ),
    onFail: (_, error) => setDeleteError(error as Error),
  });
  const canEdit = Boolean(changing && comment.canEdit);
  const canDelete = Boolean(changing && comment.canDelete);
  const hasMenu = canEdit || canDelete || Boolean(following);

  return (
    <Comment
      author={commentAuthor(comment, threads.writer)}
      at={comment.createdAt}
      edited={Boolean(comment.editedAt)}
      mentionsReader={
        readerId !== null &&
        extractMentionIdsFromMarkdown(comment.text).mentionedUserIds.includes(readerId)
      }
      mark={deletedMark ?? saved.markAt()}
      actions={
        !isEditing && !deletedMark && (actions || hasMenu) ? (
          <>
            {actions}
            {hasMenu ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="quiet"
                      size="icon-compact"
                      aria-label={intl.formatMessage(messages.more)}
                    />
                  }
                >
                  <DotsThreeIcon weight="bold" className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {following ? (
                    <DropdownMenuItem onSelect={following.onToggle}>
                      {following.isFollowed ? <BellSlashIcon /> : <BellIcon />}
                      <FormattedMessage
                        {...(following.isFollowed ? messages.unfollow : messages.follow)}
                      />
                    </DropdownMenuItem>
                  ) : null}
                  {canEdit ? (
                    <DropdownMenuItem onSelect={() => setIsEditing(true)}>
                      <PencilSimpleIcon />
                      <FormattedMessage {...messages.edit} />
                    </DropdownMenuItem>
                  ) : null}
                  {canDelete ? (
                    <DropdownMenuItem variant="destructive" onSelect={() => setIsDeleteOpen(true)}>
                      <TrashIcon />
                      <FormattedMessage {...messages.delete} />
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        ) : null
      }
    >
      {isEditing && changing ? (
        <CommentEditor
          text={comment.text}
          onSave={async (text) => {
            const { mentionedUserIds } = extractMentionIdsFromMarkdown(text);
            await changing.edit(segmentId, comment.id, { text, mentionedUserIds }, inItsLanguage);
            setIsEditing(false);
            saved.show(intl.formatMessage(doneMarkMessages.saved));
          }}
          onCancel={() => setIsEditing(false)}
          mentions={threads.mentions}
          images={threads.imagesFor?.(segmentId, inItsLanguage)}
        />
      ) : (
        <CommentText value={comment.text} />
      )}

      <DeleteDialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          setIsDeleteOpen(open);
          if (!open) setDeleteError(null);
        }}
        title={
          comment.author ? (
            <FormattedMessage {...messages.deleteTitle} values={{ author: comment.author }} />
          ) : (
            <FormattedMessage {...messages.deleteTitleNoAuthor} />
          )
        }
        description={
          comment.parentId ? (
            <FormattedMessage {...messages.deleteReplyDescription} />
          ) : (
            <FormattedMessage {...messages.deleteDescription} values={{ count: replyCount }} />
          )
        }
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={deleteComment.isPending}
        failure={
          deleteError ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailed)}
              reason={deleteError.message}
            />
          ) : null
        }
        onConfirm={() => deleteComment.start(undefined)}
      />
    </Comment>
  );
}
