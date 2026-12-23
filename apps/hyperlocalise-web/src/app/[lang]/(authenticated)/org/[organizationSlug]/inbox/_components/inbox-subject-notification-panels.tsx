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
import Link from "next/link";
import { createElement, type ReactNode } from "react";
import { ArrowRightIcon, ChatTextIcon } from "@phosphor-icons/react/ssr";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { cn } from "@/lib/primitives/cn";
import { buildProjectFileContentEditorAllFilesHref } from "@/lib/projects/project-file-content-editor-routing";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { RelativeTime } from "@/components/ui/relative-time";

import { jobDetailLayoutHelpersMessages as jobKindMessages } from "../../projects/[projectId]/jobs/[jobId]/_components/job-detail-layout-helpers.messages";

import type { InboxIssueNotification } from "./inbox-notifications-api";
import { inboxNotificationsMessages as messages } from "./inbox-notifications.messages";
import { getInboxJobDue } from "./inbox-job-due";
import { InboxLocaleChip } from "./inbox-locale-chip";
import { stripTitleLocaleSuffix } from "./inbox-list-grouping";
import { getNotificationListItemVisual, INBOX_TONE_CLASS_NAMES } from "./inbox-list-item-visuals";

function PanelHeader({
  notification,
  icon,
}: {
  notification: InboxIssueNotification;
  icon: ReactNode;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notification.type, intl);
  return (
    <Row spacing="1.5u" alignY="start" width="auto">
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          INBOX_TONE_CLASS_NAMES[visual.tone].tile,
        )}
      >
        {icon}
      </span>
      <Rows spacing="0.25u" minWidth="0">
        <Title
          tagName="h2"
          typographyRole="card-title"
          weight="medium"
          wrapStyle="pretty"
          tone="content"
        >
          {notification.payload.issueTitle}
        </Title>
        <Text size="xsmall" tone="subtle">
          {visual.typeIconLabel}
          {" · "}
          <RelativeTime value={notification.createdAt} format="compact" />
        </Text>
      </Rows>
    </Row>
  );
}

const JOB_KIND_LABELS: Record<string, MessageDescriptor> = {
  translation: jobKindMessages.kindTranslation,
  research: jobKindMessages.kindResearch,
  review: jobKindMessages.kindReview,
  proofread: jobKindMessages.kindProofread,
  sync: jobKindMessages.kindSync,
  asset_management: jobKindMessages.kindAssetManagement,
};

function formatJobKind(kind: string, intl: IntlShape): string {
  const label = JOB_KIND_LABELS[kind];
  if (label) {
    return intl.formatMessage(label);
  }
  const words = kind.replaceAll("_", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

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
export function InboxJobNotificationPanel({
  notification,
  related,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  /** Every loaded notification about the same task, newest first, this one included. */
  related: InboxIssueNotification[];
  organizationSlug: string;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notification.type, intl);
  const tone = INBOX_TONE_CLASS_NAMES[visual.tone];
  const locales = notification.payload.targetLocales ?? [];
  const title = stripTitleLocaleSuffix(notification.payload.issueTitle, locales);
  const due = getInboxJobDue(notification.payload.dueAt, intl);
  const dueAt = notification.payload.dueAt
    ? intl.formatDate(notification.payload.dueAt, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;
  const assignment = related.find(
    (candidate) => candidate.type === "job_assigned" && candidate.actor,
  );
  const actor = notification.actor ?? assignment?.actor ?? null;
  const actorLabel =
    notification.actor && notification.type !== "job_assigned"
      ? intl.formatMessage(messages.jobFactTriggeredBy)
      : intl.formatMessage(messages.jobFactAssignedBy);
  const statusLabel =
    notification.type === "job_overdue" && due?.isOverdue ? due.label : visual.typeIconLabel;
  const taskHref = notification.jobId
    ? buildProjectPath(
        organizationSlug,
        notification.projectId,
        `jobs/${encodeURIComponent(notification.jobId)}`,
      )
    : null;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.jobPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2.5u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2.5u">
        <Row spacing="1.5u" alignY="start">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-lg",
              tone.tile,
            )}
          >
            {createElement(visual.typeIcon, { size: 20, weight: "bold" })}
          </span>
          <Rows spacing="0.75u" minWidth="0">
            <Title
              tagName="h2"
              typographyRole="card-title"
              weight="medium"
              wrapStyle="pretty"
              tone="content"
            >
              {title}
            </Title>
            <Row
              spacing="0.75u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              textSize="xsmall"
            >
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                  tone.chip,
                )}
              >
                {createElement(visual.typeIcon, { size: 12, weight: "bold" })}
                {statusLabel}
              </span>
              {locales.map((locale) => (
                <InboxLocaleChip key={locale} locale={locale} className="px-2 py-0.5 text-xs" />
              ))}
              <Text tagName="span" tone="subtle" size="inherit">
                <RelativeTime value={notification.createdAt} format="compact" />
              </Text>
            </Row>
          </Rows>
        </Row>

        <dl className="flex flex-col">
          {notification.payload.jobKind ? (
            <JobFact label={intl.formatMessage(messages.jobFactTask)}>
              {formatJobKind(notification.payload.jobKind, intl)}
            </JobFact>
          ) : null}
          {locales.length > 0 ? (
            <JobFact label={intl.formatMessage(messages.jobFactLanguages)}>
              {intl.formatList(
                locales.map((locale) =>
                  [getLocaleFlagEmoji(locale), formatLocaleDisplayName(intl, locale)]
                    .filter(Boolean)
                    .join(" "),
                ),
              )}
            </JobFact>
          ) : null}
          {dueAt ? (
            <JobFact label={intl.formatMessage(messages.jobFactDue)}>{dueAt}</JobFact>
          ) : null}
          {actor ? <JobFact label={actorLabel}>{actor.displayName || actor.email}</JobFact> : null}
        </dl>

        {taskHref ? (
          <Button render={<Link href={taskHref} />} size="sm" variant="outline" width="content">
            {intl.formatMessage(jobPrimaryActionMessage(notification.type))}
            <ArrowRightIcon className="size-3.5" />
          </Button>
        ) : null}

        {related.length > 1 ? (
          <div className="flex max-w-sm flex-col gap-1">
            <Title tagName="h3" typographyRole="label-title" tone="subtle">
              {intl.formatMessage(messages.jobHistory)}
            </Title>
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
                    <span
                      className={cn(
                        "truncate",
                        isCurrent ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {entryVisual.typeIconLabel}
                    </span>
                    <Text tagName="span" tone="subtle" size="inherit">
                      <RelativeTime value={entry.createdAt} format="compact" />
                    </Text>
                  </li>
                );
              })}
            </List>
          </div>
        ) : null}
      </Box>
    </Box>
  );
}

/** Someone mentioned the reader in a string comment, or replied in a thread they are in. */
export function InboxStringCommentNotificationPanel({
  notification,
  organizationSlug,
  summary,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
  summary: string;
}) {
  const intl = useIntl();
  const { targetLocale, translationKeyId, commentExcerpt } = notification.payload;
  const editorHref = translationKeyId
    ? (() => {
        const href = buildProjectFileContentEditorAllFilesHref(
          organizationSlug,
          notification.projectId,
          targetLocale ?? null,
        );
        return `${href}&segment=${encodeURIComponent(translationKeyId)}`;
      })()
    : null;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.stringPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2.5u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <PanelHeader notification={notification} icon={<ChatTextIcon className="size-4" />} />
        <div className="flex flex-col gap-2 text-sm leading-6 text-pretty text-foreground">
          <Text size="inherit">{summary}</Text>
          {commentExcerpt ? (
            <blockquote className="rounded-md bg-muted px-3 py-2 text-foreground">
              {commentExcerpt}
            </blockquote>
          ) : null}
          {targetLocale ? (
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(messages.stringLocale, { locale: targetLocale })}
            </Text>
          ) : null}
        </div>
        {editorHref ? (
          <Button render={<Link href={editorHref} />} size="sm" variant="outline" width="content">
            {intl.formatMessage(messages.openString)}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}
