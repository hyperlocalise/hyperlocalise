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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import {
  extractMentionIdsFromMarkdown,
  type MarkdownMentions,
  type ParsedMarkdownMention,
} from "@/packages/documents/editing-markdown/mention-links";
import { organizationImages } from "@/lib/files/organization-images";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { RelativeTime } from "@/components/ui/relative-time";

import { IssueAgentReplyStatus } from "./issue-agent-reply-status";
import { IssueCommentComposer } from "./issue-comment-composer";
import { issueCommentMessages as messages } from "./issue-comment.messages";
import { useIssueDetailGuardedNavigate } from "./issue-detail-navigation-guard";
import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { buildIssueDetailHref } from "./issue-detail-utils";
import {
  issuePriorityLabel,
  issueStatusLabel,
  issueTypeLabel,
} from "@/packages/queries/tracking-queries/issue-labels";
import { IssueRelationshipKindIcon } from "./issue-relationship-kind";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import { useIssueCommentMutations, type IssueComment } from "./use-issue-comments";
import { useIssueFeedQuery } from "./use-issue-feed";
import { useIssueMentionSearch } from "./use-issue-mention-search";
import type { IssueRelationshipPresentedKind } from "./use-issue-relationships-query";

type IssueFeedActivity = Extract<
  NonNullable<ReturnType<typeof useIssueFeedQuery>["data"]>["pages"][number]["items"][number],
  { kind: "activity" }
>["activity"];

function isPresentedRelationshipKind(kind: string): kind is IssueRelationshipPresentedKind {
  return (
    kind === "related" ||
    kind === "blocks" ||
    kind === "blocked_by" ||
    kind === "duplicate_of" ||
    kind === "duplicate"
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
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
  searchMentions,
  organizationSlug,
  projectId,
  issueId,
  replyCount,
  deletedMark,
  onDeleted,
}: {
  comment: IssueComment;
  /** Its own replies and theirs, which are deleted with it. */
  replyCount: number;
  searchMentions: MarkdownMentions["search"];
  organizationSlug: string;
  projectId: string;
  issueId: string;
  /** The `markAt()` of `useRemovedRow`: the comment is gone and stays for a moment to say so. */
  deletedMark: ReactNode;
  onDeleted: (comment: IssueComment) => void;
}) {
  const intl = useIntl();
  const navigateGuarded = useIssueDetailGuardedNavigate();
  const detailScope = useIssueDetailLinkScope();
  const { updateComment, deleteComment } = useIssueCommentMutations({
    organizationSlug,
    projectId,
    issueId,
    onDeleted: () => {
      setIsDeleteOpen(false);
      onDeleted(comment);
    },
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
    await updateComment.mutateAsync({
      commentId: comment.id,
      body: trimmed,
      mentionedUserIds: mentions.mentionedUserIds,
      mentionedIssueIds: mentions.mentionedIssueIds,
    });
    setIsEditing(false);
    saved.show(intl.formatMessage(doneMarkMessages.saved));
  };

  const handleMentionNavigate = (mention: ParsedMarkdownMention) => {
    if (mention.kind === "issue") {
      navigateGuarded(
        buildIssueDetailHref({
          organizationSlug,
          projectId: mention.projectId,
          issueId: mention.id,
          scope: detailScope,
        }),
      );
      return;
    }
    if (mention.kind === "agent") {
      return;
    }
    navigateGuarded(`/org/${encodeURIComponent(organizationSlug)}/settings/members`);
  };

  return (
    <IssueCommentRow testId="issue-comment" depth={comment.depth}>
      {comment.author?.kind === "agent" ? (
        <AgentAvatar />
      ) : (
        <Avatar size="sm">
          {comment.author?.avatarUrl ? <AvatarImage src={comment.author.avatarUrl} alt="" /> : null}
          <AvatarFallback>{initials(authorName)}</AvatarFallback>
        </Avatar>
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
              mentions={{ search: searchMentions, onOpen: handleMentionNavigate }}
              images={organizationImages({ organizationSlug, projectId })}
              placeholder={intl.formatMessage(messages.editPlaceholder)}
              disabled={updateComment.isPending}
            />
            <Row spacing="1u" width="auto">
              <Button
                type="button"
                size="sm"
                onClick={() => void saveEdit()}
                disabled={updateComment.isPending || !draft.trim()}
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
                disabled={updateComment.isPending}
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
            onOpenMention={handleMentionNavigate}
          />
        )}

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
          if (!open) deleteComment.reset();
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
          deleteComment.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailed)}
              reason={deleteComment.error.message}
            />
          ) : null
        }
        onConfirm={() => deleteComment.mutate(comment.id)}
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
  organizationSlug,
  projectId,
  issueId,
  searchMentions,
  deletedMark,
  onDeleted,
  onReply,
}: {
  root: IssueComment;
  replies: IssueComment[];
  organizationSlug: string;
  projectId: string;
  issueId: string;
  searchMentions: MarkdownMentions["search"];
  /** For the first comment, which `IssueCommentThread` keeps for a moment once it is deleted. */
  deletedMark: ReactNode;
  onDeleted: (root: IssueComment) => void;
  onReply: (input: {
    body: string;
    parentId?: string;
    mentionedUserIds: string[];
    mentionedIssueIds: string[];
  }) => Promise<void>;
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
                organizationSlug={organizationSlug}
                projectId={projectId}
                issueId={issueId}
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
              searchMentions={searchMentions}
              organizationSlug={organizationSlug}
              projectId={projectId}
              issueId={issueId}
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
          organizationSlug={organizationSlug}
          projectId={projectId}
          issueId={issueId}
          parentId={root.id}
          variant="inline"
          onSubmit={onReply}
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
  actorAvatar,
  createdAt,
  connectAbove = false,
  connectBelow = false,
  icon,
  children,
}: {
  actorName: string;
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
          <Avatar size="2xs">
            {actorAvatar ? <AvatarImage src={actorAvatar} alt="" /> : null}
            <AvatarFallback>{initials(actorName)}</AvatarFallback>
          </Avatar>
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
  activity: Extract<IssueFeedActivity, { type: "relationship_added" }>,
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
  activity: Extract<IssueFeedActivity, { type: "relationship_removed" }>,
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
  activity: IssueFeedActivity;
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

type IssueFeedItem = NonNullable<
  ReturnType<typeof useIssueFeedQuery>["data"]
>["pages"][number]["items"][number];

const feedItemKey = (item: IssueFeedItem) =>
  item.kind === "activity" ? `activity:${item.activity.id}` : `comment:${item.root.id}`;

export function IssueCommentThread({
  organizationSlug,
  projectId,
  issueId,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
}) {
  const intl = useIntl();
  const feedQuery = useIssueFeedQuery({ organizationSlug, projectId, issueId });
  const { createComment } = useIssueCommentMutations({
    organizationSlug,
    projectId,
    issueId,
  });

  const searchMentions = useIssueMentionSearch({ organizationSlug, projectId, issueId });

  const feedItems = useMemo(
    () => feedQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [feedQuery.data?.pages],
  );
  const shownItems = useRemovedRow(feedItems, feedItemKey);
  const hasMore = Boolean(feedQuery.hasNextPage);
  const isLoading = feedQuery.isLoading;
  const isError = feedQuery.isError;
  const isEmpty = !isLoading && !isError && shownItems.rows.length === 0;

  const handleCreate = async (input: {
    body: string;
    parentId?: string;
    mentionedUserIds: string[];
    mentionedIssueIds: string[];
  }) => {
    await createComment.mutateAsync(input);
  };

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
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  issueId={issueId}
                  searchMentions={searchMentions}
                  deletedMark={shownItems.markAt(feedItemKey(item))}
                  onDeleted={() => shownItems.remove(item, intl.formatMessage(messages.deleted))}
                  onReply={handleCreate}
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
              pending={feedQuery.isFetchingNextPage}
              pendingLabel={<FormattedMessage {...messages.loadingMore} />}
              onClick={() => {
                void feedQuery.fetchNextPage();
              }}
            >
              <FormattedMessage {...messages.loadMore} />
            </Button>
          </Row>
        ) : null}

        <IssueCommentComposer
          key={issueId}
          organizationSlug={organizationSlug}
          projectId={projectId}
          issueId={issueId}
          disabled={createComment.isPending}
          onSubmit={handleCreate}
        />
      </Box>
    </Box>
  );
}
