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
export type EmailAgentIntentKind = "translate" | "check" | "keyword_research" | "unknown";

export type EmailBotState = {
  lastEmailEvent?: {
    senderEmail: string;
    subject: string;
    originalMessageId: string;
  };
  pendingEmailAgentTask?: PendingEmailAgentTask;
  processedEmailAgentTaskKeys?: string[];
};

export type RawEmailMessage = {
  emailId?: string;
  subject?: string;
  messageId?: string;
  to?: string[];
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
};

export type EmailAttachment = {
  id: string;
  filename: string | null;
  contentType: string;
  /** The email that holds it, when that is not the one the request started with. */
  emailId?: string;
};

/** A request that waits for the sender's answer. It is stored as JSON, so it holds no file contents. */
export type PendingEmailAgentTask = {
  kind: "translate";
  requestId: string;
  senderEmail: string;
  subject: string;
  originalMessageId: string;
  emailId: string;
  inboundEmailAddress: string;
  attachments: EmailAttachment[];
  imageAttachments?: EmailAttachment[];
  /** What the sender wrote next to the images. */
  imageMessageText?: string;
  sourceLocale: string | null;
  targetLocale: string | null;
  instructions: string | null;
};
