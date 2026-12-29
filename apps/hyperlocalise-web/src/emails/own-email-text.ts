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
import type { IntlShape } from "@formatjs/intl";

import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";
import {
  fillEmailText,
  type EmailVariable,
  type NotificationEmailText,
} from "@/lib/notifications/notification-email-texts";
import { NOTIFICATION_TYPE_GROUPS } from "@/lib/notifications/notification-choices";

import { emailSubjectLabel, oneLineTitle, type EmailCopy } from "./issue-inbox-notifications-copy";
import type {
  EmailNotificationItem,
  EmailNotificationSubjectKind,
} from "./issue-inbox-notifications-email";

/** The notification with the workspace's own words, filled in for its reader. */
export function withOwnText(
  item: EmailNotificationItem,
  {
    text,
    copy,
    recipient,
    project,
    workspace,
  }: {
    text: NotificationEmailText | null;
    copy: EmailCopy;
    recipient: string;
    project: string | null;
    workspace: string;
  },
): EmailNotificationItem {
  if (!text) return item;
  const values: Record<EmailVariable, string> = {
    recipient,
    title: item.issueTitle,
    actor: item.actorName,
    // Only work without a project falls back to the workspace it is in.
    project: project ?? workspace,
    words: copy.words(item),
    due: copy.due(item),
    workspace,
  };
  const short = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, oneLineTitle(value)]),
  );
  return {
    ...item,
    ownText: {
      subject: fillEmailText(text.subject, short).replaceAll(/\s+/g, " ").trim() || null,
      message: fillEmailText(text.message, values).trim() || null,
    },
  };
}

function sampleKind(type: IssueNotificationType): EmailNotificationSubjectKind {
  if (type === "approval_requested" || type === "approval_due_soon") return "approval";
  if (type === "guideline_source_failed") return "guideline";
  switch (NOTIFICATION_TYPE_GROUPS[type]) {
    case "mentions":
      return "string";
    case "queries":
      return "issue";
    case "qa":
      return "qa";
    case "glossaries":
      return "glossary";
    case "projects":
      return "project";
    default:
      return "job";
  }
}

const SAMPLE_ACTOR = { actorName: "Alex Kim", actorInitials: "AK" };
const HOUR_MS = 60 * 60 * 1000;

/** Two made-up notifications of a type, to show what its email looks like. */
export function sampleNotifications(
  type: IssueNotificationType,
  intl: IntlShape,
  { actionHref, now }: { actionHref: string; now: Date },
): [EmailNotificationItem, EmailNotificationItem] {
  const kind = sampleKind(type);
  const hour = Math.floor(now.getTime() / HOUR_MS);
  const dueIn = (hours: number) => new Date((hour + hours) * HOUR_MS).toISOString();
  const hasExcerpt = [
    "comment",
    "comment_resolved",
    "mentioned",
    "sent_back",
    "query_answered",
    "job_declined",
  ].includes(type);
  const item = (id: string, issueTitle: string, wordCount: number, days: number) => ({
    id,
    type,
    subjectKind: kind,
    issueId: null,
    issueTitle,
    issueLabel: emailSubjectLabel(intl, kind === "issue" ? "query" : kind),
    ...SAMPLE_ACTOR,
    actionHref,
    excerpt: hasExcerpt
      ? intl.formatMessage({
          defaultMessage: "The second sentence is too long for the button.",
          id: "jYYqVKQYmx",
          description: "Made-up comment in the preview of a notification email",
        })
      : null,
    errorsChange: 3,
    stringCount: 3,
    proposalCount: 3,
    openJobCount: 3,
    planFeatureId: "seats",
    autoTopupFailure: "payment_failed",
    wordCount,
    dueAt: dueIn(days * 24),
    previousDueAt: dueIn((days - 1) * 24),
  });
  return [
    item(
      "sample-1",
      intl.formatMessage({
        defaultMessage: "Checkout page",
        id: "dKWK691xHI",
        description: "Made-up name of a job or project in the preview of a notification email",
      }),
      1240,
      3,
    ),
    item(
      "sample-2",
      intl.formatMessage({
        defaultMessage: "Help center",
        id: "hp34zJ3dwU",
        description: "Made-up name of a job or project in the preview of a notification email",
      }),
      560,
      5,
    ),
  ];
}

export function sampleProjectName(intl: IntlShape): string {
  return intl.formatMessage({
    defaultMessage: "Online shop",
    id: "RoNkn1s2TE",
    description: "Made-up name of a project in the preview of a notification email",
  });
}
