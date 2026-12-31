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
import { useKeptFilters } from "@/components/app-shell/store/use-kept-filters";
import { useParams, usePathname, useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { buildChatTurnControls } from "@/components/app-shell/chat-dock/chat-dock-turn-controls";
import { getChatStreamController } from "@/components/app-shell/chat-dock/chat-stream-controllers";
import { isInboxNewRequestPath } from "@/components/app-shell/navigation-config";
import { normalizeAppLocale } from "@/lib/app-i18n/locales";
import { apiClient } from "@/lib/api-client-instance";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import { InboxPageStoreProvider, useInboxPageStore } from "../store/inbox-page-store-context";
import { conversationPanelMessages } from "@/packages/inbox/following-conversations/conversation-panel.messages";
import { createInboxApi, type InboxApi } from "./inbox-api";
import { buildInboxIndexItems } from "@/packages/inbox/browsing-inbox/inbox-list-grouping";
import {
  inboxSelectionsEqual,
  resolveInboxSelection,
  rowSelection,
  type InboxListItemSelection,
  type InboxSelection,
} from "@/packages/inbox/browsing-inbox/inbox-selection";
import {
  createInboxNotificationsApi,
  notificationsQueryKey,
  notificationsUnreadCountQueryKey,
  type InboxNotificationsApi,
} from "./inbox-notifications-api";
import {
  groupInboxIndexItems,
  relatedJobNotifications,
  sectionInboxRows,
} from "@/packages/inbox/browsing-inbox/inbox-list-grouping";
import { InboxPageView, type InboxItemHref } from "./inbox-page-view";
import { InboxSavedViews } from "./inbox-saved-views";
import type {
  InboxCurrentUser,
  SendMessageOptions,
  StreamedAssistantMessage,
} from "@/packages/inbox/following-conversations/conversation";

const NOTIFICATIONS_PAGE_SIZE = 50;
const MARK_READ_CONCURRENCY = 4;

function conversationsQueryKey(organizationSlug: string) {
  return ["conversations", organizationSlug] as const;
}

function conversationDetailQueryKey(organizationSlug: string, conversationId: string) {
  return ["conversation", organizationSlug, conversationId] as const;
}

function messagesQueryKey(conversationId: string) {
  return ["conversation-messages", conversationId] as const;
}

function jobsQueryKey(conversationId: string) {
  return ["conversation-jobs", conversationId] as const;
}

function notificationDetailQueryKey(organizationSlug: string, notificationId: string) {
  return ["issue-notification", organizationSlug, notificationId] as const;
}

export function InboxPageContent({
  currentUser,
  organizationSlug,
  canDeleteQueries = false,
  inboxApi: injectedInboxApi,
  notificationsApi: injectedNotificationsApi,
}: {
  currentUser: InboxCurrentUser;
  organizationSlug: string;
  canDeleteQueries?: boolean;
  inboxApi?: InboxApi;
  notificationsApi?: InboxNotificationsApi;
}) {
  const { client: goSvcClient } = useGoSvcClient();
  const notificationsApi = useMemo(
    () => injectedNotificationsApi ?? createInboxNotificationsApi(goSvcClient.inbox),
    [goSvcClient, injectedNotificationsApi],
  );
  const inboxApi = useMemo(
    () =>
      injectedInboxApi ?? createInboxApi(apiClient, goSvcClient.conversation, goSvcClient.devTools),
    [goSvcClient, injectedInboxApi],
  );

  return (
    <InboxPageStoreProvider organizationSlug={organizationSlug}>
      <InboxPageContentObserver
        currentUser={currentUser}
        organizationSlug={organizationSlug}
        canDeleteQueries={canDeleteQueries}
        inboxApi={inboxApi}
        notificationsApi={notificationsApi}
      />
    </InboxPageStoreProvider>
  );
}

const InboxPageContentObserver = observer(function InboxPageContentObserver({
  currentUser,
  organizationSlug,
  canDeleteQueries,
  inboxApi: injectedInboxApi,
  notificationsApi: injectedNotificationsApi,
}: {
  currentUser: InboxCurrentUser;
  organizationSlug: string;
  canDeleteQueries: boolean;
  inboxApi: InboxApi;
  notificationsApi: InboxNotificationsApi;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const intl = useIntl();
  const queryClient = useQueryClient();
  const store = useInboxPageStore();
  const urlConversationId = params?.conversationId as string | undefined;
  const urlNotificationId = params?.notificationId as string | undefined;
  const composeNew = isInboxNewRequestPath(pathname);
  const itemHref: InboxItemHref = useCallback(
    (item) => {
      const path =
        item.kind === "notification"
          ? `/org/${organizationSlug}/inbox/notifications/${item.id}`
          : `/org/${organizationSlug}/inbox/${item.id}`;
      const locale = normalizeAppLocale(pathname.split("/")[1] ?? "");
      return locale ? `/${locale}${path}` : path;
    },
    [organizationSlug, pathname],
  );
  const { chatDock } = useAppShellStore();
  const streamController = getChatStreamController(organizationSlug, chatDock);

  const conversationsQuery = useQuery({
    queryKey: conversationsQueryKey(organizationSlug),
    queryFn: () => injectedInboxApi.listConversations(organizationSlug),
  });

  const notificationsQuery = useInfiniteQuery({
    queryKey: notificationsQueryKey(organizationSlug),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const result = await injectedNotificationsApi.list(organizationSlug, {
        limit: NOTIFICATIONS_PAGE_SIZE,
        offset: pageParam,
      });
      return result;
    },
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.notifications.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
  });

  const unreadCountQuery = useQuery({
    queryKey: notificationsUnreadCountQueryKey(organizationSlug),
    queryFn: () => injectedNotificationsApi.unreadCount(organizationSlug),
    refetchInterval: 45_000,
  });

  useKeptFilters("inbox", store.filters, (kept) => store.setFilters(kept));
  const conversations = useMemo(() => conversationsQuery.data ?? [], [conversationsQuery.data]);
  // Pages go by offset, so a notification that arrives between two of them moves the last row of
  // one page to the start of the next. Each is listed once.
  const notifications = useMemo(() => {
    const loaded = notificationsQuery.data?.pages.flatMap((page) => page.notifications) ?? [];
    return [...new Map(loaded.map((notification) => [notification.id, notification])).values()];
  }, [notificationsQuery.data?.pages]);
  const notificationsTotal = notificationsQuery.data?.pages[0]?.total ?? notifications.length;

  // With nothing in the URL, the first row of the list opens: what needs the reader, then the newest.
  // It stays open when something newer arrives, so a half-written reply doesn't lose its place.
  const listsSettled = !conversationsQuery.isLoading && !notificationsQuery.isLoading;
  const timeZone = displayTimeZone(intl);
  const [firstItem, setFirstItem] = useState<InboxListItemSelection | null>(null);
  const firstItemIsListed =
    firstItem?.kind === "conversation"
      ? conversations.some(({ id }) => id === firstItem.id)
      : notifications.some(({ id }) => id === firstItem?.id);
  if (listsSettled && !firstItemIsListed) {
    const rows = groupInboxIndexItems(buildInboxIndexItems(conversations, notifications));
    const row = sectionInboxRows(rows, timeZone)[0]?.rows[0];
    if (row) setFirstItem(rowSelection(row));
  }

  const urlSelection: InboxSelection = useMemo(
    () =>
      resolveInboxSelection({
        composeNew,
        urlConversationId,
        urlNotificationId,
        firstConversationId: firstItem?.kind === "conversation" ? firstItem.id : undefined,
        firstNotificationId: firstItem?.kind === "notification" ? firstItem.id : undefined,
      }),
    [composeNew, firstItem, urlConversationId, urlNotificationId],
  );
  const selection = store.pendingSelection ?? urlSelection;

  useEffect(() => {
    if (
      store.pendingSelection !== undefined &&
      inboxSelectionsEqual(store.pendingSelection, urlSelection)
    ) {
      store.clearPendingSelection();
    }
  }, [store, store.pendingSelection, urlSelection]);

  useEffect(() => {
    const onPopState = () => {
      store.clearPendingSelection();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [store]);

  const selectedConversationId = selection?.kind === "conversation" ? selection.id : "";
  const selectedNotificationId = selection?.kind === "notification" ? selection.id : "";
  const selectedReplyDraft =
    selection?.kind === "conversation" ? store.getReplyDraft(selection.id) : undefined;
  const composerDraft =
    selection?.kind === "new" ? store.composeDraft : (selectedReplyDraft?.text ?? "");

  const selectedConversationFromList = useMemo(
    () => conversations.find((conversation) => conversation.id === selectedConversationId),
    [conversations, selectedConversationId],
  );
  // A linked chat may be older than the loaded list, or not readable at all: ask for it by id.
  const selectedConversationQuery = useQuery({
    queryKey: conversationDetailQueryKey(organizationSlug, selectedConversationId),
    queryFn: () => injectedInboxApi.getConversation(organizationSlug, selectedConversationId),
    enabled:
      selection?.kind === "conversation" &&
      !!selectedConversationId &&
      conversationsQuery.isSuccess &&
      !selectedConversationFromList,
  });
  const selectedConversation =
    selectedConversationFromList ?? selectedConversationQuery.data ?? undefined;
  const selectedConversationNotFound =
    !selectedConversationFromList && selectedConversationQuery.data === null;
  const selectedNotificationFromList = useMemo(
    () => notifications.find((notification) => notification.id === selectedNotificationId),
    [notifications, selectedNotificationId],
  );
  const selectedNotificationQuery = useQuery({
    queryKey: notificationDetailQueryKey(organizationSlug, selectedNotificationId),
    queryFn: () => injectedNotificationsApi.getById(organizationSlug, selectedNotificationId),
    enabled:
      selection?.kind === "notification" &&
      !!selectedNotificationId &&
      !selectedNotificationFromList,
  });
  const selectedNotification =
    selectedNotificationFromList ?? selectedNotificationQuery.data ?? undefined;
  const markReadAttemptedNotificationIdRef = useRef<string | null>(null);

  const messagesQuery = useQuery({
    queryKey: messagesQueryKey(selectedConversationId),
    queryFn: () => injectedInboxApi.listMessages(organizationSlug, selectedConversationId),
    enabled:
      selection?.kind === "conversation" &&
      !!selectedConversationId &&
      !selectedConversationNotFound,
  });

  const jobsQuery = useQuery({
    queryKey: jobsQueryKey(selectedConversationId),
    queryFn: () => injectedInboxApi.listLinkedJobs(organizationSlug, selectedConversationId),
    enabled:
      selection?.kind === "conversation" &&
      !!selectedConversationId &&
      !selectedConversationNotFound,
  });

  const streamSnapshot =
    selection?.kind === "conversation" && selectedConversationId
      ? streamController.getSnapshot(selectedConversationId)
      : null;
  const isStreaming = Boolean(
    selection?.kind === "conversation" &&
    selectedConversationId &&
    (streamController.isStreaming(selectedConversationId) ||
      streamSnapshot?.status === "streaming"),
  );
  const streamedAssistant: StreamedAssistantMessage | null = streamSnapshot
    ? {
        conversationId: streamSnapshot.conversationId,
        responseToMessageId: streamSnapshot.responseToMessageId,
        message: streamSnapshot.message,
        status: streamSnapshot.status,
        aiCreditExhausted: streamSnapshot.aiCreditExhausted,
      }
    : null;

  const sendMessageMutation = useMutation({
    mutationFn: (
      input: {
        text: string;
        files: File[];
      } & SendMessageOptions,
    ) => injectedInboxApi.sendMessage(organizationSlug, selectedConversationId, input),
    onSuccess: () => {
      void messagesQuery.refetch();
      void conversationsQuery.refetch();
    },
  });

  const createConversationMutation = useMutation({
    mutationFn: (
      input: {
        text: string;
        files: File[];
      } & SendMessageOptions,
    ) => injectedInboxApi.createConversation(organizationSlug, input),
  });

  const markReadMutation = useMutation({
    // A task's notifications show as one row, so opening it marks every unread one read. A few
    // at a time, and each on its own: one failure must not hide the others' success.
    mutationFn: async (notificationIds: string[]) => {
      const results = await mapWithConcurrency(
        notificationIds,
        MARK_READ_CONCURRENCY,
        async (notificationId) => {
          try {
            await injectedNotificationsApi.markRead(organizationSlug, notificationId);
            return true;
          } catch {
            return false;
          }
        },
      );
      const failed = results.filter((succeeded) => !succeeded).length;
      if (failed > 0) {
        throw new Error(`Couldn't mark ${failed} of ${notificationIds.length} notifications read`);
      }
    },
    // Refresh even after a failure: the requests that succeeded have changed what is unread.
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationsQueryKey(organizationSlug) }),
        queryClient.invalidateQueries({
          queryKey: notificationsUnreadCountQueryKey(organizationSlug),
        }),
        queryClient.invalidateQueries({
          queryKey: ["issue-notification", organizationSlug],
        }),
      ]);
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => injectedNotificationsApi.markAllRead(organizationSlug),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationsQueryKey(organizationSlug) }),
        queryClient.invalidateQueries({
          queryKey: notificationsUnreadCountQueryKey(organizationSlug),
        }),
        queryClient.invalidateQueries({
          queryKey: ["issue-notification", organizationSlug],
        }),
      ]);
    },
  });

  const failure = useFailureNotice();
  // The open conversation can change before its failure arrives.
  const openChat = selection?.kind === "new" ? "new" : selectedConversationId;
  const [failedChat, setFailedChat] = useState("");
  const { show: showFailure, clear: clearFailure } = failure;
  const mutateAsync = sendMessageMutation.mutateAsync;
  const createConversationAsync = createConversationMutation.mutateAsync;
  const onSendMessage = useCallback(
    async (text: string, files: File[], options?: SendMessageOptions) => {
      clearFailure();
      // The agent is still answering: hold the message and send it when the turn ends.
      if (
        selection?.kind === "conversation" &&
        selectedConversationId &&
        streamController.isStreaming(selectedConversationId)
      ) {
        chatDock.enqueueMessage(selectedConversationId, { text, files, options });
        store.setReplyDraft(selectedConversationId, { text: "" });
        return;
      }

      if (selection?.kind === "new") {
        try {
          const result = await createConversationAsync({ text, files, ...options });
          store.resetComposeDraft();
          await queryClient.invalidateQueries({
            queryKey: conversationsQueryKey(organizationSlug),
          });
          store.setPendingSelection({ kind: "conversation", id: result.conversation.id });
          startTransition(() => {
            router.push(`/org/${organizationSlug}/inbox/${result.conversation.id}`);
          });
        } catch (error) {
          setFailedChat(openChat);
          showFailure(intl.formatMessage(conversationPanelMessages.createFailed));
          throw error;
        }
        return;
      }

      try {
        await mutateAsync({ text, files, ...options });
      } catch (error) {
        setFailedChat(openChat);
        showFailure(intl.formatMessage(chatDockMessages.sendFailed));
        throw error;
      }
    },
    [
      chatDock,
      clearFailure,
      createConversationAsync,
      intl,
      openChat,
      showFailure,
      mutateAsync,
      organizationSlug,
      queryClient,
      router,
      selectedConversationId,
      selection,
      store,
      streamController,
    ],
  );

  const onSelectItem = useCallback(
    (item: InboxListItemSelection) => {
      // Opening the open row again retries marking it read, if an earlier attempt failed.
      if (item.kind === "notification" && item.id === urlNotificationId) {
        markReadAttemptedNotificationIdRef.current = null;
      }
      store.setPendingSelection(item);
    },
    [store, urlNotificationId],
  );

  const onDeletedQuery = useCallback(() => {
    store.clearPendingSelection();
    startTransition(() => {
      router.push(`/org/${organizationSlug}/inbox`);
    });
  }, [router, organizationSlug, store]);

  const onMarkAllRead = useCallback(() => {
    markAllReadMutation.mutate();
  }, [markAllReadMutation]);

  const onMarkRead = (notificationIds: string[]) => markReadMutation.mutate(notificationIds);

  const onLoadMoreNotifications = useCallback(() => {
    void notificationsQuery.fetchNextPage();
  }, [notificationsQuery]);

  const messages = messagesQuery.data ?? [];
  const jobs = jobsQuery.data ?? [];
  const lastMessage = messages.at(-1);
  const isSparseInbox =
    !conversationsQuery.isLoading &&
    !notificationsQuery.isLoading &&
    buildInboxIndexItems(conversations, notifications).length <= 1;
  const hasMoreNotifications =
    notifications.length < notificationsTotal && notificationsQuery.hasNextPage;

  useEffect(() => {
    if (
      selection?.kind !== "conversation" ||
      !selectedConversationId ||
      !messagesQuery.isSuccess ||
      lastMessage?.senderType !== "user" ||
      !streamController.shouldAutoTriggerResponse(selectedConversationId, lastMessage.id)
    ) {
      return;
    }

    void streamController.start({
      conversationId: selectedConversationId,
      responseToMessageId: lastMessage.id,
      text: lastMessage.text,
    });
  }, [
    lastMessage?.id,
    lastMessage?.senderType,
    lastMessage?.text,
    messagesQuery.isSuccess,
    selectedConversationId,
    selection?.kind,
    streamController,
  ]);

  useEffect(() => {
    if (markReadAttemptedNotificationIdRef.current !== urlNotificationId) {
      markReadAttemptedNotificationIdRef.current = null;
    }
  }, [urlNotificationId]);

  useEffect(() => {
    if (
      !urlNotificationId ||
      !selectedNotification ||
      markReadMutation.isPending ||
      markReadAttemptedNotificationIdRef.current === urlNotificationId
    ) {
      return;
    }
    const unreadIds = relatedJobNotifications(notifications, selectedNotification)
      .filter((notification) => !notification.readAt)
      .map((notification) => notification.id);
    if (!selectedNotification.readAt && !unreadIds.includes(selectedNotification.id)) {
      unreadIds.push(selectedNotification.id);
    }
    if (unreadIds.length === 0) {
      return;
    }
    markReadAttemptedNotificationIdRef.current = urlNotificationId;
    markReadMutation.mutate(unreadIds);
  }, [urlNotificationId, selectedNotification, notifications, markReadMutation]);

  // Kept between renders, because the list renders again only when its props change.
  const { filters } = store;
  const savedViews = useMemo(
    () => (
      <InboxSavedViews
        organizationSlug={organizationSlug}
        filters={filters}
        onOpen={(opened) => store.setFilters(opened)}
      />
    ),
    [organizationSlug, store, filters],
  );

  return (
    <InboxPageView
      conversations={conversations}
      conversationsIsError={conversationsQuery.isError}
      conversationsIsLoading={conversationsQuery.isLoading}
      currentUser={currentUser}
      draft={composerDraft}
      draftProjectId={selectedReplyDraft?.projectId}
      draftRepositoryKey={selectedReplyDraft?.repositoryKey}
      filters={filters}
      savedViews={savedViews}
      hasMoreNotifications={hasMoreNotifications}
      isLoadingMoreNotifications={notificationsQuery.isFetchingNextPage}
      isSending={sendMessageMutation.isPending || createConversationMutation.isPending}
      isSparseInbox={isSparseInbox}
      isStreaming={isStreaming}
      jobs={jobs}
      jobsIsLoading={jobsQuery.isLoading}
      messages={messages}
      messagesIsLoading={messagesQuery.isLoading || selectedConversationQuery.isLoading}
      selectedConversationNotFound={selectedConversationNotFound}
      onRetrySelectedConversation={
        !selectedConversationFromList && selectedConversationQuery.isError
          ? () => void selectedConversationQuery.refetch()
          : undefined
      }
      itemHref={itemHref}
      listHref={`/org/${organizationSlug}/inbox`}
      itemOpen={Boolean(
        store.pendingSelection || composeNew || urlConversationId || urlNotificationId,
      )}
      notifications={notifications}
      notificationsIsError={notificationsQuery.isError}
      notificationsIsLoading={notificationsQuery.isLoading}
      onDraftChange={(draft) => {
        if (selection?.kind === "new") {
          store.setComposeDraft(draft);
          return;
        }
        if (selection?.kind === "conversation") {
          store.setReplyDraft(selection.id, { text: draft });
        }
      }}
      onDraftProjectChange={(projectId) => {
        if (selection?.kind === "conversation") {
          store.setReplyDraft(selection.id, { projectId });
        }
      }}
      onDraftRepositoryChange={(repositoryKey) => {
        if (selection?.kind === "conversation") {
          store.setReplyDraft(selection.id, { repositoryKey });
        }
      }}
      onFiltersChange={(nextFilters) => store.setFilters(nextFilters)}
      onLoadMoreNotifications={onLoadMoreNotifications}
      onMarkAllRead={onMarkAllRead}
      onMarkRead={onMarkRead}
      onSelectItem={onSelectItem}
      onDeletedQuery={onDeletedQuery}
      canDeleteQueries={canDeleteQueries}
      onSendMessage={onSendMessage}
      organizationSlug={organizationSlug}
      selectedConversation={selectedConversation}
      selectedNotification={selectedNotification}
      selectedNotificationIsLoading={
        selection?.kind === "notification" &&
        !selectedNotification &&
        (selectedNotificationQuery.isLoading || selectedNotificationQuery.isFetching)
      }
      onRetrySelectedNotification={
        !selectedNotification && selectedNotificationQuery.isError
          ? () => void selectedNotificationQuery.refetch()
          : undefined
      }
      selection={selection}
      chatFailure={failedChat === openChat ? failure.notice : null}
      streamedAssistant={streamedAssistant}
      turnControls={
        selection?.kind === "conversation" && selectedConversationId
          ? buildChatTurnControls({
              conversationId: selectedConversationId,
              store: chatDock,
              streamController,
              onEditText: (text) => store.setReplyDraft(selectedConversationId, { text }),
              onStopFailed: () => {
                setFailedChat(openChat);
                showFailure(intl.formatMessage(chatDockMessages.stopFailed));
              },
            })
          : undefined
      }
      unreadNotificationCount={unreadCountQuery.data ?? 0}
    />
  );
});
