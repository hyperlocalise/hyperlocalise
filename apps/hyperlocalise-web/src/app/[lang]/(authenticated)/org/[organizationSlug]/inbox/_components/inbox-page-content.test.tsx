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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import { TooltipProvider } from "@/components/ui/tooltip";

import type { InboxApi } from "./inbox-api";
import { InboxPageContent } from "./inbox-page-content";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import type { InboxNotificationsApi } from "./inbox-notifications-api";
import { issueNotificationsFixture } from "@/packages/inbox/browsing-inbox/inbox-notifications.fixture";
import {
  conversationsFixture,
  createConversation,
  currentUserFixture,
  messagesFixture,
} from "@/packages/inbox/following-conversations/conversations.fixture";

const firstConversation = conversationsFixture[0]!;
const secondConversation = conversationsFixture[1]!;

const navigation = vi.hoisted(() => ({
  conversationId: "11111111-1111-4111-8111-111111111111" as string | undefined,
  notificationId: undefined as string | undefined,
  pathname: "/org/acme/inbox/11111111-1111-4111-8111-111111111111",
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({
    conversationId: navigation.conversationId,
    notificationId: navigation.notificationId,
    organizationSlug: "acme",
  }),
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push }),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    onNavigate,
    ...props
  }: {
    children: ReactNode;
    href: string;
    onNavigate?: () => void;
  }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        onNavigate?.();
        navigation.push(href);
      }}
    >
      {children}
    </a>
  ),
}));

vi.mock("@/lib/billing/use-ai-features-access", () => ({
  useAiFeaturesAccess: () => ({ status: "allowed" }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      conversation: {
        list: vi.fn(),
        listMessages: vi.fn(),
        listJobs: vi.fn(),
      },
    },
    loading: false,
  }),
}));

vi.mock("./workspace-reply-composer", () => ({
  WorkspaceReplyComposer: ({
    disabled,
    draft,
    onDraftChange,
    onSend,
  }: {
    disabled: boolean;
    draft?: string;
    onDraftChange?: (draft: string) => void;
    onSend: (text: string, files: File[]) => void | Promise<void>;
  }) => (
    <>
      <textarea
        aria-label="Reply draft"
        value={draft ?? ""}
        onChange={(event) => onDraftChange?.(event.currentTarget.value)}
      />
      <button
        disabled={disabled}
        onClick={() => void Promise.resolve(onSend("Follow-up reply", [])).catch(() => {})}
        type="button"
      >
        Send reply
      </button>
    </>
  ),
}));

vi.mock("./inbox-issue-panel", () => ({
  InboxIssuePanel: ({ issueId }: { issueId: string }) => <div>Issue panel: {issueId}</div>,
}));

function createInboxApi(
  listMessages: InboxApi["listMessages"],
  getConversation: InboxApi["getConversation"] = async () => null,
): InboxApi {
  return {
    createConversation: vi.fn(),
    getConversation,
    listChatRepositories: async () => [],
    listConversations: async () => conversationsFixture,
    listLinkedJobs: async () => [],
    listMessages,
    sendMessage: vi.fn(),
  };
}

const notificationsApi: InboxNotificationsApi = {
  getById: vi.fn(),
  list: async () => ({
    notifications: issueNotificationsFixture,
    total: issueNotificationsFixture.length,
  }),
  markAllRead: vi.fn(),
  markRead: vi.fn(),
  unreadCount: async () => 0,
};

function renderInbox(
  inboxApi: InboxApi,
  injectedNotificationsApi: InboxNotificationsApi = notificationsApi,
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <TooltipProvider>
            <InboxPageContent
              currentUser={currentUserFixture}
              inboxApi={inboxApi}
              notificationsApi={injectedNotificationsApi}
              organizationSlug="acme"
            />
          </TooltipProvider>
        </AppShellStoreProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("InboxPageContent item switching", () => {
  afterEach(() => {
    navigation.conversationId = firstConversation.id;
    navigation.notificationId = undefined;
    navigation.pathname = `/org/acme/inbox/${firstConversation.id}`;
    navigation.push.mockReset();
  });

  it("shows the next conversation and a skeleton before the route params update", async () => {
    const user = userEvent.setup();
    let resolveSecondMessages: ((messages: typeof messagesFixture) => void) | undefined;
    const listMessages = vi.fn(async (_organizationSlug: string, conversationId: string) => {
      if (conversationId === firstConversation.id) {
        return messagesFixture;
      }
      return await new Promise<typeof messagesFixture>((resolve) => {
        resolveSecondMessages = resolve;
      });
    });

    renderInbox(createInboxApi(listMessages));

    const firstMessagePreviews = await screen.findAllByText(
      "Can you localize the hero section for French and German?",
    );
    expect(firstMessagePreviews.length).toBeGreaterThan(1);

    await user.click(screen.getByRole("link", { name: /Email: Q3 release notes/ }));

    expect(navigation.push).toHaveBeenCalledWith(`/org/acme/inbox/${secondConversation.id}`);
    expect(navigation.conversationId).toBe(firstConversation.id);
    expect(screen.getAllByText("Email: Q3 release notes").length).toBeGreaterThan(1);
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Can you localize the hero section for French and German?"),
    ).toHaveLength(1);

    resolveSecondMessages?.([]);
  });

  it("says above the message box that a message was not sent, only in its own chat", async () => {
    const user = userEvent.setup();
    renderInbox({
      ...createInboxApi(async () => messagesFixture),
      sendMessage: vi.fn().mockRejectedValue(new Error("offline")),
    });

    await user.click(await screen.findByRole("button", { name: "Send reply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't send your message");

    await user.click(screen.getByRole("link", { name: /Email: Q3 release notes/ }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("opens an assigned issue in the issue pane instead of the chat pane", async () => {
    const user = userEvent.setup();
    const listMessages = vi.fn(async () => messagesFixture);
    const notificationId = issueNotificationsFixture[0]!.id;
    let notificationIsRead = false;
    const markRead = vi.fn(async () => {
      notificationIsRead = true;
      return { id: notificationId, readAt: new Date().toISOString() };
    });
    const injectedNotificationsApi: InboxNotificationsApi = {
      ...notificationsApi,
      list: async () => ({
        notifications: issueNotificationsFixture.map((notification) =>
          notification.id === notificationId
            ? { ...notification, readAt: notificationIsRead ? new Date().toISOString() : null }
            : notification,
        ),
        total: issueNotificationsFixture.length,
      }),
      markRead,
    };

    navigation.push.mockImplementation((href: string) => {
      navigation.pathname = href;
      navigation.conversationId = undefined;
      navigation.notificationId = notificationId;
    });

    renderInbox(createInboxApi(listMessages), injectedNotificationsApi);

    const issueItem = await screen.findByRole("link", { name: /Otto Klein assigned you/i });
    expect(issueItem).toHaveAttribute("href", `/org/acme/inbox/notifications/${notificationId}`);
    await user.click(issueItem);
    expect(navigation.push).toHaveBeenCalledWith(`/org/acme/inbox/notifications/${notificationId}`);
    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Issue panel: issue_001")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send reply" })).not.toBeInTheDocument();
  });

  it("opens a QA alert in the QA panel with a link to the project QA page", async () => {
    const notificationId = "notification_qa_001";
    const qaNotification: InboxIssueNotification = {
      ...issueNotificationsFixture[0]!,
      id: notificationId,
      issueId: null,
      qaRunId: "qa_run_001",
      priority: null,
      type: "qa_errors_increased",
      actor: null,
      readAt: null,
      payload: {
        issueTitle: "Checkout",
        projectId: issueNotificationsFixture[0]!.projectId,
        errorCount: 5,
        errorsChange: 2,
      },
    };
    navigation.conversationId = undefined;
    navigation.notificationId = notificationId;
    navigation.pathname = `/org/acme/inbox/notifications/${notificationId}`;

    renderInbox(
      createInboxApi(async () => messagesFixture),
      {
        ...notificationsApi,
        list: async () => ({ notifications: [qaNotification], total: 1 }),
        markRead: vi.fn(async () => ({ id: notificationId, readAt: new Date().toISOString() })),
      },
    );

    expect(
      await screen.findByRole("link", {
        name: /Checkout.*2 new QA errors since the previous scan/,
      }),
    ).toBeInTheDocument();
    const panel = screen.getByRole("region", { name: "QA alert" });
    expect(
      within(panel).getByText("This QA scan found 2 more errors than the previous scan."),
    ).toBeInTheDocument();
    expect(within(panel).getByText("5 errors need fixing in total.")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Review QA" })).toHaveAttribute(
      "href",
      `/org/acme/projects/${qaNotification.projectId}/qa`,
    );
    expect(screen.queryByText(/Issue panel:/)).not.toBeInTheDocument();
  });

  it("keeps an issue selected while switching from a conversation before the route updates", async () => {
    const user = userEvent.setup();
    const notificationId = issueNotificationsFixture[0]!.id;
    const injectedNotificationsApi: InboxNotificationsApi = {
      ...notificationsApi,
      markRead: vi.fn(async () => ({ id: notificationId, readAt: new Date().toISOString() })),
    };

    navigation.push.mockImplementation((href: string) => {
      setTimeout(() => {
        navigation.conversationId = undefined;
        navigation.notificationId = notificationId;
        navigation.pathname = href;
        window.dispatchEvent(new PopStateEvent("popstate"));
      }, 20);
    });

    renderInbox(
      createInboxApi(async () => messagesFixture),
      injectedNotificationsApi,
    );

    await user.click(await screen.findByRole("link", { name: /Otto Klein assigned you/i }));

    expect(navigation.push).toHaveBeenCalledWith(`/org/acme/inbox/notifications/${notificationId}`);
    expect(await screen.findByText("Issue panel: issue_001")).toBeInTheDocument();
    await waitFor(() => expect(navigation.notificationId).toBe(notificationId));
    expect(screen.queryByRole("button", { name: "Send reply" })).not.toBeInTheDocument();
  });

  it("does not retry a failed read mutation while the notification route stays open", async () => {
    const notificationId = issueNotificationsFixture[0]!.id;
    navigation.conversationId = undefined;
    navigation.notificationId = notificationId;
    navigation.pathname = `/org/acme/inbox/notifications/${notificationId}`;
    const markRead = vi.fn().mockRejectedValue(new Error("offline"));
    const injectedNotificationsApi: InboxNotificationsApi = {
      ...notificationsApi,
      markRead,
    };

    renderInbox(
      createInboxApi(async () => messagesFixture),
      injectedNotificationsApi,
    );

    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(markRead).toHaveBeenCalledTimes(1);
  });

  it("marks a task's notifications read a few at a time and refreshes even when one fails", async () => {
    const base = issueNotificationsFixture[0]!;
    const taskNotifications: InboxIssueNotification[] = Array.from({ length: 10 }, (_, index) => ({
      ...base,
      id: `notification_task_${index}`,
      jobId: "job_task_001",
      readAt: null,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    }));
    const notificationId = taskNotifications[0]!.id;
    navigation.conversationId = undefined;
    navigation.notificationId = notificationId;
    navigation.pathname = `/org/acme/inbox/notifications/${notificationId}`;
    let inFlight = 0;
    let maxInFlight = 0;
    const markRead = vi.fn(async (_organizationSlug: string, id: string) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      if (id === "notification_task_3") throw new Error("rate limited");
      return { id, readAt: new Date().toISOString() };
    });
    const list = vi.fn(async () => ({
      notifications: taskNotifications,
      total: taskNotifications.length,
    }));
    const unreadCount = vi.fn(async () => taskNotifications.length);

    renderInbox(
      createInboxApi(async () => messagesFixture),
      { ...notificationsApi, list, markRead, unreadCount },
    );

    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(taskNotifications.length));
    expect(maxInFlight).toBeLessThanOrEqual(4);
    // The list and badge are refreshed although one request failed.
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(unreadCount).toHaveBeenCalledTimes(2));
  });

  it("keeps a newly clicked notification selected while the route updates", async () => {
    const user = userEvent.setup();
    const firstNotificationId = issueNotificationsFixture[0]!.id;
    const secondNotificationId = "notification_mention_001";
    const notifications = issueNotificationsFixture.map((notification) =>
      notification.id === secondNotificationId
        ? { ...notification, issueId: "issue_002" }
        : notification,
    );
    const readAtById = new Map(
      notifications.map((notification) => [notification.id, notification.readAt]),
    );
    const list = vi.fn(async () => ({
      notifications: notifications.map((notification) => ({
        ...notification,
        readAt: readAtById.get(notification.id) ?? null,
      })),
      total: notifications.length,
    }));
    const markRead = vi.fn(async (_organizationSlug: string, notificationId: string) => {
      const readAt = new Date().toISOString();
      readAtById.set(notificationId, readAt);
      return { id: notificationId, readAt };
    });
    navigation.conversationId = undefined;
    navigation.notificationId = firstNotificationId;
    navigation.pathname = `/org/acme/inbox/notifications/${firstNotificationId}`;
    navigation.push.mockImplementation((href: string) => {
      setTimeout(() => {
        navigation.conversationId = undefined;
        navigation.notificationId = secondNotificationId;
        navigation.pathname = href;
        window.dispatchEvent(new PopStateEvent("popstate"));
      }, 20);
    });
    const injectedNotificationsApi: InboxNotificationsApi = {
      ...notificationsApi,
      getById: async () => notifications[0]!,
      list,
      markRead,
    };

    renderInbox(
      createInboxApi(async () => messagesFixture),
      injectedNotificationsApi,
    );

    await user.click(await screen.findByRole("radio", { name: "Needs you 1" }));
    await user.click(await screen.findByRole("link", { name: /Checkout CTA tone feels off/i }));

    await waitFor(() => expect(navigation.notificationId).toBe(secondNotificationId));
    await waitFor(() => expect(markRead).toHaveBeenCalledWith("acme", secondNotificationId));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3));
    expect(await screen.findByText("Issue panel: issue_002")).toBeInTheDocument();
  });

  it("opens what needs the reader first when the URL names nothing", async () => {
    navigation.conversationId = undefined;
    navigation.pathname = "/org/acme/inbox";
    const markRead = vi.fn();
    renderInbox(
      createInboxApi(async () => messagesFixture),
      { ...notificationsApi, markRead },
    );

    const mention = await screen.findByRole("link", { name: /Checkout CTA tone feels off/i });
    await waitFor(() => expect(mention).toHaveAttribute("aria-current", "page"));
    expect(screen.getByRole("radio", { name: "Needs you 1" })).toBeChecked();
    // Nobody opened it, so it stays unread.
    expect(markRead).not.toHaveBeenCalled();
  });

  it("marks a row read from its dot, without opening it", async () => {
    const user = userEvent.setup();
    const markRead = vi.fn(async (_organizationSlug: string, id: string) => ({
      id,
      readAt: new Date().toISOString(),
    }));
    renderInbox(
      createInboxApi(async () => messagesFixture),
      { ...notificationsApi, markRead },
    );

    await user.click(await screen.findByRole("button", { name: "Mark as read" }));
    expect(markRead).toHaveBeenCalledWith("acme", issueNotificationsFixture[0]!.id);
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("leaves modified clicks to the browser without changing inbox state", async () => {
    renderInbox(createInboxApi(async () => messagesFixture));

    const issueItem = await screen.findByRole("link", { name: /Otto Klein assigned you/i });
    issueItem.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0, ctrlKey: true }));

    expect(navigation.push).not.toHaveBeenCalled();
    expect(screen.queryByText("Issue panel: issue_001")).not.toBeInTheDocument();
  });

  it("includes the locale in notification links", async () => {
    const user = userEvent.setup();
    navigation.pathname = `/en/org/acme/inbox/${firstConversation.id}`;

    renderInbox(createInboxApi(async () => messagesFixture));

    const issueItem = await screen.findByRole("link", { name: /Otto Klein assigned you/i });
    expect(issueItem).toHaveAttribute(
      "href",
      `/en/org/acme/inbox/notifications/${issueNotificationsFixture[0]!.id}`,
    );
    await user.click(issueItem);
    expect(navigation.push).toHaveBeenCalledWith(
      `/en/org/acme/inbox/notifications/${issueNotificationsFixture[0]!.id}`,
    );
  });

  it("sends a reply after leaving /new before the route updates", async () => {
    const user = userEvent.setup();
    navigation.conversationId = undefined;
    navigation.pathname = "/org/acme/inbox/new";

    const createConversation = vi.fn();
    const sendMessage = vi.fn(async () => null);
    const inboxApi = createInboxApi(async () => messagesFixture);
    inboxApi.createConversation = createConversation;
    inboxApi.sendMessage = sendMessage;

    renderInbox(inboxApi);

    await user.click(await screen.findByRole("link", { name: /Translate homepage hero copy/ }));
    expect(navigation.push).toHaveBeenCalledWith(`/org/acme/inbox/${firstConversation.id}`);
    expect(navigation.pathname).toBe("/org/acme/inbox/new");

    await user.click(await screen.findByRole("button", { name: "Send reply" }));

    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith(
        "acme",
        firstConversation.id,
        expect.objectContaining({ text: "Follow-up reply" }),
      );
    });
    expect(createConversation).not.toHaveBeenCalled();
  });

  it("replies to a just-created conversation before the route updates", async () => {
    const user = userEvent.setup();
    navigation.conversationId = undefined;
    navigation.pathname = "/org/acme/inbox/new";

    const createConversation = vi.fn(async () => ({
      conversation: { id: firstConversation.id },
    }));
    const sendMessage = vi.fn(async () => null);
    const inboxApi = createInboxApi(async () => messagesFixture);
    inboxApi.createConversation = createConversation;
    inboxApi.sendMessage = sendMessage;

    renderInbox(inboxApi);

    await user.click(await screen.findByRole("button", { name: "Send reply" }));
    await waitFor(() => {
      expect(createConversation).toHaveBeenCalledTimes(1);
    });
    expect(navigation.pathname).toBe("/org/acme/inbox/new");

    await user.click(await screen.findByRole("button", { name: "Send reply" }));
    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith(
        "acme",
        firstConversation.id,
        expect.objectContaining({ text: "Follow-up reply" }),
      );
    });
    expect(createConversation).toHaveBeenCalledTimes(1);
  });

  it("keeps a reply draft when switching between conversations", async () => {
    const user = userEvent.setup();
    const secondChat = createConversation({
      id: "44444444-4444-4444-8444-444444444444",
      title: "Localize checkout",
      projectId: null,
      lastMessage: {
        text: "Please translate the checkout flow.",
        senderType: "user",
        createdAt: "2026-06-07T11:00:00.000Z",
      },
    });
    const inboxApi = createInboxApi(async () => messagesFixture);
    inboxApi.listConversations = async () => [firstConversation, secondChat];

    renderInbox(inboxApi, {
      ...notificationsApi,
      list: async () => ({ notifications: [], total: 0 }),
    });

    const draftField = await screen.findByLabelText("Reply draft");
    await user.type(draftField, "Keep this follow-up");
    expect(draftField).toHaveValue("Keep this follow-up");

    await user.click(screen.getByRole("link", { name: /Localize checkout/ }));
    expect(screen.getByLabelText("Reply draft")).toHaveValue("");

    await user.click(screen.getByRole("link", { name: /Translate homepage hero copy/ }));
    expect(screen.getByLabelText("Reply draft")).toHaveValue("Keep this follow-up");
  });

  it("shows not found for a chat the reader cannot open", async () => {
    navigation.conversationId = "conv_private";
    navigation.pathname = "/org/acme/inbox/conv_private";
    const listMessages = vi.fn(async () => messagesFixture);
    const getConversation = vi.fn(async () => null);

    renderInbox(createInboxApi(listMessages, getConversation));

    expect(await screen.findByText("Chat not found")).toBeInTheDocument();
    expect(getConversation).toHaveBeenCalledWith("acme", "conv_private");
    expect(screen.queryByText("Select a conversation to view details")).not.toBeInTheDocument();
  });

  it("opens a linked chat that is not in the loaded list", async () => {
    navigation.conversationId = "conv_older";
    navigation.pathname = "/org/acme/inbox/conv_older";
    const getConversation = vi.fn(async () => ({
      ...firstConversation,
      id: "conv_older",
      title: "Older chat from a teammate",
    }));

    renderInbox(createInboxApi(async () => messagesFixture, getConversation));

    expect(await screen.findByText("Older chat from a teammate")).toBeInTheDocument();
    expect(screen.queryByText("Chat not found")).not.toBeInTheDocument();
  });

  it("says so when the linked notification is gone or no longer the reader's to see", async () => {
    navigation.conversationId = undefined;
    navigation.notificationId = "notification_gone";
    navigation.pathname = "/org/acme/inbox/notifications/notification_gone";
    const getById = vi.fn(async () => null);
    const markRead = vi.fn<InboxNotificationsApi["markRead"]>();

    renderInbox(
      createInboxApi(async () => messagesFixture),
      { ...notificationsApi, getById, markRead },
    );

    expect(
      await screen.findByRole("region", { name: "Notification not found" }),
    ).toBeInTheDocument();
    expect(getById).toHaveBeenCalledWith("acme", "notification_gone");
    expect(markRead).not.toHaveBeenCalled();
    // The rest of the inbox still works.
    expect(screen.getByRole("link", { name: /Checkout CTA tone feels off/i })).toBeInTheDocument();
  });

  it("offers a retry when a linked notification fails to load", async () => {
    const user = userEvent.setup();
    const notification = { ...issueNotificationsFixture[0]!, id: "notification_flaky" };
    navigation.conversationId = undefined;
    navigation.notificationId = notification.id;
    navigation.pathname = `/org/acme/inbox/notifications/${notification.id}`;
    const getById = vi
      .fn<InboxNotificationsApi["getById"]>()
      .mockRejectedValueOnce(new Error("Failed to load notification"))
      .mockResolvedValue(notification);

    renderInbox(
      createInboxApi(async () => messagesFixture),
      {
        ...notificationsApi,
        getById,
        markRead: vi.fn(async () => ({ id: notification.id, readAt: new Date().toISOString() })),
      },
    );

    expect(await screen.findByText("Couldn't load this notification.")).toBeInTheDocument();
    expect(screen.queryByText("Notification not found")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(`Issue panel: ${notification.issueId}`)).toBeInTheDocument();
  });

  it("offers a retry when a linked chat fails to load", async () => {
    const user = userEvent.setup();
    navigation.conversationId = "conv_flaky";
    navigation.pathname = "/org/acme/inbox/conv_flaky";
    const getConversation = vi
      .fn<InboxApi["getConversation"]>()
      .mockRejectedValueOnce(new Error("Failed to load conversation"))
      .mockResolvedValueOnce({ ...firstConversation, id: "conv_flaky", title: "Flaky chat" });

    renderInbox(createInboxApi(async () => messagesFixture, getConversation));

    expect(await screen.findByText("Couldn't load this chat.")).toBeInTheDocument();
    expect(screen.queryByText("Select a conversation to view details")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Flaky chat")).toBeInTheDocument();
    expect(getConversation).toHaveBeenCalledTimes(2);
  });
});
