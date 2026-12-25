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
import { render } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { expect, it } from "vite-plus/test";

import {
  currentUserFixture,
  messagesFixture,
} from "@/packages/inbox/following-conversations/conversations.fixture";

import { WorkspaceConversationMessageList } from "./workspace-conversation-message-list";

it("shows a reply refused for used-up AI credit, with a way to change plan", () => {
  const userMessage = messagesFixture[0]!;
  const { getByRole } = render(
    <IntlProvider locale="en" messages={{}}>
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
    </IntlProvider>,
  );

  expect(getByRole("alert").textContent).toContain("Your workspace has used all of its AI credit.");
  expect(getByRole("link", { name: "Upgrade plan" }).getAttribute("href")).toContain("acme");
});
