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
import { PersonAvatar } from "@/components/ui/person-avatar";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { MessageReaction } from "@/components/ui/message-reaction";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { RelativeTime } from "@/components/ui/relative-time";

import { IssueAgentReplyStatus } from "./commenting/issue-agent-reply-status";
import { IssueCommentComposer } from "./commenting/issue-comment-composer";
import { issueCommentMessages as messages } from "./issue-comment.messages";
import {
  issuePriorityLabel,
  issueStatusLabel,
  issueTypeLabel,
} from "@/packages/queries/tracking-queries/issue-labels";
import { IssueRelationshipKindIcon } from "./linking/issue-relationship-kind";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import type { IssueRelationshipPresentedKind } from "./issue-relationship";
import type { IssueActivity, IssueComment, IssueFeedItem } from "./issue-feed";
import type { IssueCommentActions } from "./issue-comment-actions";
import { useAction } from "@/hooks/use-action";

function isPresentedRelationshipKind(kind: string): kind is IssueRelationshipPresentedKind {
  return (
    kind === "related" ||
    kind === "blocks" ||
    kind === "blocked_by" ||
    kind === "duplicate_of" ||
    kind === "duplicate"
  );
}

/** A picture and what stands beside it, set in under the comment it answers. */
function IssueCommentRow({
  testId,
  depth,
  children,
}: {
  testId: string;
  depth: number;
  children: ReactNode;
}) {
  return (
    <div
      className="flex items-start gap-2"
      data-testid={testId}
      style={{ marginInlineStart: Math.min(depth, 4) * 12 }}
    >
      {children}
    </div>
  );
}

function IssueCommentBody({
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
  onDeleted: (comment: IssueComment) => void;
}) {
  const intl = useIntl();
  const [isSaving, setIsSaving] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  const deleteComment = useAction({
    onStart: () => setDeleteError(null),
    run: () =>
      actions.onDelete(comment.id, () => {
        setIsDeleteOpen(false);
        onDeleted(comment);
      }),
    onFail: (_, error) => setDeleteError(error as Error),
  });
  const saved = useDoneMark();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const authorName = comment.author?.displayName ?? intl.formatMessage(messages.unknownAuthor);

  const saveEdit = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      return;
    }
    const mentions = extractMentionIdsFromMarkdown(trimmed);
    setIsSaving(true);
    try {
      await actions.onEdit({
        commentId: comment.id,
        body: trimmed,
        mentionedUserIds: mentions.mentionedUserIds,
        mentionedIssueIds: mentions.mentionedIssueIds,
      });
    } finally {
      setIsSaving(false);
    }
    setIsEditing(false);
    saved.show(intl.formatMessage(doneMarkMessages.saved));
  };

  return (
    <IssueCommentRow testId="issue-comment" depth={comment.depth}>
      {comment.author?.kind === "agent" ? (
        <AgentAvatar />
      ) : (
        <PersonAvatar
          userId={comment.author?.userId}
          name={authorName}
          avatarUrl={comment.author?.avatarUrl}
        />
      )}
      <Column alignY="start">
        <Row spacing="1u" spacingY="0.25u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Text tagName="span" size="small" weight="medium" tone="content">
            {authorName}
          </Text>
          <Text tagName="span" size="xsmall" tone="subtle">
            <RelativeTime value={comment.createdAt} />
          </Text>
          {deletedMark ?? saved.markAt()}
        </Row>

        {isEditing ? (
          <Box display="grid" spacing="1u" paddingTop="0.5u">
            <MarkdownEditor
              value={draft}
              onChange={setDraft}
              variant="compact"
              mentions={{ search: actions.searchMentions, onOpen: actions.onOpenMention }}
              images={actions.images}
              placeholder={intl.formatMessage(messages.editPlaceholder)}
              disabled={isSaving}
            />
            <Row spacing="1u" width="auto">
              <Button
                type="button"
                size="sm"
                onClick={() => void saveEdit()}
                disabled={isSaving || !draft.trim()}
              >
                <FormattedMessage {...messages.save} />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft(comment.body);
                  setIsEditing(false);
                }}
                disabled={isSaving}
              >
                <FormattedMessage {...messages.cancel} />
              </Button>
            </Row>
          </Box>
        ) : (
          <MarkdownPreview
            value={comment.body}
            variant="minimal"
            className="mt-0.5 text-sm"
            onOpenMention={actions.onOpenMention}
          />
        )}

        {comment.agentReply?.status === "queued" || comment.agentReply?.status === "running" ? (
          // The reply, or why it did not come, takes over from here.
          <Box display="flex" paddingTop="0.5u">
            <MessageReaction
              reaction={comment.agentReply.status === "running" ? { emoji: "👀" } : null}
              label={intl.formatMessage(messages.agentPickedUp)}
              announce
            />
          </Box>
        ) : null}

        {!isEditing && !deletedMark && (comment.canEdit || comment.canDelete) ? (
          <Box display="flex" alignY="center" spacing="0.25u" paddingTop="0.5u">
            {comment.canEdit ? (
              <Button
                type="button"
                variant="quiet"
                size="icon-compact"

                aria-label={intl.formatMessage(messages.edit)}
                onClick={() => {
                  setDraft(comment.body);
                  setIsEditing(true);
                }}
              >
                <PencilSimpleIcon className="size-3.5" />
              </Button>
            ) : null}
            {comment.canDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-compact"
                tone="critical-on-hover"
                aria-label={intl.formatMessage(messages.delete)}
                disabled={deleteComment.isPending}
                onClick={() => setIsDeleteOpen(true)}
              >
                <TrashIcon className="size-3.5" />
              </Button>
            ) : null}
          </Box>
        ) : null}
      </Column>

      <DeleteDialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          setIsDeleteOpen(open);
          if (!open) setDeleteError(null);
        }}
        title={
          <FormattedMessage {...messages.deleteConfirmTitle} values={{ author: authorName }} />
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
    </IssueCommentRow>
  );
}

/**
 * The thread in reading order, with the state of each unfinished agent reply where the reply will
 * be: after everything already said under the comment that asked.
 */
function threadRows(root: IssueComment, replies: readonly IssueComment[]) {
  const comments = [root, ...replies];
  const rows: { comment: IssueComment; part: "comment" | "agentReply" }[] = [];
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

function IssueCommentThreadCard({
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
  /** For the first comment, which `IssueCommentThread` keeps for a moment once it is deleted. */
  deletedMark: ReactNode;
  onDeleted: (root: IssueComment) => void;
}) {
  const intl = useIntl();
  const shownReplies = useRemovedRow(replies, commentKey);
  return (
    <Box
      tagName="article"
      overflow="hidden"
      borderRadius="medium"
      border="standard"
      background="surface"
      shadow="resting"
    >
      <Box display="grid" spacing="1u" padding="1.5u">
        {threadRows(root, shownReplies.rows).map(({ comment, part }) =>
          part === "agentReply" ? (
            <IssueCommentRow
              key={`agent:${comment.id}`}
              testId="issue-agent-reply-status"
              depth={comment.depth + 1}
            >
              <IssueAgentReplyStatus
                comment={comment}
                onAskAgentAgain={actions.onAskAgentAgain}
                repositorySettingsLink={actions.repositorySettingsLink}
              />
            </IssueCommentRow>
          ) : (
            <IssueCommentBody
              key={comment.id}
              comment={comment}
              replyCount={
                replies.filter((reply) => reply.id !== comment.id && isWithin(reply, comment))
                  .length
              }
              actions={actions}
              deletedMark={comment.id === root.id ? deletedMark : shownReplies.markAt(comment.id)}
              onDeleted={(deleted) =>
                deleted.id === root.id
                  ? onDeleted(deleted)
                  : shownReplies.remove(deleted, intl.formatMessage(messages.deleted))
              }
            />
          ),
        )}
      </Box>
      <Box border="top" paddingX="1.5u" paddingY="1u">
        <IssueCommentComposer
          actions={actions}
          issueId={issueId}
          parentId={root.id}
          variant="inline"
        />
      </Box>
    </Box>
  );
}

function activityName(name: string) {
  return (
    <Text tagName="span" weight="medium" tone="content" size="inherit">
      {name}
    </Text>
  );
}

function IssueFeedActivityRow({
  actorName,
  actorId,
  actorAvatar,
  createdAt,
  connectAbove = false,
  connectBelow = false,
  icon,
  children,
}: {
  actorName: string;
  actorId: string | null;
  actorAvatar: string | null;
  createdAt: string;
  connectAbove?: boolean;
  connectBelow?: boolean;
  /** Event-type glyph shown instead of the actor avatar (relationship/status events). */
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box position="relative" display="flex" alignY="center" spacing="1.5u" paddingY="1u">
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute start-[7px] w-px bg-border",
          connectAbove ? "top-0" : "top-1",
          connectBelow ? "bottom-0" : "bottom-1",
        )}
      />
      <span
        aria-hidden
        className="relative z-10 flex size-4 shrink-0 items-center justify-center rounded-full bg-background ring-2 ring-background"
      >
        {icon ?? (
          <PersonAvatar userId={actorId} name={actorName} avatarUrl={actorAvatar} size="2xs" />
        )}
      </span>
      <Text minWidth="0" flexSize="grow" lineClamp={1} size="xsmall" tone="subtle">
        {children}
        {" · "}
        <RelativeTime value={createdAt} />
      </Text>
    </Box>
  );
}

function relationshipAddedCopy(
  intl: ReturnType<typeof useIntl>,
  actor: ReactNode,
  activity: Extract<IssueActivity, { type: "relationship_added" }>,
) {
  const relatedIssue = activityName(
    activity.relatedIssue.title ?? intl.formatMessage(messages.unknownIssue),
  );
  switch (activity.relationshipKind) {
    case "related":
      return (
        <FormattedMessage {...messages.relationshipAddedRelated} values={{ actor, relatedIssue }} />
      );
    case "blocks":
      return (
        <FormattedMessage {...messages.relationshipAddedBlocks} values={{ actor, relatedIssue }} />
      );
    case "blocked_by":
      return (
        <FormattedMessage
          {...messages.relationshipAddedBlockedBy}
          values={{ actor, relatedIssue }}
        />
      );
    case "duplicate_of":
      return (
        <FormattedMessage
          {...messages.relationshipAddedDuplicateOf}
          values={{ actor, relatedIssue }}
        />
      );
    default:
      return (
        <FormattedMessage {...messages.relationshipAddedRelated} values={{ actor, relatedIssue }} />
      );
  }
}

function relationshipRemovedCopy(
  intl: ReturnType<typeof useIntl>,
  actor: ReactNode,
  activity: Extract<IssueActivity, { type: "relationship_removed" }>,
) {
  const relatedIssue = activityName(
    activity.relatedIssue.title ?? intl.formatMessage(messages.unknownIssue),
  );
  switch (activity.relationshipKind) {
    case "related":
      return (
        <FormattedMessage
          {...messages.relationshipRemovedRelated}
          values={{ actor, relatedIssue }}
        />
      );
    case "blocks":
      return (
        <FormattedMessage
          {...messages.relationshipRemovedBlocks}
          values={{ actor, relatedIssue }}
        />
      );
    case "blocked_by":
      return (
        <FormattedMessage
          {...messages.relationshipRemovedBlockedBy}
          values={{ actor, relatedIssue }}
        />
      );
    case "duplicate_of":
      return (
        <FormattedMessage
          {...messages.relationshipRemovedDuplicateOf}
          values={{ actor, relatedIssue }}
        />
      );
    case "duplicate":
      return (
        <FormattedMessage
          {...messages.relationshipRemovedDuplicate}
          values={{ actor, relatedIssue }}
        />
      );
    default:
      return (
        <FormattedMessage
          {...messages.relationshipRemovedRelated}
          values={{ actor, relatedIssue }}
        />
      );
  }
}

function IssueActivityRow({
  activity,
  connectAbove = false,
  connectBelow = false,
}: {
  activity: IssueActivity;
  connectAbove?: boolean;
  connectBelow?: boolean;
}) {
  const intl = useIntl();
  const actorName = activity.actor?.displayName ?? intl.formatMessage(messages.unknownActor);
  const actorAvatar = activity.actor?.avatarUrl ?? null;
  const actor = activityName(actorName);

  let copy: ReactNode;
  let icon: ReactNode;
  switch (activity.type) {
    case "issue_created":
      copy = <FormattedMessage {...messages.issueCreated} values={{ actor }} />;
      break;
    case "status_changed":
      copy = (
        <FormattedMessage
          {...messages.statusChanged}
          values={{
            actor,
            previousStatus: activityName(issueStatusLabel(intl, activity.previousStatus)),
            nextStatus: activityName(issueStatusLabel(intl, activity.nextStatus)),
          }}
        />
      );
      icon = <IssueStatusIcon status={activity.nextStatus} className="size-3.5" />;
      break;
    case "issue_type_changed":
      copy = (
        <FormattedMessage
          {...messages.issueTypeChanged}
          values={{
            actor,
            previousIssueType: activityName(issueTypeLabel(intl, activity.previousIssueType)),
            nextIssueType: activityName(issueTypeLabel(intl, activity.nextIssueType)),
          }}
        />
      );
      break;
    case "priority_changed":
      if (activity.previousPriority) {
        copy = (
          <FormattedMessage
            {...messages.priorityChanged}
            values={{
              actor,
              previousPriority: activityName(issuePriorityLabel(intl, activity.previousPriority)),
              nextPriority: activityName(issuePriorityLabel(intl, activity.nextPriority)),
            }}
          />
        );
      } else {
        copy = (
          <FormattedMessage
            {...messages.prioritySet}
            values={{
              actor,
              nextPriority: activityName(issuePriorityLabel(intl, activity.nextPriority)),
            }}
          />
        );
      }
      break;
    case "assignee_changed":
      if (!activity.nextAssignee) {
        copy = <FormattedMessage {...messages.unassigned} values={{ actor }} />;
      } else if (activity.actor?.userId && activity.nextAssignee.userId === activity.actor.userId) {
        copy = <FormattedMessage {...messages.assignedToSelf} values={{ actor }} />;
      } else {
        copy = (
          <FormattedMessage
            {...messages.assignedTo}
            values={{
              actor,
              assignee: activityName(activity.nextAssignee.displayName),
            }}
          />
        );
      }
      break;
    case "relationship_added":
      copy = relationshipAddedCopy(intl, actor, activity);
      icon = isPresentedRelationshipKind(activity.relationshipKind) ? (
        <IssueRelationshipKindIcon kind={activity.relationshipKind} />
      ) : null;
      break;
    case "relationship_removed":
      copy = relationshipRemovedCopy(intl, actor, activity);
      icon = isPresentedRelationshipKind(activity.relationshipKind) ? (
        <IssueRelationshipKindIcon kind={activity.relationshipKind} />
      ) : null;
      break;
    default:
      assertNever(activity);
  }

  return (
    <IssueFeedActivityRow
      actorName={actorName}
      actorId={activity.actor?.userId ?? null}
      actorAvatar={actorAvatar}
      createdAt={activity.createdAt}
      connectAbove={connectAbove}
      connectBelow={connectBelow}
      icon={icon}
    >
      {copy}
    </IssueFeedActivityRow>
  );
}

const feedItemKey = (item: IssueFeedItem) =>
  item.kind === "activity" ? `activity:${item.activity.id}` : `comment:${item.root.id}`;

/** What happened to a query and the comments on it, with a box to write another one. */
export function IssueCommentThread({
  issueId,
  items,
  isLoading = false,
  isError = false,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  isCreating = false,
  actions,
}: {
  /** Keeps what someone writes apart from what they write on another query. */
  issueId: string;
  items: IssueFeedItem[];
  isLoading?: boolean;
  isError?: boolean;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  /** A comment is on its way, so another one has to wait. */
  isCreating?: boolean;
  actions: IssueCommentActions;
}) {
  const intl = useIntl();
  const shownItems = useRemovedRow(items, feedItemKey);
  const isEmpty = !isLoading && !isError && shownItems.rows.length === 0;

  return (
    <Box paddingTop="1u">
      <Box tagName="section" display="grid" spacing="1.5u" border="top" paddingTop="2u">
        <TypographyP size="small" weight="medium" tone="content">
          <FormattedMessage {...messages.sectionTitle} />
        </TypographyP>

        {isLoading ? (
          <Box display="grid" spacing="1u">
            <Skeleton shape="control" height={24} width="full" />
            <Skeleton shape="control" height={24} width="full" />
          </Box>
        ) : null}

        {isError ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loadError} />
          </TypographyP>
        ) : null}

        {isEmpty ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.empty} />
          </TypographyP>
        ) : null}

        {shownItems.rows.length > 0 ? (
          <Rows spacing="1u">
            {shownItems.rows.map((item, index) => {
              if (item.kind === "activity") {
                const connectAbove = shownItems.rows[index - 1]?.kind === "activity";
                const connectBelow = shownItems.rows[index + 1]?.kind === "activity";
                return (
                  <div key={`activity:${item.activity.id}`} className={cn(connectBelow && "-mb-2")}>
                    <IssueActivityRow
                      activity={item.activity}
                      connectAbove={connectAbove}
                      connectBelow={connectBelow}
                    />
                  </div>
                );
              }

              return (
                <IssueCommentThreadCard
                  key={`comment:${item.root.id}`}
                  root={item.root}
                  replies={item.replies}
                  issueId={issueId}
                  actions={actions}
                  deletedMark={shownItems.markAt(feedItemKey(item))}
                  onDeleted={() => shownItems.remove(item, intl.formatMessage(messages.deleted))}
                />
              );
            })}
          </Rows>
        ) : null}

        {hasMore ? (
          <Row spacing="0" alignX="center" width="auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              pending={isLoadingMore}
              pendingLabel={<FormattedMessage {...messages.loadingMore} />}
              onClick={onLoadMore}
            >
              <FormattedMessage {...messages.loadMore} />
            </Button>
          </Row>
        ) : null}

        <IssueCommentComposer
          key={issueId}
          issueId={issueId}
          actions={actions}
          disabled={isCreating}
        />
      </Box>
    </Box>
  );
}
