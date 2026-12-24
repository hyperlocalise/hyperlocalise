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
import { CommentIcon } from "@/components/ui/app-icons";
import { List } from "@/components/ui/list";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Badge } from "@/components/ui/badge";
import { IconTile, type IconTileTone } from "@/components/ui/icon-tile";
import { createElement, useMemo } from "react";
import {
  ArrowUUpLeftIcon,
  CheckCircleIcon,
  EyeSlashIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  ShieldWarningIcon,
  TextTIcon,
  WarningIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useIntl, type MessageDescriptor } from "react-intl";

import {
  activityLogEventActions,
  type ActivityLogItem,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-log-list";
import { activityLogsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-logs-page-content.messages";
import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import { translationOriginMessages } from "@/components/content-editor/shared/translation-origin.messages";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";

import { diffRevisionText } from "./content-editor-revision-diff";
import {
  classifySegmentActivity,
  matchesSegmentActivityFilter,
  SEGMENT_ACTIVITY_FILTERS,
  segmentActivityRevisionChange,
  segmentActivityRevisionId,
  summarizeSegmentActivity,
  type SegmentActivityFilter,
  type SegmentActivityKind,
} from "./content-editor-segment-activity-model";
import { contentEditorSegmentActivityListMessages as messages } from "./content-editor-segment-activity-list.messages";

type KindVisual = {
  icon: Icon;
  /** Icon circle, built from the semantic colour tokens. */
  iconTone: IconTileTone;
  badgeIntent: SemanticIntent;
  label: MessageDescriptor;
};

function kindVisual(kind: SegmentActivityKind): KindVisual {
  switch (kind) {
    case "approval":
      return {
        icon: CheckCircleIcon,
        iconTone: "success",
        badgeIntent: "success",
        label: messages.kindApproval,
      };
    case "send_back":
      return {
        icon: ArrowUUpLeftIcon,
        iconTone: "warning",
        badgeIntent: "warning",
        label: messages.kindSendBack,
      };
    case "qa_override":
      return {
        icon: ShieldWarningIcon,
        iconTone: "destructive",
        badgeIntent: "destructive",
        label: messages.kindQaOverride,
      };
    case "lock":
      return {
        icon: LockSimpleIcon,
        iconTone: "content",
        badgeIntent: "neutral",
        label: messages.kindLock,
      };
    case "visibility":
      return {
        icon: EyeSlashIcon,
        iconTone: "content",
        badgeIntent: "neutral",
        label: messages.kindVisibility,
      };
    case "edit":
      return {
        icon: PencilSimpleIcon,
        iconTone: "subtle",
        badgeIntent: "neutral",
        label: messages.kindEdit,
      };
    case "comment":
      return {
        icon: CommentIcon,
        iconTone: "info",
        badgeIntent: "info",
        label: messages.kindComment,
      };
    case "qa":
      return {
        icon: WarningIcon,
        iconTone: "subtle",
        badgeIntent: "neutral",
        label: messages.kindQa,
      };
    case "other":
      return {
        icon: TextTIcon,
        iconTone: "subtle",
        badgeIntent: "neutral",
        label: messages.kindOther,
      };
  }
}

function actionMessage(item: ActivityLogItem): MessageDescriptor {
  if (item.eventType === "string_segment_translation_updated" && item.payload.change === "added") {
    return activityLogsPageContentMessages.stringSegmentTranslationAddedAction;
  }
  return activityLogEventActions[item.eventType];
}

function RevisionChange({ before, after }: { before: string; after: string }) {
  const intl = useIntl();
  const parts = useMemo(
    () =>
      diffRevisionText(
        formatInternalMarkupForDisplay(before),
        formatInternalMarkupForDisplay(after),
      ),
    [after, before],
  );
  if (!parts.some((part) => part.kind !== "same")) {
    return null;
  }
  return (
    <Box paddingTop="0.5u">
      <Box borderRadius="standard" background="faint" paddingX="1u" paddingY="0.5u">
        <Text
          role="group"
          size="xsmall"
          lineHeight="relaxed"
          lineClamp={4}
          tone="content"
          aria-label={intl.formatMessage(messages.changeLabel)}
        >
          {parts.map((part, index) =>
            part.kind === "removed" ? (
              <del key={index} className="rounded-sm bg-destructive-muted text-destructive">
                {part.text}
              </del>
            ) : part.kind === "added" ? (
              <ins key={index} className="rounded-sm bg-success-muted text-success no-underline">
                {part.text}
              </ins>
            ) : (
              <Text tagName="span" size="inherit" key={index}>
                {part.text}
              </Text>
            ),
          )}
        </Text>
      </Box>
    </Box>
  );
}

function ActivityEntry({
  item,
  now,
  editedAfterApproval,
  revisions,
  revisionsComplete,
}: {
  item: ActivityLogItem;
  now: number;
  editedAfterApproval: boolean;
  revisions: readonly CatSegmentRevision[];
  revisionsComplete: boolean;
}) {
  const intl = useIntl();
  const kind = classifySegmentActivity(item);
  const visual = kindVisual(kind);
  const change =
    item.eventType === "string_segment_translation_updated"
      ? segmentActivityRevisionChange(item, revisions, revisionsComplete)
      : null;
  const revisionId = segmentActivityRevisionId(item);
  const origin = revisionId
    ? revisions.find((revision) => revision.id === revisionId)?.origin
    : undefined;

  return (
    <Box tagName="li" paddingY="1u" data-activity-kind={kind}>
      <Columns spacing="1u" alignY="start">
        <Column width="content">
          <IconTile tone={visual.iconTone} size="xs" shape="circle" align="text">
            {createElement(visual.icon, {
              size: 13,
              weight: kind === "approval" ? "fill" : "regular",
            })}
          </IconTile>
        </Column>
        <Column width="fluid">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Badge intent={visual.badgeIntent} appearance="muted" size="xs">
              {intl.formatMessage(visual.label)}
            </Badge>
            {editedAfterApproval ? (
              <Badge intent="warning" appearance="muted" size="xs">
                {intl.formatMessage(messages.editedAfterApproval)}
              </Badge>
            ) : null}
            {origin && origin !== "unknown" ? (
              <Badge variant="outline" size="xs" weight="regular">
                {intl.formatMessage(translationOriginMessages[origin])}
              </Badge>
            ) : null}
            <Box tagName="span" pushToEnd flexSize="fixed" textSize="xsmall" textTone="subtle">
              <RelativeTime value={item.createdAt} now={now} />
            </Box>
          </Row>
          <Box paddingTop="0.5u">
            <Text
              size="small"
              breakBehavior="word"
              weight={kind === "approval" ? "medium" : undefined}
              tone={kind === "approval" ? "content" : "subtle"}
            >
              {intl.formatMessage(activityLogsPageContentMessages.eventDescription, {
                actor: (
                  <Text tagName="span" weight="medium" tone="content" size="inherit">
                    {item.actor.displayName}
                  </Text>
                ),
                action: intl.formatMessage(actionMessage(item)),
                target: "",
              })}
            </Text>
          </Box>
          {change ? <RevisionChange before={change.before} after={change.after} /> : null}
        </Column>
      </Columns>
    </Box>
  );
}

const FILTER_LABELS: Record<SegmentActivityFilter, MessageDescriptor> = {
  all: messages.filterAll,
  approvals: messages.filterApprovals,
  edits: messages.filterEdits,
  comments: messages.filterComments,
};

/**
 * One string's activity in one locale: a status line on top, then each entry coloured,
 * labelled and given an icon by type, with translation edits shown as an inline diff.
 * The list is already for this string, so entries leave out the file name.
 */
export function ContentEditorSegmentActivityList({
  activityLogs,
  now,
  revisions = [],
  revisionsComplete = false,
  filter,
  onFilterChange,
}: {
  /** Newest first. */
  activityLogs: readonly ActivityLogItem[];
  now: number;
  /** The string's saved versions, newest first, for the before and after text of edits. */
  revisions?: readonly CatSegmentRevision[];
  revisionsComplete?: boolean;
  /** Which kinds of entry to show. */
  filter: SegmentActivityFilter;
  onFilterChange: (filter: SegmentActivityFilter) => void;
}) {
  const intl = useIntl();
  const summary = useMemo(() => summarizeSegmentActivity(activityLogs), [activityLogs]);
  const visible = activityLogs.filter((item) =>
    matchesSegmentActivityFilter(classifySegmentActivity(item), filter),
  );
  const status = summary.status;
  const editsSinceApproval = summary.editedAfterApprovalIds.size;

  return (
    <Rows spacing="0">
      {status ? (
        <div
          className="sticky top-0 z-10 -mx-2 border-b border-border bg-background px-2 pt-1 pb-2"
          role="status"
        >
          <Row
            tagName="p"
            spacing="1u"
            alignY="center"
            textSize="small"
            textWeight="medium"
            textTone={
              status.kind === "approved"
                ? "positive"
                : status.kind === "needs_review"
                  ? "warn"
                  : "content"
            }
          >
            {createElement(
              status.kind === "approved"
                ? CheckCircleIcon
                : status.kind === "needs_review"
                  ? ArrowUUpLeftIcon
                  : PencilSimpleIcon,
              {
                size: 14,
                weight: status.kind === "approved" ? "fill" : "regular",
                "aria-hidden": true,
              },
            )}
            <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
              {status.kind === "approved"
                ? intl.formatMessage(messages.summaryApproved, {
                    name: status.item.actor.displayName,
                    time: formatRelativeTimestamp(status.item.createdAt, intl, now),
                  })
                : status.kind === "needs_review"
                  ? intl.formatMessage(messages.summaryNeedsReview, {
                      time: formatRelativeTimestamp(status.item.createdAt, intl, now),
                    })
                  : intl.formatMessage(messages.summaryEdited, {
                      name: status.item.actor.displayName,
                      time: formatRelativeTimestamp(status.item.createdAt, intl, now),
                    })}
            </Text>
          </Row>
          {status.kind === "approved" && editsSinceApproval > 0 ? (
            <Box
              tagName="p"
              textSize="xsmall"
              textWeight="medium"
              textTone="warn"
              paddingTop="0.25u"
            >
              {intl.formatMessage(messages.editedAfterApproval)} ·{" "}
              {intl.formatMessage(messages.summaryEditedAfterApproval, {
                count: editsSinceApproval,
              })}
            </Box>
          ) : null}
        </div>
      ) : null}

      <Box paddingTop="1u">
        <ToggleGroup<SegmentActivityFilter>
          size="xs"
          value={[filter]}
          onValueChange={(value) => {
            const next = value[0];
            if (next) {
              onFilterChange(next);
            }
          }}
          aria-label={intl.formatMessage(messages.filterLabel)}
        >
          {SEGMENT_ACTIVITY_FILTERS.map((value) => (
            <ToggleGroupItem key={value} value={value}>
              {intl.formatMessage(FILTER_LABELS[value])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Box>

      {visible.length === 0 ? (
        <Box tagName="p" paddingY="2u" textSize="small" textTone="subtle">
          {intl.formatMessage(messages.filterEmpty)}
        </Box>
      ) : (
        <List ordered variant="divided">
          {visible.map((item) => (
            <ActivityEntry
              key={item.id}
              item={item}
              now={now}
              editedAfterApproval={summary.editedAfterApprovalIds.has(item.id)}
              revisions={revisions}
              revisionsComplete={revisionsComplete}
            />
          ))}
        </List>
      )}
    </Rows>
  );
}
