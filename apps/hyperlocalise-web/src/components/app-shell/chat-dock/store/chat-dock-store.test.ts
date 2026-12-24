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
import { autorun } from "mobx";
import { describe, expect, it } from "vite-plus/test";

import { CHAT_DOCK_MAX_CONCURRENT_STREAMS } from "./chat-dock-persistence";
import { ChatDockStore, resolveChatDockMessageProjectId } from "./chat-dock-store";

function createMemoryStorage() {
  const data: Record<string, string> = {};
  return {
    getItem(key: string) {
      return data[key] ?? null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
    removeItem(key: string) {
      delete data[key];
    },
  };
}

describe("ChatDockStore", () => {
  it("only applies CAT project context to new or unscoped conversations", () => {
    const pageContext = {
      kind: "content-editor-segment" as const,
      segmentId: "segment-1",
      key: "checkout.submit",
      sourceText: "Submit",
      projectId: "cat-project",
    };

    expect(
      resolveChatDockMessageProjectId({
        pageContext,
        isPending: true,
        conversationProjectId: undefined,
      }),
    ).toBe("cat-project");
    expect(
      resolveChatDockMessageProjectId({
        pageContext,
        isPending: false,
        conversationProjectId: null,
      }),
    ).toBe("cat-project");
    expect(
      resolveChatDockMessageProjectId({
        pageContext,
        isPending: false,
        conversationProjectId: undefined,
      }),
    ).toBeUndefined();
    expect(
      resolveChatDockMessageProjectId({
        pageContext,
        isPending: false,
        conversationProjectId: "existing-project",
      }),
    ).toBeUndefined();
    expect(
      resolveChatDockMessageProjectId({
        explicitProjectId: "selected-project",
        pageContext,
        isPending: false,
        conversationProjectId: "existing-project",
      }),
    ).toBe("selected-project");
  });

  it("opens, selects, and closes tabs", () => {
    const store = new ChatDockStore({ storage: createMemoryStorage() });
    store.setOrganizationSlug("acme");

    const pendingId = store.openNewTab();
    expect(store.tabs).toHaveLength(1);
    expect(store.activeTabId).toBe(pendingId);
    expect(store.panelOpen).toBe(true);

    store.openTab({ id: "conv_1", title: "Checkout" });
    expect(store.tabs).toHaveLength(2);
    expect(store.activeTabId).toBe("conv_1");

    store.selectTab("conv_1");
    expect(store.panelOpen).toBe(false);

    store.closeTab(pendingId);
    expect(store.tabs.map((tab) => tab.id)).toEqual(["conv_1"]);

    store.closeTab("conv_1");
    expect(store.hasTabs).toBe(false);
    expect(store.panelOpen).toBe(false);
  });

  it("persists and hydrates org-scoped state", () => {
    const storage = createMemoryStorage();
    const store = new ChatDockStore({ storage });
    store.setOrganizationSlug("acme");
    const pendingId = store.openNewTab();
    store.setDraft(pendingId, "Translate this");
    store.promotePendingTab(pendingId, "conv_99", "Translate this");

    const restored = new ChatDockStore({ storage });
    restored.setOrganizationSlug("acme");
    expect(restored.tabs).toHaveLength(1);
    expect(restored.tabs[0]?.id).toBe("conv_99");
    expect(restored.tabs[0]?.title).toBe("Translate this");
    expect(restored.activeTabId).toBe("conv_99");
    expect(restored.panelOpen).toBe(true);
  });

  it("tracks concurrent stream capacity", () => {
    const store = new ChatDockStore({ storage: createMemoryStorage() });
    store.setOrganizationSlug("acme");

    for (let index = 0; index < CHAT_DOCK_MAX_CONCURRENT_STREAMS; index += 1) {
      store.openTab({ id: `conv_${index}`, title: `Chat ${index}` });
      store.setStreamSnapshot(`conv_${index}`, {
        conversationId: `conv_${index}`,
        responseToMessageId: `msg_${index}`,
        message: { id: `stream-msg_${index}`, role: "assistant", parts: [] },
        status: "streaming",
      });
    }

    expect(store.streamingCount).toBe(CHAT_DOCK_MAX_CONCURRENT_STREAMS);
    expect(store.canStartStream).toBe(false);
  });

  it("stores stream snapshots without a dock tab and mirrors when opened", () => {
    const store = new ChatDockStore({ storage: createMemoryStorage() });
    store.setOrganizationSlug("acme");

    store.setStreamSnapshot("conv_1", {
      conversationId: "conv_1",
      responseToMessageId: "msg_1",
      message: { id: "stream-msg_1", role: "assistant", parts: [] },
      status: "streaming",
    });
    expect(store.hasTabs).toBe(false);
    expect(store.getStreamSnapshot("conv_1")?.status).toBe("streaming");
    expect(store.streamingCount).toBe(1);

    store.openTab({ id: "conv_1", title: "Chat" });
    expect(store.tabs[0]?.isStreaming).toBe(true);
    expect(store.tabs[0]?.streamSnapshot?.responseToMessageId).toBe("msg_1");

    store.clearStreamSnapshot("conv_1");
    expect(store.getStreamSnapshot("conv_1")).toBeNull();
    expect(store.tabs[0]?.streamSnapshot).toBeNull();
    expect(store.tabs[0]?.isStreaming).toBe(false);
  });

  it("propagates lastError when opening a tab over an error snapshot", () => {
    const store = new ChatDockStore({ storage: createMemoryStorage() });
    store.setOrganizationSlug("acme");

    store.setStreamSnapshot("conv_err", {
      conversationId: "conv_err",
      responseToMessageId: "msg_1",
      message: {
        id: "stream-msg_1",
        role: "assistant",
        parts: [
          { type: "text", text: "Sorry, I encountered an error while generating a response." },
        ],
      },
      status: "error",
    });
    expect(store.hasTabs).toBe(false);

    store.openTab({ id: "conv_err", title: "Chat" });
    expect(store.tabs[0]?.streamSnapshot?.status).toBe("error");
    expect(store.tabs[0]?.isStreaming).toBe(false);
    expect(store.tabs[0]?.lastError).toBe(
      "Sorry, I encountered an error while generating a response.",
    );
  });

  it("stores stream snapshots and clears them", () => {
    const store = new ChatDockStore({ storage: createMemoryStorage() });
    store.setOrganizationSlug("acme");
    store.openTab({ id: "conv_1", title: "Chat" });

    store.setStreamSnapshot("conv_1", {
      conversationId: "conv_1",
      responseToMessageId: "msg_1",
      message: { id: "stream-msg_1", role: "assistant", parts: [] },
      status: "streaming",
    });
    expect(store.tabs[0]?.isStreaming).toBe(true);
    expect(store.getStreamSnapshot("conv_1")?.status).toBe("streaming");

    store.clearStreamSnapshot("conv_1");
    expect(store.tabs[0]?.streamSnapshot).toBeNull();
    expect(store.tabs[0]?.isStreaming).toBe(false);
    expect(store.getStreamSnapshot("conv_1")).toBeNull();
  });

  it("tracks ephemeral page context without persisting it", () => {
    const storage = createMemoryStorage();
    const store = new ChatDockStore({ storage });
    store.setOrganizationSlug("acme");
    store.openNewTab();
    store.setPageContext({
      kind: "content-editor-segment",
      segmentId: "seg-02",
      key: "checkout.submit",
      sourceText: "Submit order",
    });

    expect(store.pageContext).toMatchObject({
      kind: "content-editor-segment",
      key: "checkout.submit",
    });

    const restored = new ChatDockStore({ storage });
    restored.setOrganizationSlug("acme");
    expect(restored.pageContext).toBeNull();

    store.clearPageContext();
    expect(store.pageContext).toBeNull();
  });

  it("queues follow-ups per conversation in order and puts a failed send back first", () => {
    const store = new ChatDockStore();
    const firstId = store.enqueueMessage("conv_1", { text: "first", files: [] });
    store.enqueueMessage("conv_1", { text: "second", files: [] });
    store.enqueueMessage("conv_2", { text: "other", files: [] });

    expect(store.getQueuedMessages("conv_1").map((message) => message.text)).toEqual([
      "first",
      "second",
    ]);

    const next = store.shiftQueuedMessage("conv_1");
    expect(next?.id).toBe(firstId);
    store.requeueMessageFirst("conv_1", next!);
    expect(store.getQueuedMessages("conv_1")[0]?.id).toBe(firstId);

    expect(store.removeQueuedMessage("conv_1", firstId)?.text).toBe("first");
    expect(store.shiftQueuedMessage("conv_1")?.text).toBe("second");
    expect(store.shiftQueuedMessage("conv_1")).toBeNull();
    expect(store.getQueuedMessages("conv_2")).toHaveLength(1);
  });

  it("tracks which conversations are stopping", () => {
    const store = new ChatDockStore();
    store.setStopping("conv_1", true);
    expect(store.isStopping("conv_1")).toBe(true);
    store.setStopping("conv_1", false);
    expect(store.isStopping("conv_1")).toBe(false);
  });

  it("tells a reader of the active tab about a new draft, error and title", () => {
    const store = new ChatDockStore();
    const id = store.openNewTab();
    const seen: unknown[] = [];
    const stop = autorun(() => {
      const { draft, lastError, title } = store.activeTab!;
      seen.push([draft, lastError, title]);
    });

    store.setDraft(id, "Localize the attached image to ");
    store.setLastError(id, "Couldn't send");
    store.promotePendingTab(id, "conv_1", "Banner");
    stop();

    expect(seen.at(-1)).toEqual(["Localize the attached image to ", "Couldn't send", "Banner"]);
    expect(seen).toHaveLength(4);
  });
});
