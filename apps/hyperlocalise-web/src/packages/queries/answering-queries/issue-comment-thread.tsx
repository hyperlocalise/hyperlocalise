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
import { type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { CommentEvent, CommentList } from "@/components/ui/comment";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { IssueCommentComposer } from "./commenting/issue-comment-composer";
import { IssueThread } from "./commenting/issue-thread";
import { issueCommentMessages as messages } from "./issue-comment.messages";
import {
  issuePriorityLabel,
  issueStatusLabel,
  issueTypeLabel,
} from "@/packages/queries/tracking-queries/issue-labels";
import { IssueRelationshipKindIcon } from "./linking/issue-relationship-kind";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import type { IssueRelationshipPresentedKind } from "./issue-relationship";
import type { IssueActivity, IssueFeedItem } from "./issue-feed";
import type { IssueCommentActions } from "./issue-comment-actions";

function isPresentedRelationshipKind(kind: string): kind is IssueRelationshipPresentedKind {
  return (
    kind === "related" ||
    kind === "blocks" ||
    kind === "blocked_by" ||
    kind === "duplicate_of" ||
    kind === "duplicate"
  );
}

function activityName(name: string) {
  return (
    <Text tagName="span" weight="medium" tone="content" size="inherit">
      {name}
    </Text>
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

function IssueActivityRow({ activity }: { activity: IssueActivity }) {
  const intl = useIntl();
  const actorName = activity.actor?.displayName ?? intl.formatMessage(messages.unknownActor);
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
    <CommentEvent
      author={{
        userId: activity.actor?.userId,
        name: actorName,
        avatarUrl: activity.actor?.avatarUrl,
      }}
      icon={icon}
      at={activity.createdAt}
    >
      {copy}
    </CommentEvent>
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
      <Box tagName="section" display="grid" spacing="2u" border="top" paddingTop="2u">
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
          <CommentList separator="space">
            {shownItems.rows.map((item) =>
              item.kind === "activity" ? (
                <IssueActivityRow key={feedItemKey(item)} activity={item.activity} />
              ) : (
                <IssueThread
                  key={feedItemKey(item)}
                  root={item.root}
                  replies={item.replies}
                  issueId={issueId}
                  actions={actions}
                  deletedMark={shownItems.markAt(feedItemKey(item))}
                  onDeleted={() => shownItems.remove(item, intl.formatMessage(messages.deleted))}
                />
              ),
            )}
          </CommentList>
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
