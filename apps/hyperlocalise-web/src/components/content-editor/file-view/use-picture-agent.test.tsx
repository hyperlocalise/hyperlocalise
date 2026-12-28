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
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { askInChat } from "@/components/app-shell/chat-dock/ask-in-chat";
import {
  AppShellStoreProvider,
  useAppShellStore,
} from "@/components/app-shell/store/app-shell-store-context";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { usePictureAgent } from "./use-picture-agent";

vi.mock("@/components/app-shell/chat-dock/ask-in-chat", () => ({ askInChat: vi.fn() }));

const text = { id: "headline", number: 1, source: "Fresh bread", translation: "Frisches Brot" };

function setUp(isAllowed = true) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ContentEditorTestProviders>
      <AppShellStoreProvider defaultNavigationGroups={[]}>{children}</AppShellStoreProvider>
    </ContentEditorTestProviders>
  );
  const { result, rerender } = renderHook(
    () => ({
      store: useAppShellStore().chatDock,
      agent: usePictureAgent({ kind: "image", segmentId: "seg-1", targetLocale: "de", isAllowed }),
    }),
    { wrapper },
  );
  act(() => {
    result.current.store.setOrganizationSlug("acme");
    result.current.store.setPageContext({
      kind: "content-editor-segment",
      segmentId: "seg-1",
      key: "poster.png",
      sourceText: "poster.png",
      projectId: "project-1",
    });
  });
  rerender();
  return { result, rerender };
}

describe("usePictureAgent", () => {
  beforeEach(() => {
    vi.mocked(askInChat).mockReset();
  });

  it("asks with the words on the screen, and goes on in the same chat", async () => {
    vi.mocked(askInChat).mockResolvedValue({ conversationId: "conv-1", reply: null });
    const { result, rerender } = setUp();
    act(() => result.current.agent!.onTextsChange([text]));
    await act(() => result.current.agent!.onAsk("Make it shorter"));
    const [, asked] = vi.mocked(askInChat).mock.calls[0]!;
    expect(asked).toMatchObject({
      conversationId: undefined,
      text: "Make it shorter",
      pageContext: { projectId: "project-1", targetLocale: "de", picture: { words: [text] } },
    });

    act(() => {
      const { store } = result.current;
      store.pictures.rememberAsked("msg-1", asked.pageContext?.picture);
      store.setStreamSnapshot("conv-1", {
        conversationId: "conv-1",
        responseToMessageId: "msg-1",
        status: "complete",
        message: {
          id: "reply",
          role: "assistant",
          parts: [
            {
              type: "tool-suggest_picture_words",
              toolCallId: "call-1",
              state: "output-available",
              input: { words: [{ number: 1, text: "Ofenfrisch" }] },
              output: {},
            },
            { type: "text", text: "Shorter now." },
          ],
        },
      });
    });
    rerender();
    expect(result.current.agent).toMatchObject({
      isWorking: false,
      answer: "Shorter now.",
      suggestions: [{ words: [{ id: "headline", before: "Frisches Brot", after: "Ofenfrisch" }] }],
    });
    await act(() => result.current.agent!.onAsk("And formal"));
    expect(vi.mocked(askInChat).mock.calls[1]![1].conversationId).toBe("conv-1");
  });

  it("says so when the question couldn't be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(askInChat).mockRejectedValue(new Error("offline"));
    const { result } = setUp();
    await act(async () => {
      expect(await result.current.agent!.onAsk("Shorter")).toBe(false);
    });
    expect(result.current.agent!.problem).toBe("Couldn't send your message. Try again.");
  });

  it("is away while AI is off", () => {
    expect(setUp(false).result.current.agent).toBeUndefined();
  });
});
