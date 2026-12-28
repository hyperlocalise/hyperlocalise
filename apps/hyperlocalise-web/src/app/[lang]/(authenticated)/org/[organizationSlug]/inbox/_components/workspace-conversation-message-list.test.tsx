// @vitest-environment happy-dom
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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { expect, it, vi } from "vite-plus/test";

import {
  currentUserFixture,
  messagesFixture,
} from "@/packages/inbox/following-conversations/conversations.fixture";

import { WorkspaceConversationMessageList } from "./workspace-conversation-message-list";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

it("shows a reply refused for used-up AI credit, with a way to change plan", () => {
  const userMessage = messagesFixture[0]!;
  const { getByRole } = render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={new QueryClient()}>
        <WorkspaceConversationMessageList
          conversationId={userMessage.conversationId}
          currentUser={currentUserFixture}
          isLoading={false}
          isStreaming={false}
          messages={[userMessage]}
          organizationSlug="acme"
          streamedAssistant={{
            conversationId: userMessage.conversationId,
            responseToMessageId: userMessage.id,
            message: { id: `stream-${userMessage.id}`, role: "assistant", parts: [] },
            status: "error",
            aiCreditExhausted: true,
          }}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );

  expect(getByRole("alert").textContent).toContain("Your workspace has used all of its AI credit.");
  expect(getByRole("link", { name: "Change plan" }).getAttribute("href")).toContain("acme");
});
