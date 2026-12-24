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
import type { UIMessage } from "ai";

import { chatRepositorySelectionKey } from "../../_components/chat-repository";
import type { InboxChatRepository } from "./inbox-api";
import type { InboxIssueNotification } from "./inbox-notifications-api";
import type {
  Conversation,
  ConversationMessage,
  InboxCurrentUser,
  LinkedJob,
  StreamedAssistantMessage,
} from "./inbox-types";

const fixedNow = "2026-06-07T12:00:00.000Z";

function iso(offsetMs: number) {
  return new Date(Date.parse(fixedNow) + offsetMs).toISOString();
}

export function createCurrentUser(overrides: Partial<InboxCurrentUser> = {}): InboxCurrentUser {
  return {
    avatarUrl: null,
    email: "mina@example.com",
    name: "Mina Chen",
    ...overrides,
  };
}

export function createConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Translate homepage hero copy",
    source: "chat_ui",
    status: "active",
    projectId: "project_website",
    lastMessageAt: iso(-1_800_000),
    createdAt: iso(-86_400_000),
    participantEmail: "mina@example.com",
    lastMessage: {
      text: "Can you localize the hero section for French and German?",
      senderType: "user",
      createdAt: iso(-1_800_000),
    },
    ...overrides,
  };
}

export function createConversationMessage(
  overrides: Partial<ConversationMessage> = {},
): ConversationMessage {
  return {
    id: "msg_001",
    conversationId: "11111111-1111-4111-8111-111111111111",
    senderType: "user",
    senderEmail: "mina@example.com",
    text: "Can you localize the hero section for French and German?",
    attachments: null,
    createdAt: iso(-1_800_000),
    ...overrides,
  };
}

export function createLinkedJob(overrides: Partial<LinkedJob> = {}): LinkedJob {
  return {
    id: "job_translate_homepage",
    projectId: "project_website",
    kind: "translation",
    type: "file",
    status: "running",
    outcomeKind: null,
    createdAt: iso(-3_600_000),
    completedAt: null,
    ...overrides,
  };
}

export function createChatRepository(
  overrides: Partial<InboxChatRepository> = {},
): InboxChatRepository {
  const fullName = overrides.fullName ?? "hyperlocalise/hyperlocalise-web";
  const provider = overrides.provider ?? "github";
  const name = overrides.name ?? "hyperlocalise-web";

  return {
    archived: false,
    defaultBranch: "main",
    enabled: true,
    fullName,
    name,
    provider,
    selectionKey: chatRepositorySelectionKey(provider, fullName),
    ...overrides,
  };
}

export function createStreamedAssistantMessage(
  overrides: Partial<StreamedAssistantMessage> = {},
): StreamedAssistantMessage {
  const message: UIMessage = {
    id: "stream-msg_001",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: "I can help translate the hero section. I'll create translation jobs for French and German.",
        state: "done",
      },
    ],
  };

  return {
    conversationId: "11111111-1111-4111-8111-111111111111",
    responseToMessageId: "msg_001",
    message,
    status: "streaming",
    ...overrides,
  };
}

export const currentUserFixture = createCurrentUser();

export const conversationsFixture: Conversation[] = [
  createConversation(),
  createConversation({
    id: "22222222-2222-4222-8222-222222222222",
    title: "Email: Q3 release notes",
    source: "email_agent",
    participantEmail: "partner@example.com",
    lastMessage: {
      text: "Please review the attached release notes draft.",
      senderType: "user",
      createdAt: iso(-7_200_000),
    },
    lastMessageAt: iso(-7_200_000),
    createdAt: iso(-172_800_000),
    projectId: null,
  }),
  createConversation({
    id: "33333333-3333-4333-8333-333333333333",
    title: "GitHub: checkout strings",
    source: "github_agent",
    status: "archived",
    participantEmail: "dev@example.com",
    lastMessage: {
      text: "Opened a PR with updated checkout copy.",
      senderType: "agent",
      createdAt: iso(-259_200_000),
    },
    lastMessageAt: iso(-259_200_000),
    createdAt: iso(-432_000_000),
    projectId: "project_mobile",
  }),
];

export const messagesFixture: ConversationMessage[] = [
  createConversationMessage(),
  createConversationMessage({
    id: "msg_002",
    senderType: "agent",
    senderEmail: null,
    text: "I'll start by extracting the hero strings and creating translation jobs for French and German.",
    createdAt: iso(-1_500_000),
  }),
];

export const longTranscriptFixture: ConversationMessage[] = Array.from({ length: 20 }, (_, index) =>
  createConversationMessage({
    id: `msg_long_${String(index + 1).padStart(2, "0")}`,
    senderType: index % 2 === 0 ? "user" : "agent",
    senderEmail: index % 2 === 0 ? "mina@example.com" : null,
    text:
      index % 2 === 0
        ? `Please localize batch ${index + 1} of the homepage, pricing page, and checkout copy for French and German.`
        : `Started translation jobs for batch ${index + 1}. I'll open a review once French and German are ready.`,
    createdAt: iso(-1_800_000 + index * 60_000),
  }),
);

export const linkedJobsFixture: LinkedJob[] = [
  createLinkedJob(),
  createLinkedJob({
    id: "job_review_hero",
    kind: "review",
    type: null,
    status: "waiting_for_review",
    createdAt: iso(-1_200_000),
  }),
];

export const repositoriesFixture: InboxChatRepository[] = [
  createChatRepository(),
  createChatRepository({
    name: "mobile-app",
    fullName: "hyperlocalise/mobile-app",
  }),
  createChatRepository({
    provider: "gitlab",
    name: "docs",
    fullName: "hyperlocalise/platform/docs",
  }),
];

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

export const approvalRequestFixture = {
  id: "approval_001",
  status: "pending",
  reviewerType: "team",
  reviewerId: "team_reviewers",
  prompt:
    "Please check the German and French headlines before the campaign goes out. The offer ends on March 31, and legal wants “while stocks last” in every language.",
  artifactReference: "campaigns/spring-2027.json",
  jobReference: null,
  expiresAt: fromNow(5.5 * HOUR_MS),
  commentReference: null,
};
