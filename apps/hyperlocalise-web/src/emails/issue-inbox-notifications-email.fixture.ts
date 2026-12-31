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
import type { EmailNotificationItem } from "./issue-inbox-notifications-email";

export const emailStoryImagesUrl = "/images/email";
export const emailStoryInboxUrl = "https://app.hyperlocalise.com/en/org/acme/inbox";
export const emailStoryUnsubscribeUrl =
  "https://app.hyperlocalise.com/en/org/acme/settings/account#notifications";

const issueA = {
  issueId: "issue_trip_1421",
  issueTitle: "TM - Enhance Messaging feature",
  issueLabel: "TRIP-1421",
};

const issueB = {
  issueId: "issue_trip_1502",
  issueTitle: "Fix glossary import timeout",
  issueLabel: "TRIP-1502",
};

export const commentNotification: EmailNotificationItem = {
  id: "notif_comment_1",
  type: "comment",
  ...issueA,
  actorName: "hans",
  actorInitials: "HB",
  actionHref: `${emailStoryInboxUrl}/notifications/notif_comment_1`,
  excerpt: "Jules PR",
};

export const assignedNotification: EmailNotificationItem = {
  id: "notif_assigned_1",
  type: "assigned",
  ...issueA,
  actorName: "hans",
  actorInitials: "HB",
  actionHref: `${emailStoryInboxUrl}/notifications/notif_assigned_1`,
};

export const mentionNotification: EmailNotificationItem = {
  id: "notif_mention_1",
  type: "mentioned",
  ...issueB,
  actorName: "Mina Chen",
  actorInitials: "MC",
  actionHref: `${emailStoryInboxUrl}/notifications/notif_mention_1`,
  excerpt: "Can you review the Vietnamese strings?",
};

export const statusChangedNotification: EmailNotificationItem = {
  id: "notif_status_1",
  type: "status_changed",
  ...issueB,
  actorName: "Otto Klein",
  actorInitials: "OK",
  actionHref: `${emailStoryInboxUrl}/notifications/notif_status_1`,
};

export const assigneeChangedNotification: EmailNotificationItem = {
  id: "notif_assignee_changed_1",
  type: "assignee_changed",
  ...issueA,
  actorName: "hans",
  actorInitials: "HB",
  actionHref: `${emailStoryInboxUrl}/notifications/notif_assignee_changed_1`,
};

export const queryAnsweredNotification: EmailNotificationItem = {
  id: "notif_query_answered_1",
  type: "query_answered",
  subjectKind: "job",
  groupKey: "query:query_1",
  issueId: null,
  issueLabel: "Query",
  issueTitle: "Is “Save” a verb here, or the name of the plan?",
  actorName: "Mina Chen",
  actorInitials: "MC",
  actionHref: `${emailStoryInboxUrl}/notifications/notif_query_answered_1`,
  excerpt: "It's the verb. The button saves the draft and keeps the page open.",
};

export const newTaskNotification: EmailNotificationItem = {
  id: "notif_new_task_1",
  type: "job_assigned",
  subjectKind: "job",
  groupKey: "job:job_1",
  issueId: null,
  issueLabel: "Job",
  issueTitle: "Proofread the checkout in French",
  projectName: "Online shop",
  targetLocales: ["fr-FR"],
  actorName: "Mina Chen",
  actorInitials: "MC",
  actionHref: `${emailStoryInboxUrl}/notifications/notif_new_task_1`,
  wordCount: 1240,
  dueAt: "2026-12-28T17:00:00Z",
};

export const digestSameIssueNotifications: EmailNotificationItem[] = [
  commentNotification,
  assignedNotification,
];

export const digestMultipleIssuesNotifications: EmailNotificationItem[] = [
  commentNotification,
  assignedNotification,
  mentionNotification,
  statusChangedNotification,
];

export const allTypesNotifications: EmailNotificationItem[] = [
  commentNotification,
  assignedNotification,
  mentionNotification,
  statusChangedNotification,
  assigneeChangedNotification,
];

/** A day of a translator, from old to new. */
export const dailyNotifications: EmailNotificationItem[] = [
  newTaskNotification,
  queryAnsweredNotification,
  {
    ...newTaskNotification,
    id: "notif_sent_back_1",
    type: "sent_back",
    subjectKind: "string",
    groupKey: "string:1",
    issueTitle: "checkout.cta.pay_now",
    wordCount: null,
    dueAt: null,
    excerpt: "The button is 90 px wide. Can you make it shorter?",
  },
  {
    ...newTaskNotification,
    id: "notif_overdue_1",
    type: "job_overdue",
    groupKey: "job:2",
    issueTitle: "Translate the App Store text",
    projectName: "Mobile app",
    targetLocales: ["fr-FR", "ar", "de-DE", "ja-JP", "it-IT"],
    wordCount: 310,
    dueAt: "2026-12-26T16:00:00Z",
  },
];
