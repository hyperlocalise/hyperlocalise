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
import { DotsThreeIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Comment, CommentThread, type CommentAuthor } from "@/components/ui/comment";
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
import { useRemovedRow } from "@/hooks/use-removed-row";
import { CommentEditor } from "@/packages/documents/commenting/comment-editor";
import { CommentText } from "@/packages/documents/commenting/comment-text";
import { LongThread } from "@/packages/documents/commenting/long-thread";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";
import { useMentionReader } from "@/packages/documents/editing-markdown/mention-reader";

import type { JobComment, JobCommentActions, JobCommentThread } from "./job-comment";
import { JobCommentReply } from "./job-comment-box";
import { jobCommentsMessages as messages } from "./job-comments.messages";

const commentKey = (comment: JobComment) => comment.id;
const commentAuthor = ({ author }: JobComment): CommentAuthor => ({ kind: "person", ...author });

function ThreadComment({
  comment,
  replyCount,
  actions,
  deletedMark,
  onDeleted,
}: {
  comment: JobComment;
  /** How many replies are deleted with it. */
  replyCount: number;
  actions: JobCommentActions;
  /** The `markAt()` of `useRemovedRow`: the comment is gone and stays for a moment to say so. */
  deletedMark: ReactNode;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const readerId = useMentionReader();
  const saved = useDoneMark();
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const deleteComment = useAction({
    run: () =>
      actions.onDelete(comment.id, () => {
        setIsDeleteOpen(false);
        onDeleted();
      }),
  });
  const canChange = !isEditing && !deletedMark && (comment.canEdit || comment.canDelete);

  return (
    <Comment
      author={commentAuthor(comment)}
      at={comment.createdAt}
      edited={comment.editedAt !== null}
      mentionsReader={readerId !== null && comment.mentionedUserIds.includes(readerId)}
      mark={deletedMark ?? saved.markAt()}
      actions={
        canChange ? (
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
              <DotsThreeIcon weight="bold" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {comment.canEdit ? (
                <DropdownMenuItem onSelect={() => setIsEditing(true)}>
                  <PencilSimpleIcon />
                  <FormattedMessage {...messages.edit} />
                </DropdownMenuItem>
              ) : null}
              {comment.canDelete ? (
                <DropdownMenuItem variant="destructive" onSelect={() => setIsDeleteOpen(true)}>
                  <TrashIcon />
                  <FormattedMessage {...messages.delete} />
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null
      }
    >
      {isEditing ? (
        <CommentEditor
          text={comment.body}
          onSave={async (body) => {
            const { mentionedUserIds } = extractMentionIdsFromMarkdown(body);
            await actions.onEdit({ commentId: comment.id, body, mentionedUserIds });
            setIsEditing(false);
            saved.show(intl.formatMessage(doneMarkMessages.saved));
          }}
          onCancel={() => setIsEditing(false)}
          mentions={{ search: actions.searchMentions, onOpen: actions.onOpenMention }}
        />
      ) : (
        <CommentText value={comment.body} onOpenMention={actions.onOpenMention} />
      )}

      <DeleteDialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          setIsDeleteOpen(open);
          if (!open) deleteComment.clearError();
        }}
        title={
          <FormattedMessage
            {...messages.deleteTitle}
            values={{ author: comment.author?.name ?? intl.formatMessage(messages.unknownAuthor) }}
          />
        }
        description={
          <FormattedMessage {...messages.deleteDescription} values={{ count: replyCount }} />
        }
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={deleteComment.isPending}
        failure={
          deleteComment.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailed)}
              reason={deleteComment.error.message}
            />
          ) : null
        }
        onConfirm={() => deleteComment.start(undefined)}
      />
    </Comment>
  );
}

/** A comment on a job and the replies to it, which people can answer. */
export function JobCommentThreadRow({
  thread: { root, replies },
  jobId,
  actions,
  deletedMark,
  onDeleted,
}: {
  thread: JobCommentThread;
  jobId: string;
  actions: JobCommentActions;
  /** For the first comment, which stays for a moment once it is deleted with its replies. */
  deletedMark: ReactNode;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const shownReplies = useRemovedRow(replies, commentKey);

  return (
    <CommentThread>
      <LongThread
        comments={deletedMark ? [root] : [root, ...shownReplies.rows]}
        authorOf={commentAuthor}
      >
        {(comment) => {
          const isRoot = comment.id === root.id;
          return (
            <ThreadComment
              key={comment.id}
              comment={comment}
              replyCount={isRoot ? replies.length : 0}
              actions={actions}
              deletedMark={isRoot ? deletedMark : shownReplies.markAt(comment.id)}
              onDeleted={() =>
                isRoot
                  ? onDeleted()
                  : shownReplies.remove(comment, intl.formatMessage(messages.deleted))
              }
            />
          );
        }}
      </LongThread>
      {deletedMark ? null : <JobCommentReply actions={actions} jobId={jobId} parentId={root.id} />}
    </CommentThread>
  );
}
