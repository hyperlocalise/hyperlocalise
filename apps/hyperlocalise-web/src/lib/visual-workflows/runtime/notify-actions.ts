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
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { fromCanonicalSlackChannelId } from "@/lib/agents/slack/channel-query";
import {
  runWorkspaceAutomationEmailNotificationTool,
  runWorkspaceAutomationSlackNotificationTool,
} from "@/lib/agents/workspace-automation/notification-tools";
import { db, schema } from "@/lib/database/client";
import type { VisualWorkflowPendingMessageTarget } from "@/lib/database/schema/visual-workflow-infrastructure";
import type { EmailProviderSlug } from "@/lib/email/constants";
import { createLogger } from "@/lib/log";
import { fromThrowableAsync, isErr } from "@/lib/primitives/result/results";

import {
  isGatheredNotifySend,
  queuePendingWorkflowMessage,
  splitEmailRecipients,
  type GatheredNotifySend,
} from "../pending-messages";
import type { VisualNotifySend } from "../schema/types";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";

const logger = createLogger("visual-workflow-notify");

/** What a notification step knows about the run it is part of. */
export type NotifyStepRun = {
  organizationId: string;
  visualWorkflowId?: string;
  visualWorkflowRunId?: string;
  nodeId: string;
  /** The step run's key, the same on every retry of it. */
  idempotencyKey?: string;
};

const failure = (code: string, message: string): VisualWorkflowNodeExecutionResult => ({
  ok: false,
  error: { code, message },
});

/**
 * Whether the step holds its message for the sweep. It sends at once instead when the run is a
 * test (the person testing expects to see the message), and when the step has no stored workflow
 * or step key to queue under.
 */
async function shouldQueue(
  send: VisualNotifySend | undefined,
  run: NotifyStepRun,
): Promise<GatheredNotifySend | null> {
  if (!isGatheredNotifySend(send)) return null;
  if (!run.visualWorkflowId || !run.idempotencyKey) return null;
  if (run.visualWorkflowRunId) {
    const [row] = await db
      .select({ mode: schema.visualWorkflowRuns.mode })
      .from(schema.visualWorkflowRuns)
      .where(eq(schema.visualWorkflowRuns.id, run.visualWorkflowRunId))
      .limit(1);
    // A test run's step that runs for real: `mode` is "mock" for the whole run.
    if (row?.mode === "mock") return null;
  }
  return send;
}

async function queue(
  run: NotifyStepRun,
  send: GatheredNotifySend,
  target: VisualWorkflowPendingMessageTarget,
  message: string,
) {
  const queued = await queuePendingWorkflowMessage({
    organizationId: run.organizationId,
    workflowId: run.visualWorkflowId!,
    runId: run.visualWorkflowRunId,
    nodeId: run.nodeId,
    stepKey: run.idempotencyKey!,
    target,
    message,
    send,
  });
  return queued.dueAt.toISOString();
}

async function findSlackThread(runId: string, channelId: string): Promise<string | null> {
  const [thread] = await db
    .select({ threadTs: schema.visualWorkflowSlackThreads.threadTs })
    .from(schema.visualWorkflowSlackThreads)
    .where(
      and(
        eq(schema.visualWorkflowSlackThreads.runId, runId),
        eq(schema.visualWorkflowSlackThreads.channelId, channelId),
      ),
    )
    .limit(1);
  return thread?.threadTs ?? null;
}

/**
 * Sends a Slack step's message, or holds it when the step gathers. A message sent at once is a
 * reply in the run's thread when the step asks and the run already posted to the channel; the
 * first message a run posts to a channel is remembered as that thread. A held message is never a
 * reply and starts no thread, since it may carry several runs.
 */
export async function runNotifySlackAction(
  input: NotifyStepRun & {
    channelId: string;
    message: string;
    send?: VisualNotifySend;
    replyInThread?: boolean;
  },
): Promise<VisualWorkflowNodeExecutionResult> {
  const { channelId, message } = input;
  if (!channelId) return failure("missing_channel", "Slack channel ID is required.");
  if (!message) return failure("missing_message", "Slack message is required.");

  const gathered = await shouldQueue(input.send, input);
  if (gathered) {
    const dueAt = await queue(input, gathered, { kind: "slack", channelId }, message);
    return { ok: true, output: { sent: false, queued: true, dueAt, channelId } };
  }

  const runId = input.visualWorkflowRunId;
  // One thread per channel, however the step wrote the channel's id.
  const threadChannelId = fromCanonicalSlackChannelId(channelId);
  let threadTs: string | null = null;
  if (runId && input.replyInThread) {
    // A failed lookup only costs the thread: the message still goes to the channel.
    const lookup = await fromThrowableAsync(findSlackThread(runId, threadChannelId));
    if (isErr(lookup)) {
      logger.warn(
        { visualWorkflowRunId: runId, nodeId: input.nodeId },
        "slack thread lookup failed",
      );
    } else {
      threadTs = lookup.value;
    }
  }

  const result = await runWorkspaceAutomationSlackNotificationTool({
    organizationId: input.organizationId,
    channelId,
    message,
    ...(threadTs ? { threadTs } : {}),
  });
  if (!result.ok) return failure(result.error.code, result.error.message);

  const postedTs = result.value?.ts ?? null;
  if (runId && !threadTs && postedTs) {
    // Kept only for the run's first message to the channel: a later one finds the row there.
    // The message is out, so failing to remember its thread must not fail (and repeat) the step.
    const recorded = await fromThrowableAsync(
      db
        .insert(schema.visualWorkflowSlackThreads)
        .values({ runId, channelId: threadChannelId, threadTs: postedTs })
        .onConflictDoNothing(),
    );
    if (isErr(recorded)) {
      logger.warn(
        { visualWorkflowRunId: runId, nodeId: input.nodeId },
        "slack thread not recorded",
      );
    }
  }

  return {
    ok: true,
    output: {
      sent: true,
      channelId,
      ...(threadTs ? { threadTs, repliedInThread: true } : {}),
    },
  };
}

/** Sends an email step's message, or holds it when the step gathers. */
export async function runNotifyEmailAction(
  input: NotifyStepRun & {
    provider: EmailProviderSlug;
    workosUserId?: string;
    from: string;
    recipients: string;
    subject: string;
    message: string;
    send?: VisualNotifySend;
  },
): Promise<VisualWorkflowNodeExecutionResult> {
  const { from, subject, message, provider } = input;
  const workosUserId = input.workosUserId?.trim();

  if (!workosUserId) {
    return failure(
      "email_provider_not_connected",
      "Reconnect the email provider in Integrations and save the workflow before sending email.",
    );
  }
  if (!z.email().safeParse(from).success) {
    return failure("missing_from", "Sender email address is required.");
  }
  const recipients = splitEmailRecipients(input.recipients);
  if (
    recipients.length === 0 ||
    recipients.some((recipient) => !z.email().safeParse(recipient).success)
  ) {
    return failure("missing_recipients", "At least one recipient is required.");
  }
  if (!subject) return failure("missing_subject", "Email subject is required.");
  if (!message) return failure("missing_message", "Email message is required.");

  const gathered = await shouldQueue(input.send, input);
  if (gathered) {
    const dueAt = await queue(
      input,
      gathered,
      {
        kind: "email",
        provider,
        workosUserId,
        from,
        // Sorted so the same people in another order still share one email.
        recipients: [...recipients].sort().join(", "),
        subject,
      },
      message,
    );
    return {
      ok: true,
      output: {
        sent: false,
        queued: true,
        dueAt,
        provider,
        recipientCount: recipients.length,
      },
    };
  }

  const result = await runWorkspaceAutomationEmailNotificationTool({
    organizationId: input.organizationId,
    provider,
    workosUserId,
    from,
    recipients,
    subject,
    message,
  });
  if (!result.ok) return failure(result.error.code, result.error.message);

  return { ok: true, output: { sent: true, provider, recipientCount: recipients.length } };
}
