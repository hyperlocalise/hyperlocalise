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
import type { ReactNode } from "react";
import { Text } from "react-email";

import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";

import {
  createEmailCopy,
  type EmailCopy,
  type EmailReader,
} from "./issue-inbox-notifications-copy";
import { arrangeNotifications, NOTIFICATION_ICONS } from "./notification-looks";
import {
  EmailButton,
  EmailFacts,
  EmailFrame,
  EmailHeading,
  EmailHero,
  EmailLanguage,
  EmailLines,
  EmailLink,
  EmailQuote,
  EmailStatus,
  emailText,
  emailTitle,
  EmailUpdate,
  type EmailFact,
} from "./parts/email-parts";
import { toneOfIcon } from "./parts/email-icons";

export type EmailNotificationSubjectKind =
  | "issue"
  | "qa"
  | "job"
  | "string"
  | "strings"
  | "glossary"
  | "approval"
  | "run"
  | "guideline"
  | "project"
  | "aiCredit"
  | "plan"
  | "webhook"
  | "contentSync";

export type EmailNotificationItem = {
  id: string;
  type: IssueNotificationType;
  /** What the notification is about. Defaults to an issue, or QA when there is no issue. */
  subjectKind?: EmailNotificationSubjectKind;
  /** Notifications with the same key are listed under one heading. */
  groupKey?: string;
  /** Null for QA alerts, which belong to a project rather than an issue. */
  issueId: string | null;
  issueTitle: string;
  issueLabel: string;
  actorName: string;
  actorAvatarUrl?: string | null;
  actorInitials: string;
  actionHref: string;
  /** The project it belongs to. Null for what belongs to the workspace. */
  projectName?: string | null;
  /** The languages of the job or string. */
  targetLocales?: string[];
  excerpt?: string | null;
  errorsChange?: number | null;
  /** How many strings changed source text puts back in review. */
  stringCount?: number | null;
  /** Glossary terms that wait for the reader's review. */
  proposalCount?: number | null;
  /** Jobs that are not done yet in a project with a due date. */
  openJobCount?: number | null;
  /** `plan_change_requested`: what is asked for. */
  planFeatureId?: string | null;
  /** Source words of a task that is new to the reader. */
  wordCount?: number | null;
  dueAt?: string | null;
  previousDueAt?: string | null;
  /** `job_marked_urgent`: its urgent files, when only those are urgent. */
  urgentFiles?: string[];
  /** The workspace's own words for this email, filled in. Null for what it left as ours. */
  ownText?: { subject: string | null; message: string | null };
};

export type IssueInboxNotificationsEmailProps = {
  /** From old to new. */
  notifications: EmailNotificationItem[];
  workspaceName: string;
  inboxUrl: string;
  /** What the button to `inboxUrl` says. */
  inboxLabel: string;
  /** Whose language and time zone the email is in. English and UTC by default. */
  reader?: EmailReader;
  /** This is the email that comes once a day. */
  daily?: boolean;
  unsubscribeUrl: string;
  /** Where the pictures are: the app's address and `EMAIL_IMAGES_PATH`. */
  imagesUrl: string;
  /** When the email is written. */
  now?: Date;
};

/** How many languages are named before "14 more". */
const SHOWN_LANGUAGES = 4;
const SHOWN_LANGUAGES_IN_LIST = 2;
/** Gmail cuts off an email over 102 KB. The Inbox has the rest. */
const SHOWN_UPDATES = 30;

function groupByIssue(notifications: EmailNotificationItem[]): Array<{
  groupKey: string;
  issueLabel: string;
  issueTitle: string;
  items: EmailNotificationItem[];
}> {
  const groups: Array<{
    groupKey: string;
    issueLabel: string;
    issueTitle: string;
    items: EmailNotificationItem[];
  }> = [];

  for (const notification of notifications) {
    const groupKey = notification.groupKey ?? notification.issueId ?? `qa:${notification.id}`;
    const last = groups[groups.length - 1];
    if (last && last.groupKey === groupKey) {
      last.items.push(notification);
      continue;
    }
    groups.push({
      groupKey,
      issueLabel: notification.issueLabel,
      issueTitle: notification.issueTitle,
      items: [notification],
    });
  }

  return groups;
}

/**
 * The workspace's own messages, by notification. Several updates with the same message, such as
 * "Read the brief first", say it once.
 */
function ownMessages(notifications: EmailNotificationItem[]): Map<string, string> {
  const messages = new Map<string, string>();
  const said = new Set<string>();
  for (const { id, ownText } of notifications) {
    if (!ownText?.message || said.has(ownText.message)) continue;
    said.add(ownText.message);
    messages.set(id, ownText.message);
  }
  return messages;
}

/** Words of a manager. Their line breaks stay. */
function OwnMessage({ message, above }: { message: string; above: number }) {
  return (
    <Text
      className="hl-text"
      style={{ ...emailText, marginTop: above, overflowWrap: "anywhere", wordBreak: "break-word" }}
    >
      <EmailLines>{message}</EmailLines>
    </Text>
  );
}

type Look = { copy: EmailCopy; imagesUrl: string; now: Date };

function languagesOf(
  { targetLocales = [] }: EmailNotificationItem,
  { copy, imagesUrl }: Look,
  { limit, showCode }: { limit: number; showCode: boolean },
): ReactNode[] {
  // One more than the limit is shown rather than "1 more".
  const shown = targetLocales.length <= limit + 1 ? targetLocales : targetLocales.slice(0, limit);
  const hidden = targetLocales.length - shown.length;
  return [
    ...shown.map((locale) => (
      <EmailLanguage
        key={locale}
        imagesUrl={imagesUrl}
        locale={locale}
        readerLocale={copy.locale}
        name={copy.language(locale)}
        showCode={showCode}
      />
    )),
    ...(hidden > 0 ? [copy.more(hidden)] : []),
  ];
}

/** Whether its date is when something is due, and not an update that has nothing to do with it. */
const HAS_DUE_DATE: ReadonlySet<IssueNotificationType> = new Set([
  "job_assigned",
  "job_ready_for_review",
  "job_opened",
  "job_available",
  "job_unclaimed",
  "job_due_soon",
  "job_overdue",
  "job_due_changed",
  "job_marked_urgent",
  "job_late",
  "approval_requested",
  "approval_due_soon",
  "project_due_soon",
  "project_overdue",
]);

const FROM_SOMEONE: ReadonlySet<IssueNotificationType> = new Set([
  "job_assigned",
  "job_due_changed",
  "job_marked_urgent",
]);

const COUNTS_OPEN_JOBS: ReadonlySet<IssueNotificationType> = new Set([
  "project_due_soon",
  "project_overdue",
]);

function factsOf(item: EmailNotificationItem, look: Look): EmailFact[] {
  const { copy, now } = look;
  const { facts } = copy;
  const languages = languagesOf(item, look, { limit: SHOWN_LANGUAGES, showCode: true });
  const isAboutProject = item.subjectKind === "project" || item.subjectKind === "qa";
  const all: (EmailFact | null)[] = [
    languages.length > 0
      ? {
          label: facts.languages(item.targetLocales!.length),
          value: languages.map((language, index) => <div key={index}>{language}</div>),
        }
      : null,
    item.projectName && !isAboutProject ? { label: facts.project, value: item.projectName } : null,
    item.wordCount ? { label: facts.words, value: copy.number(item.wordCount) } : null,
    item.openJobCount && COUNTS_OPEN_JOBS.has(item.type)
      ? { label: facts.openJobs, value: copy.number(item.openJobCount) }
      : null,
    item.dueAt && HAS_DUE_DATE.has(item.type)
      ? { label: facts.due, value: copy.nearDate(item.dueAt, now) }
      : null,
    item.previousDueAt && item.type === "job_due_changed"
      ? { label: facts.wasDue, value: copy.nearDate(item.previousDueAt, now) }
      : null,
    FROM_SOMEONE.has(item.type) && !copy.isUnknownActor(item.actorName)
      ? { label: facts.from, value: item.actorName }
      : null,
  ];
  return all.filter((fact) => fact !== null);
}

/** One notification: a card about the thing itself. */
function OneNotification({
  item,
  message,
  look,
}: {
  item: EmailNotificationItem;
  message: string | undefined;
  look: Look;
}) {
  const { copy, imagesUrl } = look;
  return (
    <>
      <EmailHero
        imagesUrl={imagesUrl}
        locale={copy.locale}
        icon={NOTIFICATION_ICONS[item.type]}
        status={copy.status(item)}
        title={item.issueTitle}
        note={copy.note(item)}
      />
      {message ? <OwnMessage message={message} above={16} /> : null}
      {item.excerpt ? (
        <div style={{ marginTop: 16 }}>
          <EmailQuote locale={copy.locale}>{item.excerpt}</EmailQuote>
        </div>
      ) : null}
      <EmailFacts facts={factsOf(item, look)} locale={copy.locale} />
    </>
  );
}

/** Several notifications: what needs the reader first, then the rest. */
function NotificationList({
  heading,
  items,
  messages,
  look,
}: {
  heading: string;
  items: EmailNotificationItem[];
  messages: Map<string, string>;
  look: Look;
}) {
  if (items.length === 0) return null;
  const { copy, imagesUrl } = look;
  const hidden = items.length - SHOWN_UPDATES;
  return (
    <>
      <EmailHeading>{heading}</EmailHeading>
      {items.slice(0, SHOWN_UPDATES).map((item) => {
        const icon = NOTIFICATION_ICONS[item.type];
        const message = messages.get(item.id);
        return (
          <EmailUpdate
            key={item.id}
            imagesUrl={imagesUrl}
            locale={copy.locale}
            icon={icon}
            title={item.issueTitle}
            href={item.actionHref}
            facts={[
              <EmailStatus key="status" tone={toneOfIcon(icon)}>
                {copy.status(item)}
              </EmailStatus>,
              item.dueAt && HAS_DUE_DATE.has(item.type) ? copy.dueOn(item.dueAt) : null,
              ...languagesOf(item, look, { limit: SHOWN_LANGUAGES_IN_LIST, showCode: false }),
              item.wordCount ? copy.words(item) : null,
              item.subjectKind === "project" || item.subjectKind === "qa" ? null : item.projectName,
            ].filter(Boolean)}
          >
            {message ? <OwnMessage message={message} above={8} /> : null}
            {item.excerpt ? <EmailQuote locale={copy.locale}>{item.excerpt}</EmailQuote> : null}
          </EmailUpdate>
        );
      })}
      {hidden > 0 ? (
        <Text className="hl-muted" style={emailText}>
          {copy.more(hidden)}
        </Text>
      ) : null}
    </>
  );
}

export function IssueInboxNotificationsEmail({
  notifications,
  workspaceName,
  inboxUrl,
  inboxLabel,
  reader,
  daily = false,
  unsubscribeUrl,
  imagesUrl,
  now = new Date(),
}: IssueInboxNotificationsEmailProps) {
  const copy = createEmailCopy(reader);
  const heading = copy.subject(notifications, now);
  const messages = ownMessages(notifications);
  const look = { copy, imagesUrl, now };
  const only = notifications.length === 1 ? notifications[0]! : null;
  const { needsYou, other } = arrangeNotifications(notifications, now);
  // What has no page of its own for its reader opens where the button of several does.
  const opensInbox = !only || only.actionHref === inboxUrl;
  const reason = daily ? copy.onceADay : only ? copy.reason(only) : null;

  return (
    <EmailFrame
      imagesUrl={imagesUrl}
      locale={copy.locale}
      preview={heading}
      sender={workspaceName}
      senderNote={copy.onHyperlocalise}
      footer={
        <>
          {reason ? `${reason} ` : null}
          <EmailLink href={unsubscribeUrl}>{copy.changeEmails}</EmailLink>
        </>
      }
    >
      {only ? (
        <OneNotification item={only} message={messages.get(only.id)} look={look} />
      ) : (
        <>
          <h1 className="hl-text" style={emailTitle}>
            {heading}
          </h1>
          <Text className="hl-muted" style={{ ...emailText, marginTop: 4, color: "#4B4E53" }}>
            {copy.today(now)}
          </Text>
          <NotificationList
            heading={copy.needsYou}
            items={needsYou}
            messages={messages}
            look={look}
          />
          <NotificationList heading={copy.other} items={other} messages={messages} look={look} />
        </>
      )}
      <EmailButton href={only && !opensInbox ? only.actionHref : inboxUrl}>
        {only && !opensInbox ? copy.openLabel(only) : inboxLabel}
      </EmailButton>
    </EmailFrame>
  );
}

export function issueInboxNotificationsPlainText(props: IssueInboxNotificationsEmailProps): string {
  const copy = createEmailCopy(props.reader);
  const now = props.now ?? new Date();
  const lines = [copy.subject(props.notifications, now), ""];
  const messages = ownMessages(props.notifications);
  const { needsYou, other } = arrangeNotifications(props.notifications, now);

  for (const group of groupByIssue([...needsYou, ...other])) {
    lines.push(`${group.issueLabel} ${group.issueTitle}`);
    const [{ targetLocales = [], projectName }] = group.items as [EmailNotificationItem];
    const place = [...targetLocales.map(copy.language), projectName].filter(Boolean).join(", ");
    if (place) lines.push(place);
    for (const item of group.items) {
      const message = messages.get(item.id);
      if (message) lines.push(message);
      const summary = copy.summary(item);
      if (summary) {
        lines.push(`- ${summary}`);
        const detail = copy.detail(item);
        if (detail) lines.push(`  ${detail}`);
        lines.push(`  ${item.actionHref}`);
        continue;
      }
      const words = (parts: string[]) => parts.join("");
      lines.push(`- ${words([copy.sentence(item, { name: words, link: words })].flat())}`);
      if (item.excerpt) {
        lines.push(`  "${item.excerpt}"`);
      }
      lines.push(`  ${item.actionHref}`);
    }
    lines.push("");
  }

  lines.push(`${props.inboxLabel}: ${props.inboxUrl}`);
  lines.push(`${copy.changeEmails}: ${props.unsubscribeUrl}`);
  return lines.join("\n");
}

export default IssueInboxNotificationsEmail;
