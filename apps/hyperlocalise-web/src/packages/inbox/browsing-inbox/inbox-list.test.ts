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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { buildInboxIndexItems } from "./inbox-list-grouping";
import { notificationPreviewText, notificationSecondaryText } from "./inbox-notification-preview";
import { inboxSelectionsEqual, resolveInboxSelection } from "./inbox-selection";
import type { InboxIssueNotification } from "./inbox-notification";
import type { Conversation } from "@/packages/inbox/following-conversations/conversation";

function conversation(
  partial: Partial<Conversation> & Pick<Conversation, "id" | "lastMessageAt">,
): Conversation {
  return {
    title: "Conversation",
    source: "chat_ui",
    status: "active",
    projectId: null,
    createdAt: partial.lastMessageAt,
    participantEmail: null,
    lastMessage: null,
    ...partial,
  };
}

function notification(
  partial: Partial<InboxIssueNotification> & Pick<InboxIssueNotification, "id" | "createdAt">,
): InboxIssueNotification {
  return {
    organizationId: "org",
    projectId: "project",
    issueId: "issue",
    priority: null,
    type: "assigned",
    payload: { issueTitle: "Issue", projectId: "project" },
    actor: null,
    readAt: null,
    ...partial,
  };
}

describe("notificationSecondaryText", () => {
  it("strips user and issue mention markdown from comment excerpts", () => {
    expect(
      notificationSecondaryText(
        "Hello [@Vi Nguyen](mention:user:962fec59-8275-4000-8000-000000000001) re [@HL-12](mention:issue:22222222-2222-4222-8222-222222222222:project_website)",
        "Someone mentioned you",
      ),
    ).toBe("Hello @Vi Nguyen re @HL-12");
  });

  it("falls back to the preview when the excerpt is empty", () => {
    expect(notificationSecondaryText("  ", "Someone mentioned you")).toBe("Someone mentioned you");
  });
});

describe("notificationPreviewText", () => {
  it("says that comments were resolved instead of showing the first one like a new comment", () => {
    const resolved = notification({
      id: "n-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      type: "comment_resolved",
      payload: { issueTitle: "cart", projectId: "project", commentExcerpt: "Which cart?" },
    });
    const intl = createIntl({ locale: "en", onError: () => {} });
    expect(notificationPreviewText(resolved, "Mia", intl)).toBe(
      "Mia resolved the comments on string cart",
    );
  });
});

describe("resolveInboxSelection", () => {
  it("prefers the dedicated compose route over existing inbox items", () => {
    expect(
      resolveInboxSelection({
        composeNew: true,
        urlConversationId: "c-1",
        urlNotificationId: "n-1",
        firstConversationId: "c-2",
        firstNotificationId: "n-2",
      }),
    ).toEqual({ kind: "new" });
  });

  it("selects the URL conversation when not composing", () => {
    expect(
      resolveInboxSelection({
        composeNew: false,
        urlConversationId: "c-1",
        firstConversationId: "c-2",
      }),
    ).toEqual({ kind: "conversation", id: "c-1" });
  });

  it("falls back to the first conversation when the inbox index has no URL selection", () => {
    expect(
      resolveInboxSelection({
        composeNew: false,
        firstConversationId: "c-2",
        firstNotificationId: "n-2",
      }),
    ).toEqual({ kind: "conversation", id: "c-2" });
  });
});

describe("inboxSelectionsEqual", () => {
  it("matches conversation and notification ids independently", () => {
    expect(
      inboxSelectionsEqual(
        { kind: "conversation", id: "c-1" },
        { kind: "conversation", id: "c-1" },
      ),
    ).toBe(true);
    expect(
      inboxSelectionsEqual(
        { kind: "conversation", id: "c-1" },
        { kind: "conversation", id: "c-2" },
      ),
    ).toBe(false);
    expect(
      inboxSelectionsEqual(
        { kind: "notification", id: "n-1" },
        { kind: "conversation", id: "n-1" },
      ),
    ).toBe(false);
    expect(inboxSelectionsEqual({ kind: "new" }, { kind: "new" })).toBe(true);
    expect(inboxSelectionsEqual(null, null)).toBe(true);
    expect(inboxSelectionsEqual(null, { kind: "new" })).toBe(false);
  });
});

describe("buildInboxIndexItems", () => {
  it("interleaves conversations and notifications by activity time", () => {
    const items = buildInboxIndexItems(
      [
        conversation({ id: "c-old", lastMessageAt: "2026-01-01T10:00:00.000Z" }),
        conversation({ id: "c-new", lastMessageAt: "2026-01-01T12:00:00.000Z" }),
      ],
      [notification({ id: "n-mid", createdAt: "2026-01-01T11:00:00.000Z" })],
    );

    expect(
      items.map((item) =>
        item.kind === "conversation" ? item.conversation.id : item.notification.id,
      ),
    ).toEqual(["c-new", "n-mid", "c-old"]);
  });

  it("lists an approval request once, as the notification that can be unread", () => {
    const createdAt = "2026-01-01T11:00:00.000Z";
    const items = buildInboxIndexItems(
      [
        conversation({ id: "c-approval", source: "workflow_approval", lastMessageAt: createdAt }),
        conversation({ id: "c-older", source: "workflow_approval", lastMessageAt: createdAt }),
      ],
      [
        notification({
          id: "n-approval",
          type: "approval_requested",
          issueId: null,
          payload: { issueTitle: "Publish", interactionId: "c-approval" },
          createdAt,
        }),
      ],
    );
    expect(
      items.map((item) =>
        item.kind === "conversation" ? item.conversation.id : item.notification.id,
      ),
    ).toEqual(["n-approval", "c-older"]);
  });
});
