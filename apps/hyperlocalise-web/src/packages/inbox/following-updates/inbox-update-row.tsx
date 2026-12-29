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
import {
  ArrowUUpLeftIcon,
  BriefcaseIcon,
  CalendarBlankIcon,
  ChatTextIcon,
  CoinsIcon,
  CreditCardIcon,
  FlagIcon,
  PlayIcon,
  UserCheckIcon,
  UserIcon,
  UsersIcon,
  WarningIcon,
  WebhooksLogoIcon,
  XCircleIcon,
  type Icon,
} from "@phosphor-icons/react";
import {
  CancelledIcon,
  DoneIcon,
  FailedIcon,
  NeedsReviewIcon,
  OverdueIcon,
  QueriesIcon,
  SyncIcon,
  UrgentIcon,
} from "@/components/ui/app-icons";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IconTile, type IconTileTone } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { ListItem } from "@/components/ui/list";
import { RelativeTime } from "@/components/ui/relative-time";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Text } from "@/components/ui/typography";
import { LanguageList } from "@/components/ui/language";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { stripMarkdown } from "@/lib/markdown/strip-markdown";
import { isService, serviceName } from "@/packages/projects/tracking-syncs/content-source";
import { formatDayAndTime } from "@/lib/time-zone/format-timestamp";

import {
  isStringComment,
  type InboxNotification,
  type InboxUpdate,
  type InboxUpdateKind,
} from "./inbox-updates";
import { inboxBellMessages as messages } from "./inbox-bell.messages";
import { formatPlanRequest } from "./plan-request.messages";
import { UnreadDot } from "./unread-dot";

/** Members have the Inbox page. Vendors have only this panel, and open their tasks from it. */
export type InboxAudience = "member" | "vendor";

type KindLook = { label: MessageDescriptor; icon: Icon; tone: IconTileTone };

/**
 * How each kind of update looks: the icons and colours of the Inbox page. Red and amber are for work
 * that is late or waits for the reader. A cancelled task asks nothing of a vendor, so it is grey.
 */
const KINDS: Record<InboxUpdateKind, KindLook> = {
  overdue: { label: messages.overdue, icon: OverdueIcon, tone: "destructive" },
  sentBack: { label: messages.sentBack, icon: ArrowUUpLeftIcon, tone: "warning" },
  sourceChanged: { label: messages.sourceChanged, icon: NeedsReviewIcon, tone: "warning" },
  late: { label: messages.overdue, icon: OverdueIcon, tone: "destructive" },
  failed: { label: messages.failed, icon: FailedIcon, tone: "destructive" },
  runFailed: { label: messages.runFailed, icon: FailedIcon, tone: "destructive" },
  guidelineSourceFailed: {
    label: messages.guidelineSourceFailed,
    icon: FailedIcon,
    tone: "destructive",
  },
  projectDueSoon: { label: messages.projectDueSoon, icon: CalendarBlankIcon, tone: "warning" },
  projectOverdue: { label: messages.projectOverdue, icon: OverdueIcon, tone: "destructive" },
  aiCreditLow: { label: messages.aiCreditLow, icon: CoinsIcon, tone: "warning" },
  aiCreditUsedUp: { label: messages.aiCreditUsedUp, icon: CoinsIcon, tone: "destructive" },
  autoTopupFailed: { label: messages.autoTopupFailed, icon: CoinsIcon, tone: "destructive" },
  planRequested: { label: messages.planRequested, icon: CreditCardIcon, tone: "warning" },
  webhookStopped: { label: messages.webhookStopped, icon: WebhooksLogoIcon, tone: "destructive" },
  contentSyncFailed: { label: messages.contentSyncFailed, icon: SyncIcon, tone: "destructive" },
  restarted: { label: messages.restarted, icon: PlayIcon, tone: "subtle" },
  dueSoon: { label: messages.dueSoon, icon: CalendarBlankIcon, tone: "warning" },
  dueLater: { label: messages.dueRemoved, icon: CalendarBlankIcon, tone: "subtle" },
  dueChanged: { label: messages.dueRemoved, icon: CalendarBlankIcon, tone: "info" },
  urgent: { label: messages.taskUrgent, icon: UrgentIcon, tone: "warning" },
  answered: { label: messages.queryAnswered, icon: QueriesIcon, tone: "success" },
  assigned: { label: messages.assigned, icon: BriefcaseIcon, tone: "info" },
  claimed: { label: messages.claimed, icon: BriefcaseIcon, tone: "info" },
  readyForReview: { label: messages.readyForReview, icon: NeedsReviewIcon, tone: "warning" },
  opened: { label: messages.opened, icon: PlayIcon, tone: "info" },
  available: { label: messages.available, icon: UsersIcon, tone: "category-2" },
  changedSince: { label: messages.changedSince, icon: DoneIcon, tone: "subtle" },
  done: { label: messages.done, icon: DoneIcon, tone: "success" },
  cancelled: { label: messages.cancelled, icon: CancelledIcon, tone: "subtle" },
  unclaimed: { label: messages.unclaimed, icon: WarningIcon, tone: "warning" },
  declined: { label: messages.declined, icon: WarningIcon, tone: "warning" },
  mentioned: { label: messages.mentioned, icon: ChatTextIcon, tone: "info" },
  commented: { label: messages.commented, icon: ChatTextIcon, tone: "subtle" },
  commentsResolved: { label: messages.commentsResolved, icon: DoneIcon, tone: "success" },
  queryAssigned: { label: messages.queryAssigned, icon: UserIcon, tone: "info" },
  statusChanged: { label: messages.statusChanged, icon: FlagIcon, tone: "warning" },
  assigneeChanged: { label: messages.assigneeChanged, icon: UsersIcon, tone: "category-2" },
  sourceMistake: { label: messages.sourceMistake, icon: WarningIcon, tone: "warning" },
  qaErrors: { label: messages.qaErrors, icon: WarningIcon, tone: "warning" },
  qaFailed: { label: messages.qaFailed, icon: WarningIcon, tone: "destructive" },
  termApproved: { label: messages.termApproved, icon: DoneIcon, tone: "success" },
  termRejected: { label: messages.termRejected, icon: XCircleIcon, tone: "destructive" },
  termsWaiting: { label: messages.termsWaiting, icon: NeedsReviewIcon, tone: "warning" },
  approvalWaiting: { label: messages.approvalWaiting, icon: UserCheckIcon, tone: "info" },
  approved: { label: messages.approved, icon: DoneIcon, tone: "success" },
  rejected: { label: messages.rejected, icon: XCircleIcon, tone: "destructive" },
  changesRequested: { label: messages.changesRequested, icon: ArrowUUpLeftIcon, tone: "warning" },
  approvalExpired: { label: messages.approvalExpired, icon: OverdueIcon, tone: "subtle" },
  approvalCancelled: { label: messages.approvalCancelled, icon: CancelledIcon, tone: "subtle" },
};

/** To a team a cancelled task is news: what comes after it keeps waiting. */
const CANCELLED_FOR_MEMBERS: KindLook = {
  label: messages.cancelledMember,
  icon: CancelledIcon,
  tone: "destructive",
};

function kindLook(kind: InboxUpdateKind, audience: InboxAudience): KindLook {
  return kind === "cancelled" && audience === "member" ? CANCELLED_FOR_MEMBERS : KINDS[kind];
}

/** Updates that are about what someone did, so they show who. */
const BY_SOMEONE: Partial<
  Record<InboxUpdateKind, { label: MessageDescriptor; intent: SemanticIntent }>
> = {
  late: { label: messages.lateWith, intent: "destructive" },
  sentBack: { label: messages.sentBackBy, intent: "warning" },
  answered: { label: messages.answeredBy, intent: "success" },
  assigned: { label: messages.assignedBy, intent: "info" },
  declined: { label: messages.declinedBy, intent: "warning" },
  mentioned: { label: messages.mentionedBy, intent: "info" },
  commented: { label: messages.commentedBy, intent: "neutral" },
  commentsResolved: { label: messages.commentsResolvedBy, intent: "success" },
  queryAssigned: { label: messages.queryAssignedBy, intent: "info" },
  statusChanged: { label: messages.statusChangedBy, intent: "warning" },
  assigneeChanged: { label: messages.assigneeChangedBy, intent: "neutral" },
  sourceMistake: { label: messages.sourceMistakeBy, intent: "warning" },
  planRequested: { label: messages.planRequested, intent: "warning" },
};

/** What the button says, where it does not open a task or a string. */
const ACTIONS: Partial<Record<InboxUpdateKind, MessageDescriptor>> = {
  sentBack: messages.fix,
  runFailed: messages.openRun,
  guidelineSourceFailed: messages.openGuideline,
  termsWaiting: messages.reviewTerms,
  projectDueSoon: messages.openProject,
  projectOverdue: messages.openProject,
  aiCreditLow: messages.openBilling,
  aiCreditUsedUp: messages.openBilling,
  autoTopupFailed: messages.openBilling,
  planRequested: messages.changePlan,
  webhookStopped: messages.openWebhooks,
  contentSyncFailed: messages.openSync,
};

const DUE_KINDS: ReadonlySet<InboxUpdateKind> = new Set(["overdue", "dueSoon", "dueLater"]);
/** Updates that say how much time is left, or how late something is. */
const COUNTS_DOWN: ReadonlySet<InboxUpdateKind> = new Set([
  ...DUE_KINDS,
  "projectDueSoon",
  "projectOverdue",
]);

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const SHOWN_LANGUAGES = 2;

/** "45 minutes", "6 hours" or "3 days". */
function formatDuration(ms: number, intl: IntlShape) {
  const abs = Math.abs(ms);
  const [unit, size] =
    abs < HOUR_MS
      ? (["minute", MINUTE_MS] as const)
      : abs < DAY_MS
        ? (["hour", HOUR_MS] as const)
        : (["day", DAY_MS] as const);
  return intl.formatNumber(Math.max(1, Math.floor(abs / size)), {
    style: "unit",
    unit,
    unitDisplay: "long",
  });
}

function formatDue(dueAt: string, now: number, intl: IntlShape) {
  const left = Date.parse(dueAt) - now;
  return intl.formatMessage(left < 0 ? messages.overdueBy : messages.dueIn, {
    duration: formatDuration(left, intl),
  });
}

/** "Now due Dec 25, 5:00 PM, was Dec 27, 5:00 PM". */
export function formatNewDueDate(
  dueAt: string,
  previousDueAt: string | null | undefined,
  intl: IntlShape,
) {
  const format = (value: string) => formatDayAndTime(value, intl);
  return previousDueAt && Date.parse(previousDueAt) !== Date.parse(dueAt)
    ? intl.formatMessage(messages.nowDueWas, {
        dueAt: format(dueAt),
        previousDueAt: format(previousDueAt),
      })
    : intl.formatMessage(messages.nowDue, { dueAt: format(dueAt) });
}

/** "This task is urgent", or which of its files are. */
export function formatUrgent(
  { urgent, urgentFiles = [] }: Pick<InboxNotification["payload"], "urgent" | "urgentFiles">,
  intl: IntlShape,
) {
  return urgent || urgentFiles.length === 0
    ? intl.formatMessage(messages.taskUrgent)
    : intl.formatMessage(messages.filesUrgent, {
        count: urgentFiles.length,
        file: urgentFiles[0]!.path,
      });
}

/** "The latest Contentful sync failed". A service without a known name goes unnamed. */
export function formatSyncFailed(
  { syncProvider }: Pick<InboxNotification["payload"], "syncProvider">,
  intl: IntlShape,
) {
  return syncProvider && isService(syncProvider)
    ? intl.formatMessage(messages.serviceSyncFailed, { service: serviceName(syncProvider) })
    : intl.formatMessage(messages.contentSyncFailed);
}

/** "Lena Fischer asks for more seats". */
export function formatPlanRequested(
  notification: {
    actor?: InboxNotification["actor"];
    payload: { planFeatureId?: string };
  },
  intl: IntlShape,
) {
  return formatPlanRequest(intl, {
    name: namedActor(notification)?.displayName ?? intl.formatMessage(messages.someone),
    featureId: notification.payload.planFeatureId,
  });
}

/** Whoever acted, when they have a name. go-svc names a person without one by their id. */
function namedActor(notification: { actor?: InboxNotification["actor"] }) {
  const { actor } = notification;
  return actor && actor.displayName !== actor.userId ? actor : null;
}

/** Who did it with what they did, or only what happened. */
function UpdateMedia({ update, audience }: { update: InboxUpdate; audience: InboxAudience }) {
  const { icon: KindIcon, tone } = kindLook(update.kind, audience);
  const bySomeone = BY_SOMEONE[update.kind];
  const actor = bySomeone ? namedActor(update.notification) : null;
  if (!bySomeone || !actor) {
    return (
      <IconTile tone={tone} shape="circle">
        <KindIcon className="size-4" />
      </IconTile>
    );
  }
  const badge = (
    <AvatarBadge intent={bySomeone.intent}>
      <KindIcon weight="bold" />
    </AvatarBadge>
  );
  if (actor.kind === "agent") {
    return (
      <Avatar aria-hidden>
        {actor.avatarUrl ? <AvatarImage src={actor.avatarUrl} alt="" /> : null}
        <AvatarFallback>
          <UnicornIcon className="size-4" />
        </AvatarFallback>
        {badge}
      </Avatar>
    );
  }
  return (
    <PersonAvatar
      userId={actor.userId}
      name={actor.displayName}
      avatarUrl={actor.avatarUrl}
      size="default"
      badge={badge}
    />
  );
}

/** Its title is then the string or the query, not the task. */
function isAboutString(notification: InboxNotification) {
  const { type } = notification;
  return type === "sent_back" || type === "query_answered" || isStringComment(notification);
}

/** What someone wrote, in one line without Markdown. */
function writtenText({ payload }: InboxNotification) {
  const text = payload.commentExcerpt || payload.declineReason;
  return text ? stripMarkdown(text) || text : null;
}

/** What happened, then the task or its languages. */
function UpdateStatus({
  update,
  audience,
  now,
}: {
  update: InboxUpdate;
  audience: InboxAudience;
  now: number;
}) {
  const intl = useIntl();
  const { kind, notification, dueAt } = update;
  const { payload } = notification;
  const actor = namedActor(notification);
  const bySomeone = BY_SOMEONE[kind];
  const status =
    kind === "dueChanged" && dueAt
      ? formatNewDueDate(dueAt, payload.previousDueAt, intl)
      : kind === "urgent"
        ? formatUrgent(payload, intl)
        : kind === "contentSyncFailed"
          ? formatSyncFailed(payload, intl)
          : kind === "planRequested"
            ? formatPlanRequested(notification, intl)
            : DUE_KINDS.has(kind) && dueAt
              ? formatDue(dueAt, now, intl)
              : bySomeone && actor
                ? intl.formatMessage(bySomeone.label, {
                    name: actor.displayName,
                    duration: dueAt ? formatDuration(Date.parse(dueAt) - now, intl) : "",
                  })
                : intl.formatMessage(kindLook(kind, audience).label, {
                    duration: dueAt ? formatDuration(Date.parse(dueAt) - now, intl) : "",
                    count:
                      payload.errorsChange ??
                      payload.stringCount ??
                      payload.proposalCount ??
                      payload.openJobCount ??
                      (kind === "qaErrors" ? 0 : 1),
                  });
  const isLate = kind === "overdue" || kind === "late" || kind === "projectOverdue";
  const locales = notification.task?.targetLocales ?? payload.targetLocales ?? [];
  const about = isAboutString(notification)
    ? notification.task?.title
    : payload.glossaryName ||
      (locales.length > 0 ? <LanguageList locales={locales} limit={SHOWN_LANGUAGES} /> : null);

  return (
    <Text size="xsmall" tone="subtle" breakBehavior="anywhere" lineClamp={3}>
      <Text
        tagName="span"
        size="xsmall"
        weight={isLate ? "medium" : undefined}
        tone={isLate ? "critical" : update.unread ? "content" : undefined}
      >
        {status}
      </Text>
      {about ? <> · {about}</> : null}
    </Text>
  );
}

export type InboxUpdateLinkProps = {
  children: ReactNode;
  className: string;
  onClick: (event: MouseEvent) => void;
};

/** One update. Its title is a link that covers the row, and the button shows where the link leads. */
export function InboxUpdateRow({
  update,
  audience,
  now,
  renderLink,
  actionLink,
  onRead,
  onOpen,
}: {
  update: InboxUpdate;
  audience: InboxAudience;
  /** The moment to count due dates from. */
  now: number;
  /** The link of the title, which covers the row. Null when the reader has no page to open. */
  renderLink: ((props: InboxUpdateLinkProps) => ReactElement) | null;
  /** The link behind the button, such as to the string that waits for its fix. */
  actionLink: ReactElement | null;
  onRead: () => void;
  onOpen: (event: MouseEvent) => void;
}) {
  const { kind, notification, unread } = update;
  const { payload, type, task } = notification;
  const aboutString = isAboutString(notification);
  const written = writtenText(notification);
  const name = (aboutString ? null : task?.title) || payload.issueTitle.trim();
  // On its own in a `bdi`: a query can be in a language that reads the other way.
  const title = name ? <bdi>{name}</bdi> : <FormattedMessage {...messages.untitled} />;
  const action =
    ACTIONS[kind] ??
    (aboutString || kind === "sourceChanged" ? messages.openString : messages.openTask);

  return (
    <ListItem>
      <Box display="flex" alignY="start" spacing="1u">
        <UnreadDot unread={unread} onRead={onRead} />
        <UpdateMedia update={update} audience={audience} />
        <Box
          display="flex"
          flexDirection="column"
          flexSize="fill"
          minWidth="0"
          spacing="0.25u"
          paddingStart="0.5u"
        >
          <Text
            size="small"
            weight={unread ? "medium" : undefined}
            breakBehavior="anywhere"
            // The end of a file or key name is what tells two of them apart, so only a query is cut.
            lineClamp={type === "query_answered" ? 3 : undefined}
          >
            {renderLink
              ? renderLink({
                  className:
                    "outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset",
                  onClick: onOpen,
                  children: title,
                })
              : title}
          </Text>
          <UpdateStatus update={update} audience={audience} now={now} />
          {written ? (
            <Text size="small" lineClamp={3} breakBehavior="anywhere">
              <bdi>{written}</bdi>
            </Text>
          ) : null}
        </Box>
        <Box
          display="flex"
          flexDirection="column"
          flexSize="fixed"
          alignY="end"
          spacing="0.5u"
          position="relative"
        >
          {/* For the pointer. Behind the title, keyboards and screen readers find the same. */}
          {actionLink ? (
            <Button
              variant={kind === "sentBack" ? "secondary" : "outline"}
              size="compact"
              tabIndex={-1}
              aria-hidden
              render={actionLink}
              onClick={onOpen}
            >
              <FormattedMessage {...action} />
            </Button>
          ) : null}
          {/* Next to "Due in 3 hours" the age of the update would read as the time left. */}
          {COUNTS_DOWN.has(kind) ? null : (
            <Text size="xsmall" tone="subtle">
              <RelativeTime value={notification.createdAt} format="compact" showTooltip={false} />
            </Text>
          )}
        </Box>
      </Box>
    </ListItem>
  );
}
