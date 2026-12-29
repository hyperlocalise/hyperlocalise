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
import { createConversation } from "@/packages/inbox/following-conversations/conversations.fixture";

import type { InboxIssueNotification } from "./inbox-notification";

const fixedNow = "2026-06-07T12:00:00.000Z";

function iso(offsetMs: number) {
  return new Date(Date.parse(fixedNow) + offsetMs).toISOString();
}

export function createInboxIssueNotification(
  overrides: Partial<InboxIssueNotification> = {},
): InboxIssueNotification {
  return {
    id: "notification_assigned_001",
    organizationId: "org_acme",
    projectId: "project_website",
    issueId: "issue_001",
    priority: null,
    type: "assigned",
    payload: {
      issueTitle: "Source string needs context",
      projectId: "project_website",
    },
    actor: {
      userId: "user_otto",
      displayName: "Otto Klein",
      email: "otto@example.com",
      avatarUrl: null,
    },
    readAt: null,
    createdAt: iso(-900_000),
    ...overrides,
  };
}

export const issueNotificationsFixture: InboxIssueNotification[] = [
  createInboxIssueNotification({ priority: "P0" }),
  createInboxIssueNotification({
    id: "notification_mention_001",
    type: "mentioned",
    payload: {
      issueTitle: "Checkout CTA tone feels off",
      projectId: "project_website",
      commentId: "comment_001",
      commentExcerpt: "Can you review the CTA wording?",
    },
    actor: {
      userId: "user_mina",
      displayName: "Mina Chen",
      email: "mina@example.com",
      avatarUrl: null,
    },
    readAt: null,
    priority: "P1",
    createdAt: iso(-1_200_000),
  }),
  createInboxIssueNotification({
    id: "notification_comment_001",
    type: "comment",
    payload: {
      issueTitle: "Source string needs context",
      projectId: "project_website",
      commentId: "comment_002",
      commentExcerpt: "Added a screenshot from the checkout flow.",
    },
    actor: {
      userId: "user_aiko",
      displayName: "Aiko Tanaka",
      email: "aiko@example.com",
      avatarUrl: null,
    },
    readAt: iso(-600_000),
    priority: null,
    createdAt: iso(-3_600_000),
  }),
  createInboxIssueNotification({
    id: "notification_status_001",
    type: "status_changed",
    payload: {
      issueTitle: "Glossary term mismatch",
      projectId: "project_website",
      previousStatus: "open",
      nextStatus: "in_progress",
    },
    actor: {
      userId: "user_otto",
      displayName: "Otto Klein",
      email: "otto@example.com",
      avatarUrl: null,
    },
    readAt: iso(-3_000_000),
    priority: "P2",
    createdAt: iso(-7_200_000),
  }),
];

/** Offsets from the real clock, so due chips and day sections read the same whenever a story runs. */
function fromNow(offsetMs: number) {
  return new Date(Date.now() + offsetMs).toISOString();
}

const HOUR_MS = 3_600_000;

function createTaskNotification(
  overrides: Partial<InboxIssueNotification> & Pick<InboxIssueNotification, "id" | "type">,
  options: { jobId: string; title: string; locale: string; dueInHours: number },
): InboxIssueNotification {
  return createInboxIssueNotification({
    issueId: null,
    jobId: options.jobId,
    actor: null,
    payload: {
      issueTitle: `${options.title} (${options.locale})`,
      projectId: "project_website",
      jobKind: "translation",
      dueAt: fromNow(options.dueInHours * HOUR_MS),
      targetLocales: [options.locale],
    },
    ...overrides,
  });
}

/** Task notifications like a reviewer's inbox: overdue post-edits, a review and a new assignment. */
export const taskNotificationsFixture: InboxIssueNotification[] = [
  createTaskNotification(
    { id: "notification_task_de_overdue", type: "job_overdue", createdAt: fromNow(-6 * HOUR_MS) },
    {
      jobId: "job_post_edit_de",
      title: "Post-edit page-1-0-1.json",
      locale: "de-DE",
      dueInHours: -6,
    },
  ),
  createTaskNotification(
    { id: "notification_task_fr_overdue", type: "job_overdue", createdAt: fromNow(-6 * HOUR_MS) },
    {
      jobId: "job_post_edit_fr",
      title: "Post-edit page-1-0-1.json",
      locale: "fr-FR",
      dueInHours: -6,
    },
  ),
  createTaskNotification(
    {
      id: "notification_task_ja_review",
      type: "job_ready_for_review",
      createdAt: fromNow(-2 * HOUR_MS),
      actor: {
        userId: "user_lena",
        displayName: "Lena Vogt",
        email: "lena@example.com",
        avatarUrl: null,
      },
    },
    { jobId: "job_review_ja", title: "Review checkout.json", locale: "ja-JP", dueInHours: 72 },
  ),
  createTaskNotification(
    {
      id: "notification_task_de_due",
      type: "job_due_soon",
      createdAt: fromNow(-30 * HOUR_MS),
      readAt: fromNow(-29 * HOUR_MS),
    },
    {
      jobId: "job_post_edit_de",
      title: "Post-edit page-1-0-1.json",
      locale: "de-DE",
      dueInHours: -6,
    },
  ),
  createTaskNotification(
    {
      id: "notification_task_de_review",
      type: "job_ready_for_review",
      createdAt: fromNow(-50 * HOUR_MS),
      readAt: fromNow(-49 * HOUR_MS),
    },
    {
      jobId: "job_post_edit_de",
      title: "Post-edit page-1-0-1.json",
      locale: "de-DE",
      dueInHours: -6,
    },
  ),
  createTaskNotification(
    {
      id: "notification_task_de_assigned",
      type: "job_assigned",
      createdAt: fromNow(-54 * HOUR_MS),
      readAt: fromNow(-53 * HOUR_MS),
      actor: {
        userId: "user_otto",
        displayName: "Otto Klein",
        email: "otto@example.com",
        avatarUrl: null,
      },
    },
    {
      jobId: "job_post_edit_de",
      title: "Post-edit page-1-0-1.json",
      locale: "de-DE",
      dueInHours: -6,
    },
  ),
  createTaskNotification(
    {
      id: "notification_task_it_assigned",
      type: "job_assigned",
      createdAt: fromNow(-60 * HOUR_MS),
      readAt: fromNow(-59 * HOUR_MS),
      actor: {
        userId: "user_otto",
        displayName: "Otto Klein",
        email: "otto@example.com",
        avatarUrl: null,
      },
    },
    {
      jobId: "job_post_edit_it",
      title: "Post-edit pricing.json",
      locale: "it-IT",
      dueInHours: 144,
    },
  ),
];

/** An upload changed the source text of strings the reader had translated. */
export const sourceChangedNotificationFixture = createInboxIssueNotification({
  id: "notification_source_changed_001",
  type: "source_changed",
  projectId: "project_website",
  issueId: null,
  actor: null,
  payload: {
    issueTitle: "Acme Website",
    projectId: "project_website",
    stringCount: 12,
    sourcePaths: ["locales/en/checkout.json", "locales/en/onboarding.json"],
    branch: "main",
    targetLocale: "fr-FR",
    targetLocales: ["fr-FR"],
  },
  createdAt: fromNow(-0.5 * HOUR_MS),
});

/** Translators proposed terms in a glossary the reader manages. */
export const glossaryProposalsWaitingFixture = createInboxIssueNotification({
  id: "notification_glossary_waiting_001",
  type: "glossary_proposals_waiting",
  projectId: "",
  issueId: null,
  glossaryId: "glossary_product",
  actor: null,
  payload: {
    issueTitle: "Acme product terms",
    glossaryId: "glossary_product",
    proposalCount: 4,
  },
  createdAt: fromNow(-0.5 * HOUR_MS),
});

/** The nightly run of a workflow the reader made failed. */
export const runFailedNotificationFixture = createInboxIssueNotification({
  id: "notification_run_failed_001",
  type: "run_failed",
  projectId: "",
  issueId: null,
  actor: null,
  payload: {
    issueTitle: "Nightly Contentful sync",
    visualWorkflowId: "6d2c1c53-7a5e-4c44-9a53-0f6d1b8a1f11",
    runId: "0b8f1f0e-51a5-4d0b-8a43-3f1c9f7a2c22",
    errorMessage: "Contentful refused the request: the access token has expired.",
  },
  createdAt: fromNow(-0.5 * HOUR_MS),
});

/** The Notion page of a guideline was moved to the trash. */
export const guidelineSourceFailedNotificationFixture = createInboxIssueNotification({
  id: "notification_guideline_source_failed_001",
  type: "guideline_source_failed",
  projectId: "",
  issueId: null,
  actor: null,
  payload: {
    issueTitle: "Tone of voice",
    guidelineDocumentId: "3a1a9f0e-0c55-4c0e-9d9b-6a2f4b8e7d10",
    errorCode: "source_trashed",
  },
  createdAt: fromNow(-0.75 * HOUR_MS),
});

/** News about a project or the workspace: what it is about, its type, hours ago and the rest. */
const workspaceUpdate = (
  title: string,
  type: InboxIssueNotification["type"],
  hoursAgo: number,
  payload: Partial<InboxIssueNotification["payload"]> = {},
  projectId = "",
) =>
  createInboxIssueNotification({
    id: `notification_${type}_001`,
    type,
    projectId,
    issueId: null,
    actor: null,
    payload: { issueTitle: title, ...payload },
    createdAt: fromNow(-hoursAgo * HOUR_MS),
  });

export const workspaceUpdateFixtures = {
  projectDueSoon: workspaceUpdate(
    "Spring launch website",
    "project_due_soon",
    0.5,
    {
      dueAt: fromNow(50 * HOUR_MS),
      openJobCount: 12,
    },
    "project_spring",
  ),
  projectOverdue: workspaceUpdate(
    "Help center",
    "project_overdue",
    1.5,
    {
      dueAt: fromNow(-27 * HOUR_MS),
      openJobCount: 3,
    },
    "project_help",
  ),
  aiCreditLow: workspaceUpdate("Acme", "ai_credit_low", 20),
  aiCreditUsedUp: workspaceUpdate("Acme", "ai_credit_used_up", 2),
  autoTopupFailed: workspaceUpdate("Acme", "auto_topup_failed", 1, {
    errorCode: "payment_failed",
  }),
  planRequested: {
    ...workspaceUpdate("Acme", "plan_change_requested", 0.2, {
      planFeatureId: "seats",
      planName: "Starter",
      planUsed: 5,
      planLimit: 5,
    }),
    actor: {
      userId: "user_lena",
      displayName: "Lena Fischer",
      email: "lena@example.com",
      avatarUrl: null,
    },
  },
  webhookStopped: workspaceUpdate("Release notes to Slack", "webhook_stopped", 3),
  contentSyncFailed: workspaceUpdate(
    "Marketing site",
    "content_sync_failed",
    4,
    {
      contentSyncId: "sync_1",
      syncProvider: "bitbucket",
      errorCode: "content_sync_bitbucket_needs_reconnect",
    },
    "project_marketing",
  ),
};

const APPROVAL_INTERACTION_ID = "conversation_approval_001";

export const approvalConversationFixture = createConversation({
  id: APPROVAL_INTERACTION_ID,
  source: "workflow_approval",
  title: "Workflow approval required",
  lastMessageAt: fromNow(-2 * HOUR_MS),
  lastMessage: null,
});

export const approvalNotificationFixture = createInboxIssueNotification({
  id: "notification_approval_001",
  type: "approval_requested",
  projectId: "",
  issueId: null,
  approval: { status: "pending" },
  actor: null,
  payload: {
    issueTitle: "Publish the spring campaign",
    interactionId: APPROVAL_INTERACTION_ID,
    dueAt: fromNow(5.5 * HOUR_MS),
  },
  createdAt: fromNow(-2 * HOUR_MS),
});
