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
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { MessageReaction } from "@/components/ui/message-reaction";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";
import { CommentComposer } from "@/packages/documents/commenting/comment-composer";
import { CommentText } from "@/packages/documents/commenting/comment-text";
import { LongThread } from "@/packages/documents/commenting/long-thread";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";
import { useMentionReader } from "@/packages/documents/editing-markdown/mention-reader";

import type { IssueCommentActions } from "../issue-comment-actions";
import { issueCommentMessages as messages } from "../issue-comment.messages";
import type { IssueComment } from "../issue-feed";
import { IssueAgentReplyStatus } from "./issue-agent-reply-status";
import { IssueCommentReply } from "./issue-comment-composer";

const AGENT: CommentAuthor = { kind: "agent", name: AGENT_DISPLAY_NAME };

function commentAuthor({ author }: IssueComment): CommentAuthor {
  return author?.kind === "agent"
    ? { kind: "agent", name: author.displayName }
    : {
        kind: "person",
        userId: author?.userId,
        name: author?.displayName,
        avatarUrl: author?.avatarUrl,
      };
}

/** The server sets both times at once when a comment is new. */
function isEdited(comment: IssueComment) {
  return Date.parse(comment.updatedAt) - Date.parse(comment.createdAt) >= 1000;
}

/** The box that takes the place of a comment while its author changes it. */
function EditedComment({
  comment,
  actions,
  onSaved,
  onCancel,
}: {
  comment: IssueComment;
  actions: IssueCommentActions;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const intl = useIntl();
  const [draft, setDraft] = useState(comment.body);
  const [isSaving, setIsSaving] = useState(false);
  const failure = useFailureNotice();

  async function save() {
    const body = draft.trim();
    const { mentionedUserIds, mentionedIssueIds } = extractMentionIdsFromMarkdown(body);
    failure.clear();
    setIsSaving(true);
    try {
      await actions.onEdit({ commentId: comment.id, body, mentionedUserIds, mentionedIssueIds });
      onSaved();
    } catch (error) {
      failure.show(
        intl.formatMessage(messages.saveFailed),
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Box paddingTop="0.5u">
      <CommentComposer
        value={draft}
        onChange={setDraft}
        onSend={() => void save()}
        sendLabel={<FormattedMessage {...messages.save} />}
        sendIcon={false}
        sending={isSaving}
        onCancel={onCancel}
        placeholder={intl.formatMessage(messages.editPlaceholder)}
        mentions={{ search: actions.searchMentions, onOpen: actions.onOpenMention }}
        images={actions.images}
        autoFocus
        failure={failure.notice}
      />
    </Box>
  );
}

function IssueThreadComment({
  comment,
  replyCount,
  actions,
  deletedMark,
  onDeleted,
}: {
  comment: IssueComment;
  /** Its own replies and theirs, which are deleted with it. */
  replyCount: number;
  actions: IssueCommentActions;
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
  const deleteComment = useAction({
    onStart: () => setDeleteError(null),
    run: () =>
      actions.onDelete(comment.id, () => {
        setIsDeleteOpen(false);
        onDeleted();
      }),
    onFail: (_, error) => setDeleteError(error as Error),
  });
  const agentStatus = comment.agentReply?.status;
  const canChange = !isEditing && !deletedMark && (comment.canEdit || comment.canDelete);

  return (
    <Comment
      author={commentAuthor(comment)}
      at={comment.createdAt}
      edited={isEdited(comment)}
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
              <DotsThreeIcon weight="bold" className="size-4" />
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
        <EditedComment
          comment={comment}
          actions={actions}
          onSaved={() => {
            setIsEditing(false);
            saved.show(intl.formatMessage(doneMarkMessages.saved));
          }}
          onCancel={() => setIsEditing(false)}
        />
      ) : (
        <CommentText value={comment.body} onOpenMention={actions.onOpenMention} />
      )}

      {agentStatus === "queued" || agentStatus === "running" ? (
        // The reply, or why it did not come, takes over from here.
        <Box display="flex" paddingTop="0.5u">
          <MessageReaction
            reaction={agentStatus === "running" ? { emoji: "👀" } : null}
            label={intl.formatMessage(messages.agentPickedUp)}
            announce
          />
        </Box>
      ) : null}

      <DeleteDialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          setIsDeleteOpen(open);
          if (!open) setDeleteError(null);
        }}
        title={
          <FormattedMessage
            {...messages.deleteConfirmTitle}
            values={{
              author: comment.author?.displayName ?? intl.formatMessage(messages.unknownAuthor),
            }}
          />
        }
        description={
          <FormattedMessage {...messages.deleteConfirmDescription} values={{ count: replyCount }} />
        }
        confirmLabel={<FormattedMessage {...messages.deleteConfirmAction} />}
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

type ThreadRow = { comment: IssueComment; part: "comment" | "agentReply" };

/**
 * The thread in reading order, with the state of each unfinished agent reply where the reply will
 * be: after everything already said under the comment that asked.
 */
function threadRows(comments: readonly IssueComment[]) {
  const rows: ThreadRow[] = [];
  comments.forEach((comment, index) => {
    rows.push({ comment, part: "comment" });
    const next = comments[index + 1];
    // Innermost first, so a reply to a reply closes before the comment around it.
    for (const asking of comments.slice(0, index + 1).toReversed()) {
      const ends =
        isWithin(comment, asking) && !(next && isWithin(next, asking)) && asking.agentReply;
      if (ends && ends.status !== "done") rows.push({ comment: asking, part: "agentReply" });
    }
  });
  return rows;
}

const commentKey = (comment: IssueComment) => comment.id;

function isWithin(comment: IssueComment, ancestor: IssueComment) {
  return comment.id === ancestor.id || comment.path.startsWith(`${ancestor.path}.`);
}

/** A comment on a query and everything said in answer to it, by people and by the agent. */
export function IssueThread({
  root,
  replies,
  issueId,
  actions,
  deletedMark,
  onDeleted,
}: {
  root: IssueComment;
  replies: IssueComment[];
  issueId: string;
  actions: IssueCommentActions;
  /** For the first comment, which stays for a moment once it is deleted with its replies. */
  deletedMark: ReactNode;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const shownReplies = useRemovedRow(replies, commentKey);
  const rows = threadRows(deletedMark ? [root] : [root, ...shownReplies.rows]);

  const shown = ({ comment, part }: ThreadRow) =>
    part === "agentReply" ? (
      <Comment key={`agent:${comment.id}`} author={AGENT}>
        <IssueAgentReplyStatus
          comment={comment}
          onAskAgentAgain={actions.onAskAgentAgain}
          repositorySettingsLink={actions.repositorySettingsLink}
        />
      </Comment>
    ) : (
      <IssueThreadComment
        key={comment.id}
        comment={comment}
        replyCount={
          replies.filter((reply) => reply.id !== comment.id && isWithin(reply, comment)).length
        }
        actions={actions}
        deletedMark={comment.id === root.id ? deletedMark : shownReplies.markAt(comment.id)}
        onDeleted={() =>
          comment.id === root.id
            ? onDeleted()
            : shownReplies.remove(comment, intl.formatMessage(messages.deleted))
        }
      />
    );

  return (
    <CommentThread>
      {rows.some((row) => row.part === "agentReply") ? (
        // What the agent is doing, or why it did not answer, is never left out.
        rows.map(shown)
      ) : (
        <LongThread comments={rows} authorOf={({ comment }) => commentAuthor(comment)}>
          {shown}
        </LongThread>
      )}
      {deletedMark ? null : (
        <IssueCommentReply actions={actions} issueId={issueId} parentId={root.id} />
      )}
    </CommentThread>
  );
}
