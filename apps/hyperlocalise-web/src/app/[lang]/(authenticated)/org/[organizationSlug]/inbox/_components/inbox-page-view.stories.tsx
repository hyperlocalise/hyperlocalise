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
import { AppShellStoryFrame } from "@/components/app-shell/app-shell.stories.fixture";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, within } from "storybook/test";

import {
  approvalConversationFixture,
  approvalNotificationFixture,
  issueNotificationsFixture,
  glossaryProposalsWaitingFixture,
  guidelineSourceFailedNotificationFixture,
  runFailedNotificationFixture,
  sourceChangedNotificationFixture,
  taskNotificationsFixture,
  workspaceUpdateFixtures,
} from "@/packages/inbox/browsing-inbox/inbox-notifications.fixture";
import {
  conversationsFixture,
  createConversation,
  createStreamedAssistantMessage,
  currentUserFixture,
  linkedJobsFixture,
  longTranscriptFixture,
  messagesFixture,
} from "@/packages/inbox/following-conversations/conversations.fixture";
import { approvalRequestFixture } from "@/packages/inbox/reading-updates/approval-request.fixture";
import { InboxPageView, type InboxItemHref } from "./inbox-page-view";
import {
  issueSheetIssuesFixture,
  issueSheetProjectId,
} from "../../projects/[projectId]/issue-sheet/_components/issue-sheet.fixture";
import { issueSheetMswHandlers } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-msw-handlers";

const meta = {
  title: "App/Inbox/Page",
  component: InboxPageView,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/inbox" } },
  },
  decorators: [
    (Story) => (
      <AppShellStoryFrame>
        <Story />
      </AppShellStoryFrame>
    ),
  ],
  args: {
    organizationSlug: "acme",
    listHref: "/org/acme/inbox",
    currentUser: currentUserFixture,
    conversations: conversationsFixture,
    conversationsIsLoading: false,
    conversationsIsError: false,
    selectedConversation: conversationsFixture[0],
    selectedNotification: undefined,
    selectedNotificationIsLoading: false,
    selection: { kind: "conversation", id: conversationsFixture[0].id },
    messages: messagesFixture,
    messagesIsLoading: false,
    jobs: linkedJobsFixture,
    jobsIsLoading: false,
    notifications: [],
    notificationsIsLoading: false,
    notificationsIsError: false,
    hasMoreNotifications: false,
    isLoadingMoreNotifications: false,
    isSending: false,
    isStreaming: false,
    isSparseInbox: false,
    streamedAssistant: null,
    onMarkAllRead: fn(),
    onLoadMoreNotifications: fn(),
    onSelectItem: fn(),
    onSendMessage: fn(),
    unreadNotificationCount: 0,
  },
} satisfies Meta<typeof InboxPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Translate homepage hero copy" }),
    ).toBeInTheDocument();
    await expect(
      (await canvas.findAllByText("Can you localize the hero section for French and German?"))
        .length,
    ).toBeGreaterThan(0);
  },
};

export const MixedConversationAndNotifications: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    itemHref: ((item) =>
      item.kind === "notification"
        ? `/org/acme/inbox/notifications/${item.id}`
        : `/org/acme/inbox/${item.id}`) satisfies InboxItemHref,
  },
  render: (args) => {
    const [selection, setSelection] = useState(args.selection);
    const selectedConversation =
      selection?.kind === "conversation"
        ? args.conversations.find((conversation) => conversation.id === selection.id)
        : undefined;
    const selectedNotification =
      selection?.kind === "notification"
        ? args.notifications.find((notification) => notification.id === selection.id)
        : undefined;

    return (
      <InboxPageView
        {...args}
        jobs={selectedConversation ? args.jobs : []}
        messages={selectedConversation?.id === args.conversations[0]?.id ? args.messages : []}
        onSelectItem={setSelection}
        selectedConversation={selectedConversation}
        selectedNotification={selectedNotification}
        selection={selection}
      />
    );
  },
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/inbox/${conversationsFixture[0].id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "All" })).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Filter" })).toBeInTheDocument();
    await expect(
      (await canvas.findAllByText("Translate homepage hero copy")).length,
    ).toBeGreaterThan(0);
    await expect(await canvas.findByText("Email: Q3 release notes")).toBeInTheDocument();
    await expect(
      await canvas.findByText("Otto Klein assigned you to Source string needs context"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "Mark all as read" }),
    ).toBeInTheDocument();
    await expect(
      (await canvas.findAllByText("Can you localize the hero section for French and German?"))
        .length,
    ).toBeGreaterThan(0);

    await expect(
      await canvas.findByRole("link", { name: /Otto Klein assigned you/i }),
    ).toHaveAttribute("href", `/org/acme/inbox/notifications/${issueNotificationsFixture[0].id}`);
    await userEvent.click(canvas.getByRole("radio", { name: "Needs you 1" }));
    await expect(await canvas.findByText("Can you review the CTA wording?")).toBeInTheDocument();
  },
};

/** Nobody chose an item yet: a small screen shows the list, a computer also the first item. */
export const NothingChosen: Story = {
  args: { ...MixedConversationAndNotifications.args, itemOpen: false },
};

export const LoadingConversations: Story = {
  args: {
    conversations: [],
    selectedConversation: undefined,
    selection: null,
    messages: [],
    jobs: [],
    conversationsIsLoading: true,
    notificationsIsLoading: true,
    messagesIsLoading: true,
    jobsIsLoading: true,
  },
};

export const EmptyInbox: Story = {
  args: {
    conversations: [],
    selectedConversation: undefined,
    selection: null,
    messages: [],
    jobs: [],
    isSparseInbox: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No conversations or notifications yet.")).toBeInTheDocument();
    await expect(canvas.getByText("Select a conversation to view details")).toBeInTheDocument();
  },
};

export const ConversationsLoadError: Story = {
  args: {
    conversations: [],
    selectedConversation: undefined,
    selection: null,
    messages: [],
    jobs: [],
    conversationsIsError: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load the inbox.")).toBeInTheDocument();
  },
};

export const SparseInbox: Story = {
  args: {
    conversations: [conversationsFixture[0]],
    isSparseInbox: true,
  },
};

export const StreamingResponse: Story = {
  args: {
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage(),
  },
};

export const EmailConversation: Story = {
  args: {
    selection: { kind: "conversation", id: conversationsFixture[1].id },
    selectedConversation: conversationsFixture[1],
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Email: Q3 release notes" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByPlaceholderText("Ask Hyperlocalise…")).not.toBeInTheDocument();
  },
};

export const ArchivedConversation: Story = {
  args: {
    selection: { kind: "conversation", id: conversationsFixture[2].id },
    selectedConversation: conversationsFixture[2],
    messages: [
      {
        id: "msg_archived",
        conversationId: conversationsFixture[2].id,
        senderType: "agent",
        senderEmail: null,
        text: "Opened a PR with updated checkout copy.",
        attachments: null,
        createdAt: conversationsFixture[2].lastMessageAt,
      },
    ],
    jobs: [],
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Archived")).toBeInTheDocument();
  },
};

export const SendingMessage: Story = {
  args: {
    isSending: true,
    selectedConversation: createConversation({ source: "chat_ui" }),
  },
};

/** Points at a query that the mocked API knows. */
const openQueryNotification = {
  ...issueNotificationsFixture[0],
  issueId: issueSheetIssuesFixture[0]!.id,
  projectId: issueSheetProjectId,
};

export const IssueNotificationSelected: Story = {
  args: {
    conversations: conversationsFixture,
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
    selectedConversation: undefined,
    selectedNotification: openQueryNotification,
    messages: [],
    jobs: [],
  },
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/inbox/notifications/${issueNotificationsFixture[0].id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Otto Klein assigned you to Source string needs context"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "Mark all as read" }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByDisplayValue("Source string needs context"),
    ).toBeInTheDocument();
  },
};

export const TaskNotificationSelected: Story = {
  args: {
    conversations: [],
    notifications: taskNotificationsFixture,
    unreadNotificationCount: 3,
    selection: { kind: "notification", id: "notification_task_de_overdue" },
    selectedConversation: undefined,
    selectedNotification: taskNotificationsFixture[0],
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    const panel = await canvas.findByRole("region", { name: "Task notification" });
    await expect(
      within(panel).getByRole("heading", { name: "Post-edit page-1-0-1.json" }),
    ).toBeInTheDocument();
    await expect(within(panel).getByText("Overdue by 6h")).toBeInTheDocument();
    await expect(within(panel).getAllByText("German (Germany)")).not.toHaveLength(0);
    await expect(within(panel).getByText("Otto Klein")).toBeInTheDocument();
    await expect(within(panel).getByRole("link", { name: "Open task" })).toBeInTheDocument();
    await expect(within(panel).getByRole("heading", { name: "History" })).toBeInTheDocument();
    await expect(within(panel).getAllByRole("listitem")).toHaveLength(4);
  },
};

export const GlossaryProposalsWaitingSelected: Story = {
  args: {
    conversations: [],
    notifications: [glossaryProposalsWaitingFixture, ...taskNotificationsFixture],
    unreadNotificationCount: 4,
    selection: { kind: "notification", id: glossaryProposalsWaitingFixture.id },
    selectedConversation: undefined,
    selectedNotification: glossaryProposalsWaitingFixture,
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Review proposals" })).toHaveAttribute(
      "href",
      "/org/acme/glossaries/glossary_product?tab=proposals",
    );
  },
};

export const RunFailedNotificationSelected: Story = {
  args: {
    conversations: [],
    notifications: [runFailedNotificationFixture, ...taskNotificationsFixture],
    unreadNotificationCount: 4,
    selection: { kind: "notification", id: runFailedNotificationFixture.id },
    selectedConversation: undefined,
    selectedNotification: runFailedNotificationFixture,
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    const { visualWorkflowId, runId } = runFailedNotificationFixture.payload;
    await expect(await canvas.findByText(/the access token has expired/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Open run" })).toHaveAttribute(
      "href",
      `/org/acme/automations/visual-workflows/${visualWorkflowId}?run=${runId}`,
    );
  },
};

/** Due dates of projects, AI credit, and what stopped working, for who runs the workspace. */
export const WorkspaceUpdatesSelected: Story = {
  args: {
    conversations: [],
    notifications: [...Object.values(workspaceUpdateFixtures), ...taskNotificationsFixture],
    unreadNotificationCount: 9,
    selection: { kind: "notification", id: workspaceUpdateFixtures.contentSyncFailed.id },
    selectedConversation: undefined,
    selectedNotification: workspaceUpdateFixtures.contentSyncFailed,
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    const panel = within(await canvas.findByRole("region", { name: "Content sync failed" }));
    await expect(panel.getByRole("link", { name: "Open sync" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project_marketing/sync/sync_1",
    );
    await expect(canvas.getByText("The latest Bitbucket sync failed")).toBeVisible();
  },
};

export const GuidelineSourceFailedNotificationSelected: Story = {
  args: {
    conversations: [],
    notifications: [guidelineSourceFailedNotificationFixture, ...taskNotificationsFixture],
    unreadNotificationCount: 4,
    selection: { kind: "notification", id: guidelineSourceFailedNotificationFixture.id },
    selectedConversation: undefined,
    selectedNotification: guidelineSourceFailedNotificationFixture,
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("region", { name: "Guideline with a page that can't be read" }),
    ).toBeVisible();
  },
};

export const SourceChangedNotificationSelected: Story = {
  args: {
    conversations: [],
    notifications: [sourceChangedNotificationFixture, ...taskNotificationsFixture],
    unreadNotificationCount: 4,
    selection: { kind: "notification", id: sourceChangedNotificationFixture.id },
    selectedConversation: undefined,
    selectedNotification: sourceChangedNotificationFixture,
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    const href = (await canvas.findByRole("link", { name: "Open 12 strings" })).getAttribute(
      "href",
    )!;
    const { pathname, searchParams } = new URL(href, "https://app.example.com");
    await expect(pathname).toBe("/org/acme/projects/project_website/files/content-editor");
    await expect(searchParams.get("queueFilter")).toBe("source_changed");
    await expect(searchParams.get("locale")).toBe("fr-FR");
  },
};

export const IssueNotificationLoading: Story = {
  args: {
    conversations: [],
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
    selectedConversation: undefined,
    selectedNotification: undefined,
    selectedNotificationIsLoading: true,
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Loading issue")).toBeInTheDocument();
  },
};

export const NewRequest: Story = {
  args: {
    selectedConversation: undefined,
    selection: { kind: "new" },
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "New Request" })).toBeInTheDocument();
    await expect(canvas.getByText("Start a localisation request")).toBeInTheDocument();
    await expect(canvas.getByText("Welcome to Hyperlocalise")).toBeInTheDocument();
    await expect(canvas.getByPlaceholderText("Ask Hyperlocalise…")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Send reply" })).toBeInTheDocument();
  },
};

export const LongTranscript: Story = {
  args: {
    messages: longTranscriptFixture,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(longTranscriptFixture[0]!.text)).toBeInTheDocument();
  },
};

/** A workflow waits for the reader. The request is a conversation too, and is listed once. */
export const ApprovalRequestSelected: Story = {
  args: {
    conversations: [approvalConversationFixture, ...conversationsFixture],
    notifications: [
      approvalNotificationFixture,
      ...taskNotificationsFixture,
      ...issueNotificationsFixture,
    ],
    unreadNotificationCount: 6,
    selection: { kind: "notification", id: approvalNotificationFixture.id },
    selectedConversation: undefined,
    selectedNotification: approvalNotificationFixture,
    messages: [],
    jobs: [],
  },
  parameters: {
    msw: {
      handlers: [
        http.get("*/api/orgs/:slug/workflow-approvals/interaction/:id", () =>
          HttpResponse.json({ approval: approvalRequestFixture }),
        ),
        ...issueSheetMswHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    const panel = within(await canvas.findByRole("region", { name: "Approval request" }));
    await expect(
      panel.getByRole("heading", { name: "Publish the spring campaign" }),
    ).toBeInTheDocument();
    await expect(await panel.findByRole("button", { name: "Approve" })).toBeInTheDocument();
    await expect(canvas.getByText(/^Waits for your approval until /)).toBeInTheDocument();
    await expect(canvas.queryByText("Workflow approval required")).not.toBeInTheDocument();
  },
};
