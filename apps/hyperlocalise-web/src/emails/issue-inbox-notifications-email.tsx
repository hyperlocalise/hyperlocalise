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
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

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
  excerpt?: string | null;
  errorsChange?: number | null;
  /** How many strings changed source text puts back in review. */
  stringCount?: number | null;
  /** Glossary terms that wait for the reader's review. */
  proposalCount?: number | null;
  /** Jobs that are not done yet in a project with a due date. */
  openJobCount?: number | null;
  dueAt?: string | null;
  previousDueAt?: string | null;
  /** `job_marked_urgent`: its urgent files, when only those are urgent. */
  urgentFiles?: string[];
};

export type IssueInboxNotificationsEmailProps = {
  unreadCount: number;
  notifications: EmailNotificationItem[];
  inboxUrl: string;
  /** What the button to `inboxUrl` says, for people who have another page in place of the Inbox. */
  inboxLabel?: string;
  unsubscribeUrl: string;
  brandLogoUrl: string;
};

const DEFAULT_INBOX_LABEL = "Open your Inbox";

const PAGE_BG = "#F7F7F7";
const CARD_BG = "#FFFFFF";
const TEXT = "#000000";
const MUTED = "#6B7280";
const LINK = "#2563EB";
const EXCERPT_BG = "#F4F4F5";
const DIVIDER = "#E5E7EB";
const PRIMARY = "#006BFF";
const AVATAR_BG = "#F0A070";

function unreadHeading(count: number): string {
  if (count === 1) {
    return "You have 1 unread notification on Hyperlocalise.";
  }
  return `You have ${count} unread notifications on Hyperlocalise.`;
}

export function issueInboxNotificationsSubject(count: number): string {
  return unreadHeading(count);
}

export function actionVerb(type: IssueNotificationType): string {
  switch (type) {
    case "comment":
      return "commented on";
    case "mentioned":
      return "mentioned you in";
    case "assigned":
      return "assigned the issue to you";
    case "assignee_changed":
      return "changed the assignee on";
    case "source_mistake_raised":
      return "raised a source mistake:";
    case "status_changed":
      return "changed the status of";
    case "qa_errors_increased":
      return "found new QA errors in";
    case "qa_scan_failed":
      return "could not finish a QA scan of";
    case "job_assigned":
      return "assigned you the task";
    case "job_ready_for_review":
      return "sent you the task for review";
    case "job_opened":
      return "is open:";
    case "job_available":
      return "can be claimed:";
    case "job_unclaimed":
      return "is still unclaimed:";
    case "job_declined":
      return "was declined:";
    case "job_completed":
      return "is done:";
    case "job_cancelled":
      return "was cancelled:";
    case "job_due_soon":
      return "is due soon:";
    case "job_overdue":
      return "is overdue:";
    case "job_due_changed":
      return "has a new due date:";
    case "job_marked_urgent":
      return "is urgent:";
    case "job_late":
      return "is late with the task";
    case "job_failed":
      return "failed:";
    case "guideline_source_failed":
      return "can't be read any more:";
    case "sent_back":
      return "sent you back";
    case "source_changed":
      return "changed the source text of";
    case "query_answered":
      return "answered your query";
    case "glossary_proposal_approved":
      return "approved the term you proposed:";
    case "glossary_proposal_rejected":
      return "rejected the term you proposed:";
    case "glossary_proposals_waiting":
      return "proposed terms in";
    case "approval_requested":
      return "waits for your approval:";
    case "approval_due_soon":
      return "still waits for your approval:";
    case "run_failed":
      return "failed:";
    case "project_due_soon":
      return "is due soon:";
    case "project_overdue":
      return "is overdue:";
    case "ai_credit_low":
      return "is running low:";
    case "ai_credit_used_up":
      return "is used up:";
    case "webhook_stopped":
      return "was switched off:";
    case "content_sync_failed":
      return "failed:";
    default:
      return assertNever(type);
  }
}

function isQaNotification(item: EmailNotificationItem): boolean {
  return item.type === "qa_errors_increased" || item.type === "qa_scan_failed";
}

function isJobNotification(item: EmailNotificationItem): boolean {
  return (
    item.type === "job_assigned" ||
    item.type === "job_ready_for_review" ||
    item.type === "job_opened" ||
    item.type === "job_available" ||
    item.type === "job_unclaimed" ||
    item.type === "job_declined" ||
    item.type === "job_completed" ||
    item.type === "job_cancelled" ||
    item.type === "job_due_soon" ||
    item.type === "job_overdue" ||
    item.type === "job_due_changed" ||
    item.type === "job_marked_urgent" ||
    item.type === "job_late" ||
    item.type === "job_failed"
  );
}

function isApprovalNotification(item: EmailNotificationItem): boolean {
  return item.type === "approval_requested" || item.type === "approval_due_soon";
}

/** The words after the verb, or nothing where the verb already says what it is about. */
function subjectPhrase(item: EmailNotificationItem): string {
  if (item.type === "query_answered") {
    return "";
  }
  return ` ${subjectNoun(item)}`;
}

function subjectNoun(item: EmailNotificationItem): string {
  if (item.subjectKind === "glossary") {
    return item.issueTitle;
  }
  // For someone who reaches a string only through their task, news about it is about that task.
  const aboutTaskString =
    item.type === "sent_back" ||
    (item.subjectKind === "job" && (item.type === "comment" || item.type === "mentioned"));
  return item.subjectKind === "string" || aboutTaskString ? "the string" : "the issue";
}

/** Dates in UTC: the email does not know its reader's time zone. */
function emailDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(new Date(value));
}

function dueDateChangeSummary({ dueAt, previousDueAt }: EmailNotificationItem): string {
  if (!dueAt) {
    return "This task no longer has a due date.";
  }
  return previousDueAt
    ? `This task is now due ${emailDate(dueAt)}. It was due ${emailDate(previousDueAt)}.`
    : `This task is now due ${emailDate(dueAt)}.`;
}

function urgentSummary({ urgentFiles = [] }: EmailNotificationItem): string {
  const [file, ...others] = urgentFiles;
  if (!file) {
    return "This task is now urgent. Please do it first.";
  }
  return others.length === 0
    ? `${file} in this task is now urgent. Please do it first.`
    : `${urgentFiles.length} files in this task are urgent. Please do them first.`;
}

export function jobNotificationSummary(item: EmailNotificationItem): string {
  switch (item.type) {
    case "job_assigned":
      return "You have a new task.";
    case "job_ready_for_review":
      return "A task is ready for your review.";
    case "job_opened":
      return "The task before this one is done. You can start now.";
    case "job_available":
      return "You can claim this task. The first to claim it does it.";
    case "job_unclaimed":
      return "Nobody has claimed this task yet. Give it to someone, or remind the people who can claim it.";
    case "job_declined":
      return item.excerpt
        ? `${item.actorName} declined this task: ${item.excerpt}`
        : `${item.actorName} declined this task. Give it to someone else.`;
    case "job_completed":
      return "This task is marked done.";
    case "job_cancelled":
      return "This task was cancelled. Tasks that come after it keep waiting until they are cancelled too, or this task is deleted.";
    case "job_due_soon":
      return "This task is due within a day.";
    case "job_overdue":
      return "This task is past its due date.";
    case "job_due_changed":
      return dueDateChangeSummary(item);
    case "job_marked_urgent":
      return urgentSummary(item);
    case "job_late":
      return `${item.actorName} has not finished this task, and it is past its due date.`;
    case "job_failed":
      return "This job failed. Open it to see why and try again.";
    default:
      return actionVerb(item.type);
  }
}

/** The prompt stays out of the email: it is stored encrypted, and read only in the Inbox. */
export function approvalNotificationSummary({ type, dueAt }: EmailNotificationItem): string {
  const deadline = dueAt ? ` Decide by ${emailDate(dueAt)}, before the request expires.` : "";
  return type === "approval_due_soon"
    ? `This workflow is still waiting for your approval.${deadline}`
    : `This workflow is waiting for your approval.${deadline}`;
}

/** One line for updates that are about their subject, not about who acted. Null for the others. */
function eventSummary(item: EmailNotificationItem): string | null {
  if (isQaNotification(item)) return qaNotificationSummary(item);
  if (isJobNotification(item)) return jobNotificationSummary(item);
  if (item.type === "source_changed") return sourceChangedSummary(item);
  if (isApprovalNotification(item)) return approvalNotificationSummary(item);
  if (item.type === "glossary_proposals_waiting") {
    const count = item.proposalCount ?? 1;
    return count === 1
      ? "1 proposed term waits for your review."
      : `${count} proposed terms wait for your review.`;
  }
  if (item.type === "guideline_source_failed") {
    return "The page this guideline is linked to can't be read any more. The guideline keeps its last text. Open it to see why.";
  }
  if (item.type === "run_failed") {
    return "The latest run failed. Open it to see why. You will not hear of more failures until a run works again.";
  }
  return workspaceSummary(item);
}

function openJobsPhrase({ openJobCount }: EmailNotificationItem): string {
  const count = openJobCount ?? 1;
  return count === 1 ? "1 job is still open" : `${count} jobs are still open`;
}

/** Updates about a whole project or the workspace. Null for the others. */
function workspaceSummary(item: EmailNotificationItem): string | null {
  switch (item.type) {
    case "project_due_soon":
      return `This project is due ${item.dueAt ? emailDate(item.dueAt) : "soon"}, and ${openJobsPhrase(item)}.`;
    case "project_overdue":
      return `This project ${item.dueAt ? `was due ${emailDate(item.dueAt)}` : "is past its due date"}, and ${openJobsPhrase(item)}.`;
    case "ai_credit_low":
      return "Less than 20% of this workspace's AI credit is left for this billing period. Open Billing to see your usage or change your plan.";
    case "ai_credit_used_up":
      return "This workspace has used all of its AI credit, so AI features stop until it renews. Open Billing to change your plan.";
    case "webhook_stopped":
      return "Too many deliveries failed in a row, so this webhook was switched off. Fix the address it sends to, then switch it on again.";
    case "content_sync_failed":
      return "The latest sync failed, so new content does not come in. Open it to see why. You will not hear of more failures until a sync works again.";
    default:
      return null;
  }
}

function sourceChangedSummary({ stringCount }: EmailNotificationItem): string {
  return (stringCount ?? 1) === 1
    ? "The source text of an approved string changed. Its translation needs another look."
    : `The source text of ${stringCount} approved strings changed. Their translations need another look.`;
}

export function qaNotificationSummary(item: EmailNotificationItem): string {
  if (item.type === "qa_scan_failed") {
    return "QA scan failed. Results may be out of date until a scan completes.";
  }
  const change = item.errorsChange ?? 0;
  return change === 1
    ? "1 new QA error since the previous scan"
    : `${change} new QA errors since the previous scan`;
}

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

function NotificationRow({ item }: { item: EmailNotificationItem }) {
  const summary = eventSummary(item);
  if (summary) {
    return (
      <Section style={{ marginBottom: 16 }}>
        <Text style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: TEXT }}>
          <Link href={item.actionHref} style={{ color: LINK, textDecoration: "none" }}>
            {summary}
          </Link>
        </Text>
      </Section>
    );
  }

  const verb = actionVerb(item.type);
  const showIssueLinkSuffix =
    item.type === "assigned" || item.type === "assignee_changed" || item.type === "status_changed";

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
            <span style={{ fontWeight: 600 }}>{item.actorName}</span>{" "}
            <Link href={item.actionHref} style={{ color: LINK, textDecoration: "none" }}>
              {verb}
            </Link>
            {showIssueLinkSuffix ? (
              <>
                {": "}
                <Link href={item.actionHref} style={{ color: LINK, textDecoration: "none" }}>
                  {item.issueLabel} {item.issueTitle}
                </Link>
              </>
            ) : item.subjectKind === "glossary" ? (
              ` ${subjectNoun(item)}`
            ) : (
              `${subjectPhrase(item)}:`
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
  unreadCount,
  notifications,
  inboxUrl,
  inboxLabel = DEFAULT_INBOX_LABEL,
  unsubscribeUrl,
  brandLogoUrl,
}: IssueInboxNotificationsEmailProps) {
  const heading = unreadHeading(unreadCount);
  const groups = groupByIssue(notifications);

  return (
    <Html>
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
              {group.items.map((item) => (
                <NotificationRow key={item.id} item={item} />
              ))}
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
                Unsubscribe
              </Link>
            </Column>
          </Row>
        </Container>
      </Body>
    </Html>
  );
}

export function issueInboxNotificationsPlainText(props: IssueInboxNotificationsEmailProps): string {
  const lines = [unreadHeading(props.unreadCount), ""];

  for (const group of groupByIssue(props.notifications)) {
    lines.push(`${group.issueLabel} ${group.issueTitle}`);
    for (const item of group.items) {
      const summary = eventSummary(item);
      if (summary) {
        lines.push(`- ${summary}`);
        continue;
      }
      const verb = actionVerb(item.type);
      lines.push(`- ${item.actorName} ${verb}${subjectPhrase(item)}`);
      if (item.excerpt) {
        lines.push(`  "${item.excerpt}"`);
      }
    }
    lines.push("");
  }

  lines.push(`${props.inboxLabel ?? DEFAULT_INBOX_LABEL}: ${props.inboxUrl}`);
  lines.push(`Unsubscribe: ${props.unsubscribeUrl}`);
  return lines.join("\n");
}

export default IssueInboxNotificationsEmail;
