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
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { createElement, type ReactElement, type ReactNode } from "react";
import { type MessageDescriptor, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChangedText } from "@/components/ui/changed-text";
import { DueDate } from "@/components/ui/due-date";
import { IconTile } from "@/components/ui/icon-tile";
import { LanguageList } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text, Title } from "@/components/ui/typography";
import { getInboxJobDue } from "@/packages/inbox/browsing-inbox/inbox-job-due";
import { stripTitleLocaleSuffix } from "@/packages/inbox/browsing-inbox/inbox-list-grouping";
import {
  getNotificationListItemVisual,
  INBOX_BADGE_INTENTS,
  INBOX_ICON_TILE_TONES,
  INBOX_TONE_CLASS_NAMES,
} from "@/packages/inbox/browsing-inbox/inbox-list-item-visuals";
import { InboxLocaleChip } from "@/packages/inbox/browsing-inbox/inbox-locale-chip";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";

import { UpdatePanelFrame } from "./framing-panels/update-panel-frame";

/** The main button's label: what the reader does next for this kind of notification. */
function jobPrimaryActionMessage(type: InboxIssueNotification["type"]): MessageDescriptor {
  switch (type) {
    case "job_ready_for_review":
      return messages.startReview;
    case "job_assigned":
    case "job_opened":
      return messages.startTask;
    case "job_available":
    case "job_unclaimed":
      return messages.claimTask;
    case "query_answered":
      return messages.openString;
    default:
      return messages.openTask;
  }
}

function JobFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-foreground">{children}</dd>
    </div>
  );
}

/** A task was assigned to the reader, reached review, or is due soon or overdue. */
export function JobUpdatePanel({
  notification,
  related,
  jobKindLabel,
  link,
}: {
  notification: InboxIssueNotification;
  /** Every loaded notification about the same task, newest first, this one included. */
  related: InboxIssueNotification[];
  /** What kind of task it is, such as "Review". */
  jobKindLabel: string | null;
  /** To the task or the string. */
  link: ReactElement | null;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notification.type, intl);
  const locales = notification.payload.targetLocales ?? [];
  const title = stripTitleLocaleSuffix(notification.payload.issueTitle, locales);
  const due = getInboxJobDue(notification.payload.dueAt, intl);
  const formatDueAt = (value: string | null | undefined) =>
    value
      ? intl.formatDate(value, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : null;
  const dueAt = formatDueAt(notification.payload.dueAt);
  const previousDueAt =
    notification.type === "job_due_changed"
      ? formatDueAt(notification.payload.previousDueAt)
      : null;
  const assignment = related.find(
    (candidate) => candidate.type === "job_assigned" && candidate.actor,
  );
  const actor = notification.actor ?? assignment?.actor ?? null;
  const actorLabel =
    notification.type === "job_declined"
      ? intl.formatMessage(messages.jobFactDeclinedBy)
      : notification.type === "job_late"
        ? intl.formatMessage(messages.jobFactAssignedTo)
        : (notification.type === "job_due_changed" || notification.type === "job_marked_urgent") &&
            notification.actor
          ? intl.formatMessage(messages.jobFactChangedBy)
          : notification.actor && notification.type !== "job_assigned"
            ? intl.formatMessage(messages.jobFactTriggeredBy)
            : intl.formatMessage(messages.jobFactAssignedBy);
  const statusLabel =
    (notification.type === "job_overdue" || notification.type === "job_late") && due?.isOverdue
      ? due.label
      : visual.typeIconLabel;

  return (
    <UpdatePanelFrame label={intl.formatMessage(messages.jobPanelLabel)} spacing="3u">
      <Row spacing="1.5u" alignY="start">
        <IconTile tone={INBOX_ICON_TILE_TONES[visual.tone]} size="xl">
          {createElement(visual.typeIcon, { size: 20, weight: "bold" })}
        </IconTile>
        <Rows spacing="1u" minWidth="0">
          <Title tagName="h2" typographyRole="card-title" wrapStyle="pretty" tone="content">
            {title}
          </Title>
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} textSize="xsmall">
            <Badge intent={INBOX_BADGE_INTENTS[visual.tone]} appearance="muted">
              {createElement(visual.typeIcon, { size: 12, weight: "bold" })}
              {statusLabel}
            </Badge>
            {locales.map((locale) => (
              <InboxLocaleChip key={locale} locale={locale} />
            ))}
            <Text tagName="span" tone="subtle" size="inherit">
              <RelativeTime value={notification.createdAt} format="compact" />
            </Text>
          </Row>
        </Rows>
      </Row>

      <dl className="flex flex-col">
        {jobKindLabel ? (
          <JobFact label={intl.formatMessage(messages.jobFactTask)}>{jobKindLabel}</JobFact>
        ) : null}
        {locales.length > 0 ? (
          <JobFact label={intl.formatMessage(messages.jobFactLanguages)}>
            <LanguageList locales={locales} />
          </JobFact>
        ) : null}
        {dueAt || previousDueAt ? (
          <JobFact label={intl.formatMessage(messages.jobFactDue)}>
            {previousDueAt ? (
              <ChangedText whole before={previousDueAt} after={dueAt} />
            ) : (
              <DueDate value={notification.payload.dueAt} />
            )}
          </JobFact>
        ) : null}
        {!notification.payload.urgent && notification.payload.urgentFiles?.length ? (
          <JobFact label={intl.formatMessage(messages.jobFactUrgentFiles)}>
            {intl.formatList(notification.payload.urgentFiles.map((file) => file.path))}
          </JobFact>
        ) : null}
        {notification.type === "job_declined" && notification.payload.declineReason ? (
          <JobFact label={intl.formatMessage(messages.jobFactDeclineReason)}>
            {notification.payload.declineReason}
          </JobFact>
        ) : null}
        {actor ? <JobFact label={actorLabel}>{actor.displayName || actor.email}</JobFact> : null}
      </dl>

      {link ? (
        <Button render={link} size="sm" variant="outline" width="content">
          {intl.formatMessage(jobPrimaryActionMessage(notification.type))}
          <ArrowRightIcon className="size-3.5" />
        </Button>
      ) : null}

      {related.length > 1 ? (
        <div className="flex max-w-sm flex-col gap-1">
          <Title tagName="h3" typographyRole="label-title" tone="subtle">
            {intl.formatMessage(messages.jobHistory)}
          </Title>
          {/* oxlint-disable-next-line hyperlocalise/no-hand-made-history -- The updates this person got about the job, not what happened to it. */}
          <List ordered spacing="0">
            {related.map((entry) => {
              const entryVisual = getNotificationListItemVisual(entry.type, intl);
              const isCurrent = entry.id === notification.id;
              return (
                <li
                  key={entry.id}
                  className="grid grid-cols-[0.875rem_minmax(0,1fr)_auto] items-center gap-2 py-1 text-xs"
                  aria-current={isCurrent ? "true" : undefined}
                >
                  {createElement(entryVisual.typeIcon, {
                    size: 14,
                    className:
                      INBOX_TONE_CLASS_NAMES[entryVisual.tone].text || "text-muted-foreground",
                  })}
                  <Text
                    tagName="span"
                    size="inherit"
                    lineClamp={1}
                    tone={isCurrent ? "content" : "subtle"}
                  >
                    {entryVisual.typeIconLabel}
                  </Text>
                  <Text tagName="span" tone="subtle" size="inherit">
                    <RelativeTime value={entry.createdAt} format="compact" />
                  </Text>
                </li>
              );
            })}
          </List>
        </div>
      ) : null}
    </UpdatePanelFrame>
  );
}
