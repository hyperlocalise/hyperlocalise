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
import { ChangedText } from "@/components/ui/changed-text";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import Link from "next/link";
import { createElement, type ReactNode } from "react";
import { ArrowRightIcon, ChatTextIcon } from "@phosphor-icons/react/ssr";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { taskNotificationPath } from "@/lib/projects/issue-sheet/task-notification-path";
import { buildProjectFileContentEditorAllFilesHref } from "@/lib/projects/project-file-content-editor-routing";
import { FailedIcon, NeedsReviewIcon } from "@/components/ui/app-icons";
import { Alert } from "@/components/ui/alert";
import { inboxBellMessages } from "@/components/app-shell/inbox-bell/inbox-bell.messages";
import { glossaryReviewPath } from "@/lib/notifications/glossary-review-path";
import { failedRunPath } from "@/lib/notifications/failed-run-path";
import { guidelineDocumentPath } from "@/lib/notifications/guideline-document-path";
import { guidelineSourceProblem } from "@/components/guideline-source/guideline-source";
import { List, ListItem } from "@/components/ui/list";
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
import {
  getNotificationListItemVisual,
  INBOX_BADGE_INTENTS,
  INBOX_ICON_TILE_TONES,
  INBOX_TONE_CLASS_NAMES,
} from "./inbox-list-item-visuals";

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
      <IconTile tone={INBOX_ICON_TILE_TONES[visual.tone]} size="lg">
        {icon}
      </IconTile>
      <Rows spacing="0.5u" minWidth="0">
        <Title tagName="h2" typographyRole="card-title" wrapStyle="pretty" tone="content">
          {notification.payload.issueTitle}
        </Title>
        <Text size="small" tone="subtle">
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
  const taskHref = notification.jobId
    ? taskNotificationPath({
        organizationSlug,
        projectId: notification.projectId,
        jobId: notification.jobId,
        type: notification.type,
        payload: notification.payload,
      })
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
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="3u">
        <Row spacing="1.5u" alignY="start">
          <IconTile tone={INBOX_ICON_TILE_TONES[visual.tone]} size="xl">
            {createElement(visual.typeIcon, { size: 20, weight: "bold" })}
          </IconTile>
          <Rows spacing="1u" minWidth="0">
            <Title tagName="h2" typographyRole="card-title" wrapStyle="pretty" tone="content">
              {title}
            </Title>
            <Row
              spacing="1u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              textSize="xsmall"
            >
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
          {dueAt || previousDueAt ? (
            <JobFact label={intl.formatMessage(messages.jobFactDue)}>
              {previousDueAt ? <ChangedText whole before={previousDueAt} after={dueAt} /> : dueAt}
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
      </Box>
    </Box>
  );
}

/** People proposed glossary terms, and the reader can approve or reject them. */
export function InboxGlossaryReviewPanel({
  notification,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { glossaryId, payload } = notification;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.glossaryPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <PanelHeader notification={notification} icon={<NeedsReviewIcon className="size-4" />} />
        <Text size="small" wrapStyle="pretty">
          {intl.formatMessage(inboxBellMessages.termsWaiting, {
            count: payload.proposalCount ?? 1,
          })}
        </Text>
        {glossaryId ? (
          <Button
            render={<Link href={glossaryReviewPath(organizationSlug, glossaryId)} />}
            size="sm"
            variant="outline"
            width="content"
          >
            {intl.formatMessage(messages.reviewProposals)}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}

/** A guideline that keeps its last text because its linked page can't be read. */
export function InboxGuidelineSourceFailedPanel({
  notification,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { payload } = notification;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.guidelineSourceFailedPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <PanelHeader notification={notification} icon={<FailedIcon className="size-4" />} />
        <Text size="small" wrapStyle="pretty">
          {guidelineSourceProblem(payload.errorCode, intl)}{" "}
          {intl.formatMessage(messages.guidelineSourceFailedPanel)}
        </Text>
        {payload.guidelineDocumentId ? (
          <Button
            render={
              <Link href={guidelineDocumentPath(organizationSlug, payload.guidelineDocumentId)} />
            }
            size="sm"
            variant="outline"
            width="content"
          >
            {intl.formatMessage(inboxBellMessages.openGuideline)}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}

/** Runs of a workflow or automation the reader made fail. */
export function InboxRunFailedNotificationPanel({
  notification,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { payload } = notification;
  const runHref = failedRunPath(organizationSlug, payload);

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.runFailedPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <PanelHeader notification={notification} icon={<FailedIcon className="size-4" />} />
        <Text size="small" wrapStyle="pretty">
          {intl.formatMessage(
            payload.visualWorkflowId
              ? messages.workflowRunFailedPanel
              : messages.automationRunFailedPanel,
          )}
        </Text>
        {payload.errorMessage ? (
          <Alert announce="static" intent="destructive" size="compact">
            <Text size="small" breakBehavior="anywhere">
              <bdi>{payload.errorMessage}</bdi>
            </Text>
          </Alert>
        ) : null}
        {runHref ? (
          <Button render={<Link href={runHref} />} size="sm" variant="outline" width="content">
            {intl.formatMessage(inboxBellMessages.openRun)}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}

/** The source text of approved strings changed, and the reader looks at their translations again. */
export function InboxSourceChangedNotificationPanel({
  notification,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { payload, projectId, jobId, type } = notification;
  const { targetLocale, sourcePaths = [], branch, translationKeyId } = payload;
  const count = payload.stringCount ?? 1;
  let editorHref: string;
  if (jobId) {
    editorHref = taskNotificationPath({ organizationSlug, projectId, jobId, type, payload });
  } else {
    const allFiles = buildProjectFileContentEditorAllFilesHref(
      organizationSlug,
      projectId,
      targetLocale ?? null,
      { branch, sourcePaths },
    );
    const segment = translationKeyId ? `&segment=${encodeURIComponent(translationKeyId)}` : "";
    editorHref = `${allFiles}&queueFilter=source_changed${segment}`;
  }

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
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <PanelHeader notification={notification} icon={<NeedsReviewIcon className="size-4" />} />
        <Text size="small" wrapStyle="pretty">
          {intl.formatMessage(messages.sourceChangedPanel, { count })}
        </Text>
        {sourcePaths.length > 1 ? (
          <Rows spacing="0.5u">
            <Title tagName="h3" typographyRole="label-title" tone="subtle">
              {intl.formatMessage(messages.sourceChangedFiles)}
            </Title>
            <List spacing="0.5u">
              {sourcePaths.map((path) => (
                <ListItem key={path}>
                  <Text size="small" breakBehavior="anywhere">
                    <bdi>{path}</bdi>
                  </Text>
                </ListItem>
              ))}
            </List>
          </Rows>
        ) : null}
        {targetLocale ? <InboxLocaleChip locale={targetLocale} /> : null}
        <Button render={<Link href={editorHref} />} size="sm" variant="outline" width="content">
          {intl.formatMessage(messages.openStrings, { count })}
        </Button>
      </Box>
    </Box>
  );
}

/** Someone mentioned the reader in a string comment, or commented on their string or in their thread. */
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
  const { jobId, projectId, type } = notification;
  const editorHref = jobId
    ? taskNotificationPath({
        organizationSlug,
        projectId,
        jobId,
        type,
        payload: notification.payload,
      })
    : translationKeyId
      ? `${buildProjectFileContentEditorAllFilesHref(
          organizationSlug,
          projectId,
          targetLocale ?? null,
        )}&segment=${encodeURIComponent(translationKeyId)}`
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
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <PanelHeader notification={notification} icon={<ChatTextIcon className="size-4" />} />
        <div className="flex flex-col gap-2 text-sm leading-6 text-pretty text-foreground">
          <Text size="inherit">{summary}</Text>
          {commentExcerpt ? (
            <Box borderRadius="standard" background="muted" paddingX="1.5u" paddingY="1u">
              <Text tagName="blockquote" size="inherit" tone="content">
                {commentExcerpt}
              </Text>
            </Box>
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
