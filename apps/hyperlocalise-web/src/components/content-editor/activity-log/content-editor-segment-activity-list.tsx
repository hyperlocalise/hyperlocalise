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
import { createElement, useMemo } from "react";
import {
  ArrowUUpLeftIcon,
  ChatCircleIcon,
  CheckCircleIcon,
  EyeSlashIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  ShieldWarningIcon,
  TextTIcon,
  WarningIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import {
  activityLogEventActions,
  type ActivityLogItem,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-log-list";
import { activityLogsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-logs-page-content.messages";
import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import { translationOriginMessages } from "@/components/content-editor/shared/translation-origin.messages";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { cn } from "@/lib/primitives/cn";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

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
  iconClassName: string;
  badgeClassName: string;
  label: MessageDescriptor;
};

const NEUTRAL_BADGE = "border-border bg-muted text-muted-foreground";

function kindVisual(kind: SegmentActivityKind): KindVisual {
  switch (kind) {
    case "approval":
      return {
        icon: CheckCircleIcon,
        iconClassName: "bg-success-muted text-success",
        badgeClassName: "border-success-border bg-success-muted text-success",
        label: messages.kindApproval,
      };
    case "send_back":
      return {
        icon: ArrowUUpLeftIcon,
        iconClassName: "bg-warning-muted text-warning",
        badgeClassName: "border-warning-border bg-warning-muted text-warning",
        label: messages.kindSendBack,
      };
    case "qa_override":
      return {
        icon: ShieldWarningIcon,
        iconClassName: "bg-destructive-muted text-destructive",
        badgeClassName: "border-destructive-border bg-destructive-muted text-destructive",
        label: messages.kindQaOverride,
      };
    case "lock":
      return {
        icon: LockSimpleIcon,
        iconClassName: "bg-muted text-foreground",
        badgeClassName: NEUTRAL_BADGE,
        label: messages.kindLock,
      };
    case "visibility":
      return {
        icon: EyeSlashIcon,
        iconClassName: "bg-muted text-foreground",
        badgeClassName: NEUTRAL_BADGE,
        label: messages.kindVisibility,
      };
    case "edit":
      return {
        icon: PencilSimpleIcon,
        iconClassName: "bg-muted text-muted-foreground",
        badgeClassName: NEUTRAL_BADGE,
        label: messages.kindEdit,
      };
    case "comment":
      return {
        icon: ChatCircleIcon,
        iconClassName: "bg-info-muted text-info",
        badgeClassName: "border-info-border bg-info-muted text-info",
        label: messages.kindComment,
      };
    case "qa":
      return {
        icon: WarningIcon,
        iconClassName: "bg-muted text-muted-foreground",
        badgeClassName: NEUTRAL_BADGE,
        label: messages.kindQa,
      };
    case "other":
      return {
        icon: TextTIcon,
        iconClassName: "bg-muted text-muted-foreground",
        badgeClassName: NEUTRAL_BADGE,
        label: messages.kindOther,
      };
  }
}

function formatRelativeTime(date: string, now: number, intl: IntlShape): string {
  const seconds = Math.round((new Date(date).getTime() - now) / 1000);
  const absolute = Math.abs(seconds);
  if (absolute < 60) return intl.formatRelativeTime(seconds, "second", { numeric: "auto" });
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60)
    return intl.formatRelativeTime(minutes, "minute", { numeric: "auto" });
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return intl.formatRelativeTime(hours, "hour", { numeric: "auto" });
  return intl.formatRelativeTime(Math.round(hours / 24), "day", { numeric: "auto" });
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
    <p
      className="mt-1.5 line-clamp-4 rounded-md bg-muted/50 px-2 py-1.5 text-xs leading-relaxed text-foreground"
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
          <span key={index}>{part.text}</span>
        ),
      )}
    </p>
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
    <li className="py-2.5" data-activity-kind={kind}>
      <Columns spacing="1u" alignY="start">
        <Column width="content">
          <div
            className={cn(
              "mt-0.5 grid size-6 place-content-center rounded-full",
              visual.iconClassName,
            )}
            aria-hidden
          >
            {createElement(visual.icon, {
              size: 13,
              weight: kind === "approval" ? "fill" : "regular",
            })}
          </div>
        </Column>
        <Column width="fluid">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <span
              className={cn(
                "rounded-full border px-1.5 text-2xs leading-4 font-medium",
                visual.badgeClassName,
              )}
            >
              {intl.formatMessage(visual.label)}
            </span>
            {editedAfterApproval ? (
              <span className="rounded-full border border-warning-border bg-warning-muted px-1.5 text-2xs leading-4 font-medium text-warning">
                {intl.formatMessage(messages.editedAfterApproval)}
              </span>
            ) : null}
            {origin && origin !== "unknown" ? (
              <span className="rounded-full border border-border px-1.5 text-2xs leading-4 text-muted-foreground">
                {intl.formatMessage(translationOriginMessages[origin])}
              </span>
            ) : null}
            <time
              className="ms-auto shrink-0 text-xs whitespace-nowrap text-muted-foreground"
              dateTime={item.createdAt}
              title={formatTimestamp(item.createdAt, intl)}
            >
              {formatRelativeTime(item.createdAt, now, intl)}
            </time>
          </Row>
          <p
            className={cn(
              "mt-1 text-sm leading-5 break-words text-muted-foreground",
              kind === "approval" && "font-medium text-foreground",
            )}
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
          </p>
          {change ? <RevisionChange before={change.before} after={change.after} /> : null}
        </Column>
      </Columns>
    </li>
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
          <p
            className={cn(
              "flex items-center gap-1.5 text-sm font-medium",
              status.kind === "approved"
                ? "text-success"
                : status.kind === "needs_review"
                  ? "text-warning"
                  : "text-foreground",
            )}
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
            <span className="min-w-0 truncate">
              {status.kind === "approved"
                ? intl.formatMessage(messages.summaryApproved, {
                    name: status.item.actor.displayName,
                    time: formatRelativeTime(status.item.createdAt, now, intl),
                  })
                : status.kind === "needs_review"
                  ? intl.formatMessage(messages.summaryNeedsReview, {
                      time: formatRelativeTime(status.item.createdAt, now, intl),
                    })
                  : intl.formatMessage(messages.summaryEdited, {
                      name: status.item.actor.displayName,
                      time: formatRelativeTime(status.item.createdAt, now, intl),
                    })}
            </span>
          </p>
          {status.kind === "approved" && editsSinceApproval > 0 ? (
            <p className="mt-0.5 text-xs font-medium text-warning">
              {intl.formatMessage(messages.editedAfterApproval)} ·{" "}
              {intl.formatMessage(messages.summaryEditedAfterApproval, {
                count: editsSinceApproval,
              })}
            </p>
          ) : null}
        </div>
      ) : null}

      <ToggleGroup<SegmentActivityFilter>
        size="xs"
        className="mt-2"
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

      {visible.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">
          {intl.formatMessage(messages.filterEmpty)}
        </p>
      ) : (
        <ol className="divide-y divide-border">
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
        </ol>
      )}
    </Rows>
  );
}
