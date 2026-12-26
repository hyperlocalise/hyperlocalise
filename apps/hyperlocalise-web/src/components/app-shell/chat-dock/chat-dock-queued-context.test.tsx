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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { IntlProvider } from "react-intl";

import {
  AppShellStoreProvider,
  useAppShellStore,
} from "@/components/app-shell/store/app-shell-store-context";

import { ChatDockBridge, ChatDockPanelHost } from "./chat-dock";
import { clearChatDockState } from "./store/chat-dock-persistence";
import type { ChatDockPageContext, ChatDockStore } from "./store/chat-dock-store";
import { disposeChatStreamController, getChatStreamController } from "./chat-stream-controllers";

const { inboxApiMock, readUIMessageStreamMock, sendMessagesMock } = vi.hoisted(() => ({
  inboxApiMock: {
    listConversations: vi.fn(async () => []),
    listMessages: vi.fn(async () => []),
    sendMessage: vi.fn(),
  },
  readUIMessageStreamMock: vi.fn(),
  sendMessagesMock: vi.fn(),
}));

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  DefaultChatTransport: class {
    sendMessages(...args: unknown[]) {
      return sendMessagesMock(...args);
    }
  },
  readUIMessageStream: readUIMessageStreamMock,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/org/acme/dashboard" }));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: false }),
}));
vi.mock("@/lib/billing/use-ai-features-access", () => ({
  useAiFeaturesAccess: () => ({ status: "allowed" }),
}));
vi.mock("@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-api", () => ({
  createInboxApi: () => inboxApiMock,
}));
vi.mock(
  "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/workspace-conversation-message-list",
  () => ({
    WorkspaceConversationMessageList: () => null,
  }),
);
vi.mock(
  "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/workspace-reply-composer",
  () => ({
    WorkspaceReplyComposer: ({
      onSend,
    }: {
      onSend: (text: string, files: File[]) => Promise<void>;
    }) => (
      <button type="button" onClick={() => void onSend("Is this formal?", [])}>
        send
      </button>
    ),
  }),
);

function focusedString(key: string): ChatDockPageContext {
  return { kind: "content-editor-segment", segmentId: key, key, sourceText: `Text of ${key}` };
}

function reply(id: string): UIMessage {
  return { id, role: "assistant", parts: [{ type: "text", text: "Yes", state: "done" }] };
}

let chatDock: ChatDockStore;
function CaptureStore() {
  chatDock = useAppShellStore().chatDock;
  return null;
}

afterEach(() => {
  clearChatDockState("acme");
  disposeChatStreamController("acme");
});

it("sends a queued message with the string focused when it was typed", async () => {
  let finishFirstReply!: () => void;
  const firstReplyFinished = new Promise<void>((resolve) => {
    finishFirstReply = resolve;
  });
  sendMessagesMock.mockResolvedValue(new ReadableStream());
  readUIMessageStreamMock
    .mockReturnValueOnce(
      (async function* () {
        await firstReplyFinished;
        yield reply("stream-msg_1");
      })(),
    )
    .mockReturnValueOnce(
      (async function* () {
        yield reply("stream-msg_2");
      })(),
    );
  inboxApiMock.sendMessage.mockResolvedValue({ id: "msg_2", text: "Is this formal?" });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <CaptureStore />
          <ChatDockBridge organizationSlug="acme" />
          <ChatDockPanelHost
            organizationSlug="acme"
            currentUser={{ email: "translator@example.com", name: "Translator", avatarUrl: null }}
          />
        </AppShellStoreProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
  const manager = getChatStreamController("acme", chatDock);
  act(() => {
    chatDock.openTab({ id: "conv_1" });
    chatDock.setPageContext(focusedString("a"));
    void manager.start({ conversationId: "conv_1", responseToMessageId: "msg_1", text: "Hi" });
  });

  fireEvent.click(await screen.findByRole("button", { name: "send" }));
  expect(chatDock.getQueuedMessages("conv_1")).toHaveLength(1);
  expect(inboxApiMock.sendMessage).not.toHaveBeenCalled();

  act(() => chatDock.setPageContext(focusedString("b")));
  await act(async () => finishFirstReply());

  await waitFor(() => expect(sendMessagesMock).toHaveBeenCalledTimes(2));
  expect(sendMessagesMock.mock.calls[1]?.[0]).toMatchObject({
    messages: [{ id: "msg_2" }],
    body: { pageContext: focusedString("a") },
  });
});

it("keeps saying that a reply failed until the next message", async () => {
  sendMessagesMock.mockRejectedValueOnce(new Error("The provider failed"));
  readUIMessageStreamMock.mockReturnValueOnce(
    (async function* () {
      yield reply("stream-msg_2");
    })(),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <CaptureStore />
          <ChatDockBridge organizationSlug="acme" />
        </AppShellStoreProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
  const manager = getChatStreamController("acme", chatDock);
  vi.spyOn(manager["runApi"], "getRun").mockResolvedValue(null);

  await act(() =>
    manager.start({ conversationId: "conv_1", responseToMessageId: "msg_1", text: "Hi" }),
  );
  expect(chatDock.getStreamSnapshot("conv_1")?.status).toBe("error");

  sendMessagesMock.mockResolvedValueOnce(new ReadableStream());
  await act(() =>
    manager.start({ conversationId: "conv_1", responseToMessageId: "msg_2", text: "Again" }),
  );
  expect(chatDock.getStreamSnapshot("conv_1")).toBeNull();
});
