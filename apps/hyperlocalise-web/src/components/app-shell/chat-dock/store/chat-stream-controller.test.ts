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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { UIMessage } from "ai";

import { CHAT_DOCK_MAX_CONCURRENT_STREAMS } from "./chat-dock-persistence";
import { ChatDockStore } from "./chat-dock-store";
import { ChatStreamController } from "./chat-stream-controller";

const { readUIMessageStreamMock, startRunMock, getRunMock, cancelRunMock } = vi.hoisted(() => ({
  readUIMessageStreamMock: vi.fn(),
  startRunMock: vi.fn(),
  getRunMock: vi.fn(),
  cancelRunMock: vi.fn(),
}));

vi.mock("ai", async (importOriginal) => {
  const mod = await importOriginal<typeof import("ai")>();
  return {
    ...mod,
    readUIMessageStream: readUIMessageStreamMock,
  };
});

const runApi = { startRun: startRunMock, getRun: getRunMock, cancelRun: cancelRunMock };

async function* createMessageStream(messages: UIMessage[]) {
  for (const message of messages) {
    yield message;
  }
}

function createAssistantMessage(id: string, text: string): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [{ type: "text", text, state: "done" }],
  };
}

describe("ChatStreamController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRunMock.mockResolvedValue(null);
    cancelRunMock.mockResolvedValue(true);
  });

  it("follows a turn another tab already started until it finishes", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi, pollIntervalMs: 1 });
    const finished: string[] = [];
    controller.setOnStreamFinished((conversationId) => {
      finished.push(conversationId);
    });
    startRunMock.mockRejectedValueOnce(
      Object.assign(new Error("conflict"), {
        statusCode: 409,
        responseBody: JSON.stringify({ error: "run_in_progress", details: { runId: "run_1" } }),
      }),
    );
    const partial = [{ type: "text" as const, text: "Half", state: "streaming" as const }];
    getRunMock
      .mockResolvedValueOnce({
        id: "run_1",
        userMessageId: "msg_1",
        status: "running",
        cancelRequested: false,
        parts: partial,
      })
      .mockImplementationOnce(async () => {
        expect(store.getStreamSnapshot("conv_follow")?.message.parts).toEqual(partial);
        return {
          id: "run_1",
          userMessageId: "msg_1",
          status: "completed",
          cancelRequested: false,
          parts: [],
        };
      });

    await controller.start({
      conversationId: "conv_follow",
      responseToMessageId: "msg_1",
      text: "hi",
    });

    expect(getRunMock).toHaveBeenCalledTimes(2);
    expect(finished).toEqual(["conv_follow"]);
    expect(controller.isStreaming("conv_follow")).toBe(false);
  });

  it("asks the server to stop and reports the cancel when the turn ends", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });
    const finished: Array<{ conversationId: string; cancelled: boolean }> = [];
    controller.setOnStreamFinished((conversationId, info) => {
      finished.push({ conversationId, cancelled: info.cancelled });
    });

    let endStream!: () => void;
    const streamEnded = new Promise<void>((resolve) => {
      endStream = resolve;
    });
    startRunMock.mockResolvedValueOnce(createMessageStream([]));
    readUIMessageStreamMock.mockReturnValueOnce(
      (async function* () {
        yield createAssistantMessage("stream-msg_1", "Partial");
        await streamEnded;
      })(),
    );

    const startPromise = controller.start({
      conversationId: "conv_cancel",
      responseToMessageId: "msg_1",
      text: "go",
    });
    await vi.waitFor(() => expect(controller.isStreaming("conv_cancel")).toBe(true));

    await controller.cancel("conv_cancel");
    expect(cancelRunMock).toHaveBeenCalledWith("conv_cancel");
    expect(controller.isCancelling("conv_cancel")).toBe(true);

    endStream();
    await startPromise;

    expect(finished).toEqual([{ conversationId: "conv_cancel", cancelled: true }]);
    expect(controller.isCancelling("conv_cancel")).toBe(false);
  });

  it("sends the string that was focused when the message was sent, once", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });
    const pageContext = {
      kind: "content-editor-segment" as const,
      segmentId: "seg-1",
      key: "home.welcome",
      sourceText: "Welcome",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
    };
    startRunMock.mockResolvedValue(createMessageStream([]));
    readUIMessageStreamMock.mockImplementation(() => createMessageStream([]));

    controller.rememberPageContext("msg_1", pageContext);
    await controller.start({ conversationId: "conv_ctx", responseToMessageId: "msg_1", text: "a" });
    await controller.start({ conversationId: "conv_ctx", responseToMessageId: "msg_2", text: "b" });

    expect(startRunMock.mock.calls[0]?.[0]).toMatchObject({ messageId: "msg_1", pageContext });
    expect(startRunMock.mock.calls[1]?.[0]).toMatchObject({
      messageId: "msg_2",
      pageContext: undefined,
    });
  });

  it("treats an already answered turn as finished", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });
    const finished: string[] = [];
    controller.setOnStreamFinished((conversationId) => {
      finished.push(conversationId);
    });
    startRunMock.mockRejectedValueOnce(
      Object.assign(new Error("conflict"), {
        statusCode: 409,
        responseBody: JSON.stringify({ error: "turn_already_processed" }),
      }),
    );

    await controller.start({
      conversationId: "conv_done",
      responseToMessageId: "msg_1",
      text: "hi",
    });

    expect(finished).toEqual(["conv_done"]);
    expect(getRunMock).not.toHaveBeenCalled();
  });

  it("refuses a fourth concurrent stream before calling the network", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    for (const id of ["a", "b", "c", "d"]) {
      store.openTab({ id, title: id });
    }

    const controller = new ChatStreamController({ store, runApi });
    const activeStreams = (
      controller as unknown as {
        activeStreams: Map<string, { conversationId: string; controller: AbortController }>;
      }
    ).activeStreams;

    for (const id of ["a", "b", "c"]) {
      activeStreams.set(id, { conversationId: id, controller: new AbortController() });
      store.setStreamSnapshot(id, {
        conversationId: id,
        responseToMessageId: `msg_${id}`,
        message: { id: `stream-msg_${id}`, role: "assistant", parts: [] },
        status: "streaming",
      });
    }

    expect(controller.activeCount).toBe(CHAT_DOCK_MAX_CONCURRENT_STREAMS);

    const result = await controller.start({
      conversationId: "d",
      responseToMessageId: "msg_d",
      text: "hello",
    });

    expect(result).toEqual({
      started: false,
      reason: "max_streams",
    });
    expect(controller.isStreaming("d")).toBe(false);
  });

  it("does not restart an in-flight stream for the same conversation", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });
    const activeStreams = (
      controller as unknown as {
        activeStreams: Map<string, { conversationId: string; controller: AbortController }>;
      }
    ).activeStreams;

    activeStreams.set("conv_1", {
      conversationId: "conv_1",
      controller: new AbortController(),
    });
    store.setStreamSnapshot("conv_1", {
      conversationId: "conv_1",
      responseToMessageId: "msg_1",
      message: { id: "stream-msg_1", role: "assistant", parts: [] },
      status: "streaming",
    });

    const result = await controller.start({
      conversationId: "conv_1",
      responseToMessageId: "msg_2",
      text: "again",
    });

    expect(result).toEqual({ started: false, reason: "already_streaming" });
    expect(store.getStreamSnapshot("conv_1")?.responseToMessageId).toBe("msg_1");
  });

  it("stores stream snapshots without a dock tab", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });

    store.setStreamSnapshot("conv_orphan", {
      conversationId: "conv_orphan",
      responseToMessageId: "msg_1",
      message: { id: "stream-msg_1", role: "assistant", parts: [] },
      status: "streaming",
    });

    expect(store.hasTabs).toBe(false);
    expect(controller.getSnapshot("conv_orphan")?.status).toBe("streaming");
    expect(store.streamingCount).toBe(1);
  });

  it("stops an active stream and clears the snapshot", () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    store.openTab({ id: "conv_1", title: "Chat" });
    store.setStreamSnapshot("conv_1", {
      conversationId: "conv_1",
      responseToMessageId: "msg_1",
      message: { id: "stream-msg_1", role: "assistant", parts: [] },
      status: "streaming",
    });

    const controller = new ChatStreamController({ store, runApi });
    const activeStreams = (
      controller as unknown as {
        activeStreams: Map<string, { conversationId: string; controller: AbortController }>;
      }
    ).activeStreams;
    activeStreams.set("conv_1", {
      conversationId: "conv_1",
      controller: new AbortController(),
    });

    controller.stop("conv_1");
    expect(controller.isStreaming("conv_1")).toBe(false);
    expect(store.tabs[0]?.isStreaming).toBe(false);
    expect(store.getStreamSnapshot("conv_1")).toBeNull();
    expect(store.tabs[0]?.streamSnapshot).toBeNull();
  });

  it("clears inbox-only error snapshots via onStreamFinished", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });
    const finished: string[] = [];
    controller.setOnStreamFinished((conversationId) => {
      finished.push(conversationId);
      store.clearStreamSnapshot(conversationId);
    });

    startRunMock.mockRejectedValueOnce(new Error("network down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await controller.start({
      conversationId: "conv_orphan_error",
      responseToMessageId: "msg_1",
      text: "hello",
    });

    expect(result).toEqual({ started: true });
    expect(finished).toEqual(["conv_orphan_error"]);
    expect(store.getStreamSnapshot("conv_orphan_error")).toBeNull();
    expect(controller.isStreaming("conv_orphan_error")).toBe(false);
    expect(store.hasTabs).toBe(false);
    // Failed attempts still count so remounts do not auto-retry the same user message.
    expect(controller.shouldAutoTriggerResponse("conv_orphan_error", "msg_1")).toBe(false);

    consoleError.mockRestore();
  });

  it("keeps a reply refused for used-up AI credit on screen, without the error banner", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    store.openTab({ id: "conv_no_credit", title: "No credit" });
    const controller = new ChatStreamController({ store, runApi });
    const finished: string[] = [];
    controller.setOnStreamFinished((conversationId) => {
      finished.push(conversationId);
      store.clearStreamSnapshot(conversationId);
    });

    // The AI SDK chat transport keeps the refused response's body on its call error.
    startRunMock.mockRejectedValueOnce(
      Object.assign(new Error("refused"), {
        statusCode: 402,
        responseBody: JSON.stringify({
          error: "ai_credit_exhausted",
          message: "Your workspace has used all of its AI credit.",
        }),
      }),
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await controller.start({
      conversationId: "conv_no_credit",
      responseToMessageId: "msg_1",
      text: "hello",
    });

    expect(result).toEqual({ started: true });
    expect(finished).toEqual([]);
    expect(store.getStreamSnapshot("conv_no_credit")).toMatchObject({
      status: "error",
      aiCreditExhausted: true,
      message: { parts: [] },
    });
    expect(store.tabs[0]?.lastError).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
    expect(controller.shouldAutoTriggerResponse("conv_no_credit", "msg_1")).toBe(false);

    consoleError.mockRestore();
  });

  it("calls onStreamFinished after a successful stream so callers can refresh and clear", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });
    const finished: string[] = [];
    controller.setOnStreamFinished((conversationId) => {
      finished.push(conversationId);
      expect(store.getStreamSnapshot(conversationId)?.status).toBe("complete");
      store.clearStreamSnapshot(conversationId);
    });

    const finalMessage = createAssistantMessage("stream-msg_1", "Done");
    startRunMock.mockResolvedValueOnce(createMessageStream([]));
    readUIMessageStreamMock.mockReturnValueOnce(createMessageStream([finalMessage]));

    const result = await controller.start({
      conversationId: "conv_success",
      responseToMessageId: "msg_1",
      text: "hello",
    });

    expect(result).toEqual({ started: true });
    expect(finished).toEqual(["conv_success"]);
    expect(controller.isStreaming("conv_success")).toBe(false);
    expect(store.getStreamSnapshot("conv_success")).toBeNull();
    expect(controller.shouldAutoTriggerResponse("conv_success", "msg_1")).toBe(false);
  });

  it("does not call onStreamFinished after a user-initiated stop aborts the stream", async () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });
    const finished: string[] = [];
    controller.setOnStreamFinished((conversationId) => {
      finished.push(conversationId);
    });

    let streamStarted!: () => void;
    const streamStartedPromise = new Promise<void>((resolve) => {
      streamStarted = resolve;
    });

    startRunMock.mockImplementationOnce(async (input: { signal: AbortSignal }) => ({
      signal: input.signal,
    }));
    readUIMessageStreamMock.mockImplementationOnce(
      ({ stream }: { stream: { signal: AbortSignal } }) => {
        let didStart = false;
        return {
          [Symbol.asyncIterator]() {
            return this;
          },
          async next(): Promise<IteratorResult<UIMessage>> {
            if (!didStart) {
              didStart = true;
              streamStarted();
            }
            await new Promise<void>((resolve) => {
              stream.signal.addEventListener("abort", () => resolve(), { once: true });
            });
            const abortError = new Error("aborted");
            abortError.name = "AbortError";
            throw abortError;
          },
        };
      },
    );

    const startPromise = controller.start({
      conversationId: "conv_abort",
      responseToMessageId: "msg_abort",
      text: "stop please",
    });
    await streamStartedPromise;

    controller.stop("conv_abort");
    await expect(startPromise).resolves.toEqual({ started: true });

    expect(finished).toEqual([]);
    expect(controller.isStreaming("conv_abort")).toBe(false);
    expect(store.getStreamSnapshot("conv_abort")).toBeNull();
    expect(controller.shouldAutoTriggerResponse("conv_abort", "msg_abort")).toBe(false);
  });

  it("blocks auto-trigger after a successful response even when the snapshot is cleared", () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });

    controller.markAttemptedUserMessage("conv_1", "msg_1");
    store.clearStreamSnapshot("conv_1");

    expect(controller.shouldAutoTriggerResponse("conv_1", "msg_1")).toBe(false);
  });

  it("allows auto-trigger for a new user message after a prior attempted response", () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });

    controller.markAttemptedUserMessage("conv_1", "msg_1");
    store.clearStreamSnapshot("conv_1");

    expect(controller.shouldAutoTriggerResponse("conv_1", "msg_2")).toBe(true);
  });

  it("blocks auto-trigger after a failed response even when the snapshot is cleared", () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });

    controller.markAttemptedUserMessage("conv_retry", "msg_retry");
    store.setStreamSnapshot("conv_retry", {
      conversationId: "conv_retry",
      responseToMessageId: "msg_retry",
      message: { id: "stream-msg_retry", role: "assistant", parts: [] },
      status: "error",
    });

    expect(controller.shouldAutoTriggerResponse("conv_retry", "msg_retry")).toBe(false);
    store.clearStreamSnapshot("conv_retry");
    expect(controller.shouldAutoTriggerResponse("conv_retry", "msg_retry")).toBe(false);
  });

  it("blocks auto-trigger while a snapshot is still tied to the user message", () => {
    const store = new ChatDockStore();
    store.setOrganizationSlug("acme");
    const controller = new ChatStreamController({ store, runApi });

    store.setStreamSnapshot("conv_1", {
      conversationId: "conv_1",
      responseToMessageId: "msg_1",
      message: { id: "stream-msg_1", role: "assistant", parts: [] },
      status: "complete",
    });

    expect(controller.shouldAutoTriggerResponse("conv_1", "msg_1")).toBe(false);
  });
});
