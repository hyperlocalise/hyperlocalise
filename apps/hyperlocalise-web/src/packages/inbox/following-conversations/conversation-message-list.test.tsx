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
import { describe, expect, it, vi } from "vite-plus/test";
import { fireEvent, render } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

import { ConversationMessageList } from "./conversation-message-list";
import { currentUserFixture, messagesFixture } from "./conversations.fixture";
import type { StreamedAssistantMessage } from "./conversation";

function withIntl(element: ReactElement) {
  return (
    <IntlProvider locale="en" messages={{}}>
      {element}
    </IntlProvider>
  );
}

describe("ConversationMessageList", () => {
  it("styles user messages with the primary bubble", () => {
    const markup = renderToStaticMarkup(
      withIntl(
        <ConversationMessageList
          onRenderError={vi.fn()}
          creditExhaustedNotice={null}
          conversationId={messagesFixture[0].conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={messagesFixture}
          streamedAssistant={null}
        />,
      ),
    );

    expect(markup).toContain('data-slot="message-bubble"');
    expect(markup).toContain("text-primary-foreground");
    expect(markup).toContain(messagesFixture[0].text);
  });

  it("keeps the streamed reply's DOM node when the persisted reply arrives", () => {
    const [userMessage, agentMessage] = messagesFixture;
    const streamedAssistant: StreamedAssistantMessage = {
      conversationId: userMessage.conversationId,
      responseToMessageId: userMessage.id,
      message: {
        id: `stream-${userMessage.id}`,
        role: "assistant",
        parts: [{ type: "text", text: agentMessage.text, state: "done" }],
      },
      status: "complete",
    };

    const { container, rerender } = render(
      withIntl(
        <ConversationMessageList
          onRenderError={vi.fn()}
          creditExhaustedNotice={null}
          conversationId={userMessage.conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={[userMessage]}
          streamedAssistant={streamedAssistant}
        />,
      ),
    );
    const streamedItem = container.querySelector(
      `[data-message-id="${streamedAssistant.message.id}"]`,
    );
    expect(streamedItem).not.toBeNull();

    rerender(
      withIntl(
        <ConversationMessageList
          onRenderError={vi.fn()}
          creditExhaustedNotice={null}
          conversationId={userMessage.conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={[userMessage, agentMessage]}
          streamedAssistant={streamedAssistant}
        />,
      ),
    );
    expect(container.querySelector(`[data-message-id="${agentMessage.id}"]`)).toBe(streamedItem);

    rerender(
      withIntl(
        <ConversationMessageList
          onRenderError={vi.fn()}
          creditExhaustedNotice={null}
          conversationId={userMessage.conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={[userMessage, agentMessage]}
          streamedAssistant={null}
        />,
      ),
    );
    expect(container.querySelector(`[data-message-id="${agentMessage.id}"]`)).toBe(streamedItem);
  });

  it("shows why a reply was refused for used-up AI credit", () => {
    const [userMessage] = messagesFixture;
    const streamedAssistant: StreamedAssistantMessage = {
      conversationId: userMessage.conversationId,
      responseToMessageId: userMessage.id,
      message: { id: `stream-${userMessage.id}`, role: "assistant", parts: [] },
      status: "error",
      aiCreditExhausted: true,
    };

    const { getByRole } = render(
      withIntl(
        <ConversationMessageList
          onRenderError={vi.fn()}
          conversationId={userMessage.conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={[userMessage]}
          creditExhaustedNotice={<p role="alert">No AI credit left</p>}
          streamedAssistant={streamedAssistant}
        />,
      ),
    );

    expect(getByRole("alert").textContent).toBe("No AI credit left");
  });

  it.each([
    { saved: "nothing", count: 1 },
    { saved: "a part of the reply", count: 2 },
  ])("says that a reply failed when $saved was saved", ({ count }) => {
    const [userMessage, agentMessage] = messagesFixture;
    const error = "Sorry, I encountered an error while generating a response.";
    const { container } = render(
      withIntl(
        <ConversationMessageList
          onRenderError={vi.fn()}
          creditExhaustedNotice={null}
          conversationId={userMessage.conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={[userMessage, agentMessage].slice(0, count)}
          streamedAssistant={{
            conversationId: userMessage.conversationId,
            responseToMessageId: userMessage.id,
            message: {
              id: `stream-${userMessage.id}`,
              role: "assistant",
              parts: [{ type: "text", text: error, state: "done" }],
            },
            status: "error",
          }}
        />,
      ),
    );

    const items = [...container.querySelectorAll("[data-message-id]")];
    expect(items).toHaveLength(count + 1);
    expect(items.at(-1)?.textContent).toContain(error);
    if (count === 2) {
      expect(items[1]?.getAttribute("data-message-id")).toBe(agentMessage.id);
    }
  });

  it("offers the latest reply's clarification options and marks a stopped reply", () => {
    const [userMessage] = messagesFixture;
    const onSelect = vi.fn();
    const stopped = {
      ...userMessage,
      id: "msg_stopped",
      senderType: "agent" as const,
      text: "Partial",
      parts: [
        { type: "text" as const, text: "Partial" },
        { type: "data-interrupted" as const, data: { reason: "user_cancelled" } },
      ],
    };
    const question = {
      ...userMessage,
      id: "msg_question",
      senderType: "agent" as const,
      text: "Which repository?",
      parts: [
        { type: "text" as const, text: "Which repository?" },
        {
          type: "data-clarification" as const,
          data: { question: "Which repository?", options: ["acme/web", "acme/api"] },
        },
      ],
    };

    const { getByRole, getByText } = render(
      withIntl(
        <ConversationMessageList
          onRenderError={vi.fn()}
          creditExhaustedNotice={null}
          conversationId={userMessage.conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={[userMessage, stopped, question]}
          onSelectClarificationOption={onSelect}
          streamedAssistant={null}
        />,
      ),
    );

    expect(getByText("Stopped")).toBeTruthy();
    fireEvent.click(getByRole("button", { name: "acme/api" }));
    expect(onSelect).toHaveBeenCalledWith("acme/api");
  });
});
