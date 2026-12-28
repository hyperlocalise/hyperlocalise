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
import { loadEmailPipesApiKey } from "@/lib/email/pipes";
import { sendTransactionalEmail } from "@/lib/email/send";
import type { EmailProviderSlug } from "@/lib/email/constants";
import type { EmailPipesError, EmailSendError } from "@/lib/email/types";
import type { SlackButton } from "@/lib/agents/slack/slack-look";
import { SlackNotConnectedError } from "@/lib/agents/slack/slack-not-connected-error";
import { env } from "@/lib/env";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

export type WorkspaceAutomationNotificationError =
  | { code: "slack_send_failed"; message: string }
  /** Slack never took the message, so nothing was posted and sending it again is safe. */
  | { code: "slack_message_refused"; message: string }
  | EmailSendError
  | EmailPipesError
  | { code: "notifications_not_configured"; message: string };

/** Slack answers these when it broke down halfway, so the message may be out all the same. */
const UNCERTAIN_SLACK_ERRORS = new Set([
  "fatal_error",
  "internal_error",
  "request_timeout",
  "service_unavailable",
]);

/** True when the message is surely not in Slack: nothing was asked of Slack, or Slack said no. */
function wasRefusedBySlack(error: unknown): boolean {
  if (error instanceof SlackNotConnectedError) return true;
  if (typeof error !== "object" || error === null) return false;
  const { code, data } = error as { code?: unknown; data?: { error?: unknown } };
  return (
    code === "slack_webapi_platform_error" &&
    typeof data?.error === "string" &&
    !UNCERTAIN_SLACK_ERRORS.has(data.error)
  );
}

export async function runWorkspaceAutomationSlackNotificationTool(input: {
  organizationId: string;
  channelId: string;
  message: string;
  /** Post as a reply in the thread this message `ts` started. */
  threadTs?: string;
  button?: SlackButton;
}): Promise<Result<{ ts: string | null }, WorkspaceAutomationNotificationError>> {
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET || !env.SLACK_SIGNING_SECRET) {
    return err({
      code: "slack_message_refused",
      message: "Slack is not configured for this environment.",
    });
  }

  try {
    const { postSlackChannelMessage } = await import("@/lib/agents/slack/post-channel-message");
    const posted = await postSlackChannelMessage({
      organizationId: input.organizationId,
      channelId: input.channelId,
      text: input.message,
      ...(input.threadTs ? { threadTs: input.threadTs } : {}),
      ...(input.button ? { button: input.button } : {}),
    });
    // The `ts` of the posted message, when Slack reported one.
    return ok({ ts: posted?.ts ?? null });
  } catch (error) {
    return err({
      code: wasRefusedBySlack(error) ? "slack_message_refused" : "slack_send_failed",
      message: error instanceof Error ? error.message : "Slack notification failed.",
    });
  }
}

export async function runWorkspaceAutomationEmailNotificationTool(input: {
  organizationId: string;
  provider: EmailProviderSlug;
  workosUserId: string;
  from: string;
  recipients: string[];
  subject: string;
  message: string;
  /** The same message in our look. Without it the email is plain text. */
  html?: string;
}): Promise<Result<void, WorkspaceAutomationNotificationError>> {
  const apiKeyResult = await loadEmailPipesApiKey({
    provider: input.provider,
    localOrganizationId: input.organizationId,
    workosUserId: input.workosUserId,
  });
  if (isErr(apiKeyResult)) {
    return apiKeyResult;
  }

  return sendTransactionalEmail({
    provider: input.provider,
    apiKey: apiKeyResult.value,
    from: input.from,
    recipients: input.recipients,
    subject: input.subject,
    message: input.message,
    ...(input.html ? { html: input.html } : {}),
  });
}
