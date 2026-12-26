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
import { Children, Fragment, type ReactNode } from "react";
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "react-email";
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";

import {
  createEmailCopy,
  type EmailCopy,
  type EmailReader,
} from "./issue-inbox-notifications-copy";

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
  | "webhook"
  | "contentSync"
  | "uxAudit";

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
  excerpt?: string | null;
  errorsChange?: number | null;
  /** How many strings changed source text puts back in review. */
  stringCount?: number | null;
  /** Glossary terms that wait for the reader's review. */
  proposalCount?: number | null;
  /** Jobs that are not done yet in a project with a due date. */
  openJobCount?: number | null;
  /** `ux_audit_changed`: problems that are new, and that are fixed. */
  newProblemCount?: number | null;
  fixedProblemCount?: number | null;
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
  notifications: EmailNotificationItem[];
  inboxUrl: string;
  /** What the button to `inboxUrl` says. */
  inboxLabel: string;
  /** Whose language and time zone the email is in. English and UTC by default. */
  reader?: EmailReader;
  unsubscribeUrl: string;
  brandLogoUrl: string;
};

const PAGE_BG = "#F7F7F7";
const CARD_BG = "#FFFFFF";
const TEXT = "#000000";
const MUTED = "#6B7280";
const LINK = "#2563EB";
const EXCERPT_BG = "#F4F4F5";
const DIVIDER = "#E5E7EB";
const PRIMARY = "#006BFF";
const AVATAR_BG = "#F0A070";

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
function OwnMessage({ message }: { message: string }) {
  return (
    <Text
      style={{
        margin: "0 0 16px",
        fontSize: 14,
        lineHeight: "20px",
        color: TEXT,
        overflowWrap: "anywhere",
      }}
    >
      {message.split("\n").map((line, index) => (
        // Not `white-space`: Outlook ignores it.
        <Fragment key={index}>
          {index > 0 ? <br /> : null}
          {line}
        </Fragment>
      ))}
    </Text>
  );
}

function Avatar({
  actorAvatarUrl,
  actorInitials,
  actorName,
}: {
  actorAvatarUrl?: string | null;
  actorInitials: string;
  actorName: string;
}) {
  if (actorAvatarUrl) {
    return (
      <Img
        src={actorAvatarUrl}
        width={28}
        height={28}
        alt={actorName}
        style={{
          borderRadius: "999px",
          display: "block",
          objectFit: "cover",
        }}
      />
    );
  }

  return (
    <Section
      style={{
        width: 28,
        height: 28,
        borderRadius: "999px",
        backgroundColor: AVATAR_BG,
        textAlign: "center",
      }}
    >
      <Text
        style={{
          margin: 0,
          color: "#FFFFFF",
          fontSize: 11,
          fontWeight: 600,
          lineHeight: "28px",
        }}
      >
        {actorInitials}
      </Text>
    </Section>
  );
}

function NotificationRow({ item, copy }: { item: EmailNotificationItem; copy: EmailCopy }) {
  const summary = copy.summary(item);
  if (summary) {
    const detail = copy.detail(item);
    return (
      <Section style={{ marginBottom: 16 }}>
        <Text style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: TEXT }}>
          <Link href={item.actionHref} style={{ color: LINK, textDecoration: "none" }}>
            {summary}
          </Link>
        </Text>
        {detail ? (
          <Text style={{ margin: "4px 0 0", fontSize: 14, lineHeight: "20px", color: TEXT }}>
            {detail}
          </Text>
        ) : null}
      </Section>
    );
  }

  return (
    <Section style={{ marginBottom: 16 }}>
      <Row>
        <Column style={{ width: 36, verticalAlign: "top" }}>
          <Avatar
            actorAvatarUrl={item.actorAvatarUrl}
            actorInitials={item.actorInitials}
            actorName={item.actorName}
          />
        </Column>
        <Column style={{ verticalAlign: "top" }}>
          <Text style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: TEXT }}>
            {Children.toArray(
              copy.sentence<ReactNode>(item, {
                name: (words) => <span style={{ fontWeight: 600 }}>{words}</span>,
                link: (words) => (
                  <Link href={item.actionHref} style={{ color: LINK, textDecoration: "none" }}>
                    {words}
                  </Link>
                ),
              }),
            )}
          </Text>
          {item.excerpt ? (
            <Section
              style={{
                marginTop: 8,
                backgroundColor: EXCERPT_BG,
                borderRadius: 6,
                padding: "10px 12px",
              }}
            >
              <Text style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: TEXT }}>
                {item.excerpt}
              </Text>
            </Section>
          ) : null}
        </Column>
      </Row>
    </Section>
  );
}

export function IssueInboxNotificationsEmail({
  notifications,
  inboxUrl,
  inboxLabel,
  reader,
  unsubscribeUrl,
  brandLogoUrl,
}: IssueInboxNotificationsEmailProps) {
  const copy = createEmailCopy(reader);
  const heading = copy.subject(notifications);
  const groups = groupByIssue(notifications);
  const messages = ownMessages(notifications);

  return (
    <Html lang={copy.locale}>
      <Head />
      <Preview>{heading}</Preview>
      <Body
        style={{
          backgroundColor: PAGE_BG,
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          margin: 0,
          padding: "32px 12px",
        }}
      >
        <Container
          style={{
            backgroundColor: CARD_BG,
            borderRadius: 8,
            maxWidth: 560,
            padding: "40px 40px 32px",
          }}
        >
          <Section>
            <Row>
              <Column style={{ width: 28, verticalAlign: "middle" }}>
                <Img
                  src={brandLogoUrl}
                  width={24}
                  height={24}
                  alt="Hyperlocalise"
                  style={{ display: "block" }}
                />
              </Column>
              <Column style={{ verticalAlign: "middle", paddingLeft: 8 }}>
                <Text
                  style={{
                    margin: 0,
                    fontSize: 15,
                    fontWeight: 700,
                    color: TEXT,
                    lineHeight: "24px",
                  }}
                >
                  Hyperlocalise
                </Text>
              </Column>
            </Row>
          </Section>

          <Heading
            as="h1"
            style={{
              margin: "28px 0 24px",
              fontSize: 22,
              fontWeight: 700,
              lineHeight: "30px",
              color: TEXT,
            }}
          >
            {heading}
          </Heading>

          <Hr style={{ borderColor: DIVIDER, margin: "0 0 24px" }} />

          {groups.map((group) => (
            <Section key={group.groupKey} style={{ marginBottom: 8 }}>
              <Text
                style={{
                  margin: "0 0 12px",
                  fontSize: 13,
                  lineHeight: "18px",
                  color: MUTED,
                }}
              >
                {group.issueLabel} {group.issueTitle}
              </Text>
              {group.items.map((item) => {
                const message = messages.get(item.id);
                return (
                  <Fragment key={item.id}>
                    {message ? <OwnMessage message={message} /> : null}
                    <NotificationRow item={item} copy={copy} />
                  </Fragment>
                );
              })}
            </Section>
          ))}

          <Hr style={{ borderColor: DIVIDER, margin: "16px 0 24px" }} />

          <Section style={{ textAlign: "center" }}>
            <Button
              href={inboxUrl}
              style={{
                backgroundColor: PRIMARY,
                borderRadius: 6,
                color: "#FFFFFF",
                display: "inline-block",
                fontSize: 14,
                fontWeight: 600,
                lineHeight: "20px",
                padding: "10px 18px",
                textDecoration: "none",
              }}
            >
              {inboxLabel}
            </Button>
          </Section>
        </Container>

        <Container style={{ maxWidth: 560, padding: "16px 8px 0" }}>
          <Row>
            <Column>
              <Text style={{ margin: 0, fontSize: 12, color: MUTED }}>Hyperlocalise</Text>
            </Column>
            <Column align="right">
              <Link
                href={unsubscribeUrl}
                style={{ color: LINK, fontSize: 12, textDecoration: "none" }}
              >
                {copy.unsubscribe}
              </Link>
            </Column>
          </Row>
        </Container>
      </Body>
    </Html>
  );
}

export function issueInboxNotificationsPlainText(props: IssueInboxNotificationsEmailProps): string {
  const copy = createEmailCopy(props.reader);
  const lines = [copy.subject(props.notifications), ""];
  const messages = ownMessages(props.notifications);

  for (const group of groupByIssue(props.notifications)) {
    lines.push(`${group.issueLabel} ${group.issueTitle}`);
    for (const item of group.items) {
      const message = messages.get(item.id);
      if (message) lines.push(message);
      const summary = copy.summary(item);
      if (summary) {
        lines.push(`- ${summary}`);
        const detail = copy.detail(item);
        if (detail) lines.push(`  ${detail}`);
        continue;
      }
      const words = (parts: string[]) => parts.join("");
      lines.push(`- ${words([copy.sentence(item, { name: words, link: words })].flat())}`);
      if (item.excerpt) {
        lines.push(`  "${item.excerpt}"`);
      }
    }
    lines.push("");
  }

  lines.push(`${props.inboxLabel}: ${props.inboxUrl}`);
  lines.push(`${copy.unsubscribe}: ${props.unsubscribeUrl}`);
  return lines.join("\n");
}

export default IssueInboxNotificationsEmail;
