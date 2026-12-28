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
import { makeAutoObservable, observableRef, observableShallow } from "mobx";
import type { UIMessage } from "ai";

import { PictureChatStore, type ChatPicture } from "./picture-chat-store";

import {
  CHAT_DOCK_MAX_CONCURRENT_STREAMS,
  readChatDockState,
  writeChatDockState,
  type ChatDockStorage,
  type ChatDockStreamStatus,
  type PersistedChatDockState,
  type PersistedChatDockStreamSnapshot,
  type PersistedChatDockTab,
} from "./chat-dock-persistence";

export type ChatDockStreamSnapshot = {
  conversationId: string;
  responseToMessageId: string;
  message: UIMessage;
  status: Exclude<ChatDockStreamStatus, "idle">;
  /** Set when the server refused the reply because the workspace's AI credit is used up. */
  aiCreditExhausted?: boolean;
};

export type ChatDockTab = {
  id: string;
  title: string;
  draft: string;
  isPending: boolean;
  isStreaming: boolean;
  streamSnapshot: ChatDockStreamSnapshot | null;
  lastError: string | null;
};

/** What the composer attaches to a message besides its text and files. */
export type ChatDockSendOptions = {
  projectId?: string;
  repositoryFullName?: string;
  repositoryProvider?: "github" | "gitlab" | "bitbucket";
  /** Every selected repository as `provider:fullName`, the main one first. */
  repositoryKeys?: string[];
};

/**
 * A message the user sent while the agent was still answering. It is sent when the turn ends,
 * unless the user stopped the turn. Kept in memory only: attached files cannot be persisted.
 */
export type QueuedChatMessage = {
  id: string;
  text: string;
  files: File[];
  options?: ChatDockSendOptions;
  /** The string focused when the person sent it, which may not be the one focused when it goes. */
  pageContext?: ChatDockPageContext | null;
};

function createQueuedMessageId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `queued-${crypto.randomUUID()}`;
  }

  return `queued-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Ephemeral page-scoped context for suggestion pills and chat messages. Not persisted. */
export type ChatDockPageContext = {
  kind: "content-editor-segment";
  segmentId: string;
  key: string;
  sourceText: string;
  contextLabel?: string;
  sourcePath?: string;
  sourceLocale?: string;
  targetLocale?: string;
  projectId?: string;
  projectName?: string;
  projectSource?: "native" | "external_tms";
  externalProviderKind?: string | null;
  /** The numbered texts, when the string is an image or a video. */
  picture?: ChatPicture;
};

export function resolveChatDockMessageProjectId(input: {
  explicitProjectId?: string;
  pageContext: ChatDockPageContext | null;
  isPending: boolean;
  conversationProjectId: string | null | undefined;
}) {
  if (input.explicitProjectId) {
    return input.explicitProjectId;
  }

  // Existing conversations: only auto-attach when the row is loaded and unscoped.
  // `undefined` means the conversation list/row is still loading — do not guess.
  // A non-null projectId means the conversation is already scoped — do not reassign.
  if (!input.isPending && input.conversationProjectId !== null) {
    return undefined;
  }

  return input.pageContext?.projectId;
}

/** Kept in `lastError` when a reply failed. The panel shows it in the person's language. */
export const CHAT_REPLY_FAILED = "Sorry, I encountered an error while generating a response.";

/** Mirror a live stream snapshot onto tab fields, including error banner state. */
function applyStreamSnapshotToTab(tab: ChatDockTab, snapshot: ChatDockStreamSnapshot | null) {
  tab.streamSnapshot = snapshot;
  tab.isStreaming = snapshot?.status === "streaming";
  if (snapshot?.aiCreditExhausted) {
    // The refusal is shown in the conversation, where the reply would have been.
    tab.lastError = null;
  } else if (snapshot?.status === "error") {
    tab.lastError = CHAT_REPLY_FAILED;
  } else if (snapshot?.status === "complete") {
    tab.lastError = null;
  }
}

function createPendingTabId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pending-${crypto.randomUUID()}`;
  }

  return `pending-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toPersistedSnapshot(
  snapshot: ChatDockStreamSnapshot | null,
): PersistedChatDockStreamSnapshot | null {
  if (!snapshot) {
    return null;
  }

  return {
    conversationId: snapshot.conversationId,
    responseToMessageId: snapshot.responseToMessageId,
    message: {
      id: snapshot.message.id,
      role: "assistant",
      parts: snapshot.message.parts as unknown[],
    },
    status: snapshot.status,
  };
}

function fromPersistedSnapshot(
  snapshot: PersistedChatDockStreamSnapshot | null,
): ChatDockStreamSnapshot | null {
  if (!snapshot) {
    return null;
  }

  return {
    conversationId: snapshot.conversationId,
    responseToMessageId: snapshot.responseToMessageId,
    message: {
      id: snapshot.message.id,
      role: "assistant",
      parts: snapshot.message.parts as UIMessage["parts"],
    },
    status: snapshot.status,
  };
}

function fromPersistedTab(tab: PersistedChatDockTab): ChatDockTab {
  return {
    id: tab.id,
    title: tab.title,
    draft: tab.draft,
    isPending: tab.isPending,
    isStreaming: tab.isStreaming,
    streamSnapshot: fromPersistedSnapshot(tab.streamSnapshot),
    lastError: tab.lastError,
  };
}

export class ChatDockStore {
  organizationSlug = "";
  tabs: ChatDockTab[] = [];
  activeTabId: string | null = null;
  panelOpen = false;
  hydrated = false;
  pageContext: ChatDockPageContext | null = null;
  /** What people asked about the images and videos in the content editor. */
  readonly pictures = new PictureChatStore();
  /**
   * Live stream snapshots keyed by conversation id. Ephemeral — not persisted.
   * Dock tabs mirror these when open; inbox reads them without creating tabs.
   */
  streamsByConversationId: Record<string, ChatDockStreamSnapshot> = {};
  /** Follow-ups waiting for the running turn, keyed by conversation id. Not persisted. */
  queuedMessagesByConversationId: Record<string, QueuedChatMessage[]> = {};
  /** Conversations whose turn the user asked to stop and that have not ended yet. */
  stoppingConversationIds: Record<string, true> = {};

  private storage: ChatDockStorage | undefined;

  constructor({ storage }: { storage?: ChatDockStorage } = {}) {
    this.storage = storage;
    makeAutoObservable(
      this,
      {
        tabs: observableShallow,
        pageContext: observableRef,
        pictures: false,
        streamsByConversationId: observableRef,
        queuedMessagesByConversationId: observableRef,
        stoppingConversationIds: observableRef,
      },
      { autoBind: true },
    );
  }

  get activeTab(): ChatDockTab | null {
    return this.tabs.find((tab) => tab.id === this.activeTabId) ?? null;
  }

  /** The page as it goes with a message: with the open picture, if that is the string in focus. */
  get messageContext(): ChatDockPageContext | null {
    const page = this.pageContext;
    const picture = this.pictures.open;
    if (!page || !picture || picture.segmentId !== page.segmentId) return page;
    return { ...page, targetLocale: picture.targetLocale, picture };
  }

  get hasTabs() {
    return this.tabs.length > 0;
  }

  get streamingCount() {
    return Object.values(this.streamsByConversationId).filter(
      (snapshot) => snapshot.status === "streaming",
    ).length;
  }

  get canStartStream() {
    return this.streamingCount < CHAT_DOCK_MAX_CONCURRENT_STREAMS;
  }

  getStreamSnapshot(conversationId: string): ChatDockStreamSnapshot | null {
    return this.streamsByConversationId[conversationId] ?? null;
  }

  getQueuedMessages(conversationId: string): QueuedChatMessage[] {
    return this.queuedMessagesByConversationId[conversationId] ?? [];
  }

  isStopping(conversationId: string) {
    return conversationId in this.stoppingConversationIds;
  }

  enqueueMessage(conversationId: string, message: Omit<QueuedChatMessage, "id">) {
    const queued: QueuedChatMessage = { ...message, id: createQueuedMessageId() };
    this.queuedMessagesByConversationId = {
      ...this.queuedMessagesByConversationId,
      [conversationId]: [...this.getQueuedMessages(conversationId), queued],
    };
    return queued.id;
  }

  /** Removes a queued message and returns it, so the caller can put it back in the composer. */
  removeQueuedMessage(conversationId: string, messageId: string): QueuedChatMessage | null {
    const queue = this.getQueuedMessages(conversationId);
    const message = queue.find((entry) => entry.id === messageId) ?? null;
    if (message) {
      this.setQueue(
        conversationId,
        queue.filter((entry) => entry.id !== messageId),
      );
    }
    return message;
  }

  /** Takes the oldest queued message, which is the next one to send. */
  shiftQueuedMessage(conversationId: string): QueuedChatMessage | null {
    const [next, ...rest] = this.getQueuedMessages(conversationId);
    if (!next) {
      return null;
    }
    this.setQueue(conversationId, rest);
    return next;
  }

  /** Puts a message back at the front, for example after sending it failed. */
  requeueMessageFirst(conversationId: string, message: QueuedChatMessage) {
    this.setQueue(conversationId, [message, ...this.getQueuedMessages(conversationId)]);
  }

  setStopping(conversationId: string, stopping: boolean) {
    if (stopping === this.isStopping(conversationId)) {
      return;
    }
    if (stopping) {
      this.stoppingConversationIds = { ...this.stoppingConversationIds, [conversationId]: true };
      return;
    }
    const { [conversationId]: _removed, ...rest } = this.stoppingConversationIds;
    this.stoppingConversationIds = rest;
  }

  setOrganizationSlug(organizationSlug: string) {
    if (this.organizationSlug === organizationSlug && this.hydrated) {
      return;
    }

    this.organizationSlug = organizationSlug;
    this.hydrate();
  }

  hydrate() {
    const state = readChatDockState(this.organizationSlug, this.storage);
    this.applyPersistedState(state);
    this.streamsByConversationId = {};
    this.hydrated = true;
  }

  openNewTab() {
    const id = createPendingTabId();
    const tab: ChatDockTab = {
      id,
      title: "New chat",
      draft: "",
      isPending: true,
      isStreaming: false,
      streamSnapshot: null,
      lastError: null,
    };

    this.tabs = [...this.tabs, tab];
    this.activeTabId = id;
    this.panelOpen = true;
    this.persist();
    return id;
  }

  openTab(input: { id: string; title?: string }) {
    const existing = this.tabs.find((tab) => tab.id === input.id);
    if (existing) {
      this.activeTabId = existing.id;
      this.panelOpen = true;
      this.mirrorStreamToTab(existing.id);
      this.persist();
      return existing.id;
    }

    const liveStream = this.getStreamSnapshot(input.id);
    const tab: ChatDockTab = {
      id: input.id,
      title: input.title?.trim() || "Chat",
      draft: "",
      isPending: false,
      isStreaming: false,
      streamSnapshot: null,
      lastError: null,
    };
    applyStreamSnapshotToTab(tab, liveStream);

    this.tabs = [...this.tabs, tab];
    this.activeTabId = tab.id;
    this.panelOpen = true;
    this.persist();
    return tab.id;
  }

  selectTab(tabId: string) {
    if (!this.tabs.some((tab) => tab.id === tabId)) {
      return;
    }

    if (this.activeTabId === tabId && this.panelOpen) {
      this.panelOpen = false;
      this.persist();
      return;
    }

    this.activeTabId = tabId;
    this.panelOpen = true;
    this.persist();
  }

  closeTab(tabId: string) {
    const index = this.tabs.findIndex((tab) => tab.id === tabId);
    if (index < 0) {
      return;
    }

    const wasActive = this.activeTabId === tabId;
    this.tabs = this.tabs.filter((tab) => tab.id !== tabId);

    if (this.tabs.length === 0) {
      this.activeTabId = null;
      this.panelOpen = false;
      this.persist();
      return;
    }

    if (wasActive) {
      const next = this.tabs[Math.min(index, this.tabs.length - 1)];
      this.activeTabId = next?.id ?? null;
    }

    this.persist();
  }

  setPanelOpen(open: boolean) {
    if (!this.hasTabs) {
      this.panelOpen = false;
      this.persist();
      return;
    }

    this.panelOpen = open;
    this.persist();
  }

  togglePanel() {
    this.setPanelOpen(!this.panelOpen);
  }

  setDraft(tabId: string, draft: string) {
    this.updateTab(tabId, (tab) => {
      tab.draft = draft;
    });
  }

  setPageContext(context: ChatDockPageContext | null) {
    this.pageContext = context;
  }

  clearPageContext() {
    this.pageContext = null;
  }

  setTitle(tabId: string, title: string) {
    this.updateTab(tabId, (tab) => {
      tab.title = title.trim() || tab.title;
    });
  }

  setLastError(tabId: string, error: string | null) {
    this.updateTab(tabId, (tab) => {
      tab.lastError = error;
    });
  }

  promotePendingTab(pendingId: string, conversationId: string, title?: string) {
    if (!this.tabs.some((entry) => entry.id === pendingId)) {
      return;
    }

    if (this.activeTabId === pendingId) {
      this.activeTabId = conversationId;
    }

    this.updateTab(pendingId, (tab) => {
      tab.id = conversationId;
      tab.isPending = false;
      if (title?.trim()) {
        tab.title = title.trim();
      } else if (tab.title === "New chat" && tab.draft.trim()) {
        tab.title = tab.draft.trim().slice(0, 48);
      }
    });
  }

  setStreamSnapshot(conversationId: string, snapshot: ChatDockStreamSnapshot | null) {
    if (snapshot) {
      this.pictures.readReply(snapshot);
      this.streamsByConversationId = {
        ...this.streamsByConversationId,
        [conversationId]: snapshot,
      };
    } else {
      this.removeConversationStream(conversationId);
    }

    this.updateTab(conversationId, (tab) => {
      applyStreamSnapshotToTab(tab, snapshot);
    });
  }

  /**
   * Marks an existing snapshot as streaming or complete.
   * Prefer `setStreamSnapshot` to start a stream — `markStreaming(true)` is a no-op when no snapshot exists.
   */
  markStreaming(conversationId: string, isStreaming: boolean) {
    const current = this.getStreamSnapshot(conversationId);
    if (!isStreaming && current?.status === "streaming") {
      this.streamsByConversationId = {
        ...this.streamsByConversationId,
        [conversationId]: {
          ...current,
          status: "complete",
        },
      };
    } else if (isStreaming && current) {
      this.streamsByConversationId = {
        ...this.streamsByConversationId,
        [conversationId]: {
          ...current,
          status: "streaming",
        },
      };
    }

    this.updateTab(conversationId, (tab) => {
      tab.isStreaming = isStreaming;
      if (!isStreaming && tab.streamSnapshot?.status === "streaming") {
        tab.streamSnapshot = {
          ...tab.streamSnapshot,
          status: "complete",
        };
      }
    });
  }

  clearStreamSnapshot(conversationId: string) {
    this.removeConversationStream(conversationId);
    this.updateTab(conversationId, (tab) => {
      tab.streamSnapshot = null;
      tab.isStreaming = false;
    });
  }

  toPersistedState(): PersistedChatDockState {
    return {
      version: 1,
      organizationSlug: this.organizationSlug,
      activeTabId: this.activeTabId,
      panelOpen: this.panelOpen,
      tabs: this.tabs.map((tab) => ({
        id: tab.id,
        title: tab.title,
        draft: tab.draft,
        isPending: tab.isPending,
        isStreaming: tab.isStreaming,
        streamSnapshot: toPersistedSnapshot(tab.streamSnapshot),
        lastError: tab.lastError,
      })),
    };
  }

  private applyPersistedState(state: PersistedChatDockState) {
    this.tabs = state.tabs.map(fromPersistedTab);
    this.activeTabId = state.activeTabId;
    this.panelOpen = state.panelOpen;
  }

  private setQueue(conversationId: string, queue: QueuedChatMessage[]) {
    if (queue.length > 0) {
      this.queuedMessagesByConversationId = {
        ...this.queuedMessagesByConversationId,
        [conversationId]: queue,
      };
      return;
    }
    const { [conversationId]: _removed, ...rest } = this.queuedMessagesByConversationId;
    this.queuedMessagesByConversationId = rest;
  }

  private removeConversationStream(conversationId: string) {
    if (!(conversationId in this.streamsByConversationId)) {
      return;
    }

    const { [conversationId]: _removed, ...rest } = this.streamsByConversationId;
    this.streamsByConversationId = rest;
  }

  private mirrorStreamToTab(tabId: string) {
    const liveStream = this.getStreamSnapshot(tabId);
    this.updateTab(tabId, (tab) => {
      applyStreamSnapshotToTab(tab, liveStream);
    });
  }

  /** Changes a copy: whoever reads `activeTab` is only told about a different object. */
  private updateTab(tabId: string, mutate: (tab: ChatDockTab) => void) {
    const current = this.tabs.find((entry) => entry.id === tabId);
    if (!current) {
      return;
    }

    const tab = { ...current };
    mutate(tab);
    this.tabs = this.tabs.map((entry) => (entry === current ? tab : entry));
    this.persist();
  }

  private persist() {
    if (!this.organizationSlug) {
      return;
    }

    writeChatDockState(this.toPersistedState(), this.storage);
  }
}
