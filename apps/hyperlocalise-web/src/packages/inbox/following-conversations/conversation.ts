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
import type { Person } from "@/components/ui/person-avatar";
import type { StatusKind } from "@/components/ui/status-badge";
import type { UIMessage } from "ai";
import type { IntlShape } from "react-intl";

import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import type { ChatRepositoryProvider } from "./chat-repository";
import { conversationMessages } from "./conversation.messages";

export type Conversation = {
  id: string;
  title: string;
  source:
    | "chat_ui"
    | "email_agent"
    | "github_agent"
    | "slack_agent"
    | "web_chat"
    | "workflow_approval";
  status: "active" | "archived";
  projectId: string | null;
  lastMessageAt: string;
  createdAt: string;
  participantEmail: string | null;
  lastMessage: {
    text: string;
    senderType: "user" | "agent";
    createdAt: string;
  } | null;
};

export type ConversationMessageAttachment = {
  id: string;
  filename: string;
  contentType: string;
  url: string;
};

export type ConversationMessage = {
  id: string;
  conversationId: string;
  senderType: "user" | "agent";
  senderEmail: string | null;
  text: string;
  parts?: UIMessage["parts"] | null;
  attachments: ConversationMessageAttachment[] | null;
  createdAt: string;
};

export type LinkedJob = {
  id: string;
  projectId: string | null;
  kind: "translation" | "research" | "review" | "proofread" | "sync" | "asset_management";
  type: "string" | "file" | "keys" | null;
  status: "queued" | "running" | "succeeded" | "failed" | "waiting_for_review" | "cancelled";
  outcomeKind: "string_result" | "file_result" | "error" | null;
  createdAt: string;
  completedAt: string | null;
};

export type StreamedAssistantMessage = {
  conversationId: string;
  responseToMessageId: string;
  message: UIMessage;
  status: "streaming" | "complete" | "error";
  /** The server refused the reply because the workspace's AI credit is used up. */
  aiCreditExhausted?: boolean;
};

/** What a message is sent with: the project and the code the assistant works on. */
export type SendMessageOptions = {
  projectId?: string;
  repositoryFullName?: string;
  repositoryProvider?: ChatRepositoryProvider;
  /** Every selected repository as `provider:fullName`, the main one first. */
  repositoryKeys?: string[];
};

export type InboxCurrentUser = {
  /** Gives the person the same color as elsewhere. */
  id?: string;
  avatarUrl: string | null;
  email: string;
  name: string;
};

/** Who wrote to the agent: the person looking, or someone known only by their email. */
export function conversationPerson(
  email: string | null,
  currentUser: InboxCurrentUser,
  intl: IntlShape,
): Person {
  if (email && email !== currentUser.email) return { name: email };
  return {
    userId: currentUser.id,
    name: currentUser.name || intl.formatMessage(conversationMessages.userFallback),
    avatarUrl: currentUser.avatarUrl,
  };
}

export function getSourceLabel(source: Conversation["source"], intl: IntlShape) {
  switch (source) {
    case "chat_ui":
      return intl.formatMessage(conversationMessages.sourceChat);
    case "email_agent":
      return intl.formatMessage(conversationMessages.sourceEmail);
    case "github_agent":
      return intl.formatMessage(conversationMessages.sourceGitHub);
    case "slack_agent":
      return intl.formatMessage(conversationMessages.sourceSlack);
    case "web_chat":
      return intl.formatMessage(conversationMessages.sourceWebChat);
    case "workflow_approval":
      return intl.formatMessage(conversationMessages.sourceWorkflowApproval);
    default:
      return assertNever(source);
  }
}

export function getStatusLabel(status: Conversation["status"], intl: IntlShape) {
  switch (status) {
    case "active":
      return intl.formatMessage(conversationMessages.statusActive);
    case "archived":
      return intl.formatMessage(conversationMessages.statusArchived);
    default:
      return assertNever(status);
  }
}

export const CONVERSATION_STATUS_KINDS = {
  active: "done",
  archived: "stopped",
} as const satisfies Record<Conversation["status"], StatusKind>;
