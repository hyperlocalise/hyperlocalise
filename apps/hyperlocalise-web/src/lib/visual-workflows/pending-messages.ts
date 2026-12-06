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
import { createHash } from "node:crypto";

import { and, asc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";

import { fromCanonicalSlackChannelId } from "@/lib/agents/slack/channel-query";
import {
  runWorkspaceAutomationEmailNotificationTool,
  runWorkspaceAutomationSlackNotificationTool,
} from "@/lib/agents/workspace-automation/notification-tools";
import { db, schema } from "@/lib/database/client";
import type { VisualWorkflowPendingMessageTarget } from "@/lib/database/schema/visual-workflow-infrastructure";
import { isEmailProviderSlug } from "@/lib/email/constants";
import { createLogger } from "@/lib/log";
import { fromThrowableAsync, isErr } from "@/lib/primitives/result/results";

import type { VisualNotifySend } from "./schema/types";

const logger = createLogger("visual-workflow-pending-messages");

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Slack shows a message of about 4,000 characters in full; a joined message stays under it. */
export const PENDING_MESSAGE_SLACK_TEXT_LIMIT = 3_500;
/** How long after it was due a message that keeps failing to send is retried before it is dropped. */
export const PENDING_MESSAGE_RETRY_LIMIT_MS = 24 * HOUR_MS;
/** A message late by more than this is retried only every `PENDING_MESSAGE_SLOW_RETRY_MINUTES`. */
const PENDING_MESSAGE_FAST_RETRY_MS = 10 * MINUTE_MS;
const PENDING_MESSAGE_SLOW_RETRY_MINUTES = 15;
/** Targets one sweep sends to, so a backlog cannot outlast the cron tick. */
const SWEEP_GATHER_KEY_LIMIT = 100;

type PendingMessageRow = typeof schema.visualWorkflowPendingMessages.$inferSelect;

/** A send mode that holds the message for the sweep, as opposed to sending it with the step. */
export type GatheredNotifySend = Exclude<VisualNotifySend, { mode: "each" }>;

export function isGatheredNotifySend(
  send: VisualNotifySend | undefined,
): send is GatheredNotifySend {
  return send !== undefined && send.mode !== "each";
}

/**
 * What ties the messages that leave together: the workflow, the step and where the message goes.
 * The target is hashed so the key holds no address.
 */
export function buildPendingMessageGatherKey(input: {
  workflowId: string;
  nodeId: string;
  target: VisualWorkflowPendingMessageTarget;
}): string {
  const target =
    input.target.kind === "slack"
      ? // The id the step wrote, with or without its `slack:` prefix, is one channel.
        ["slack", fromCanonicalSlackChannelId(input.target.channelId)]
      : [
          "email",
          input.target.provider,
          input.target.from.toLowerCase(),
          input.target.recipients.toLowerCase(),
          input.target.subject,
        ];
  const hash = createHash("sha256").update(JSON.stringify(target)).digest("hex");
  return `${input.workflowId}/${input.nodeId}/${hash}`;
}

/**
 * When a held message leaves. `gather` joins the open window of its target when there is one
 * (`openWindowDueAt`), else opens one; `hourly` is the next top of the hour and `daily` the next
 * time the clock reads `hourUtc`, both in UTC.
 */
export function computePendingMessageDueAt(
  send: GatheredNotifySend,
  now: Date,
  openWindowDueAt?: Date | null,
): Date {
  switch (send.mode) {
    case "gather":
      return openWindowDueAt ?? new Date(now.getTime() + Math.max(send.minutes, 1) * MINUTE_MS);
    case "hourly":
      return new Date((Math.floor(now.getTime() / HOUR_MS) + 1) * HOUR_MS);
    case "daily": {
      const due = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), send.hourUtc),
      );
      if (due.getTime() <= now.getTime()) due.setUTCDate(due.getUTCDate() + 1);
      return due;
    }
  }
}

/**
 * Holds a step's message for the sweep. Queuing is keyed by the step run (`stepKey`), so a step
 * that is retried queues once and gets the same `dueAt` back.
 */
export async function queuePendingWorkflowMessage(input: {
  organizationId: string;
  workflowId: string;
  runId?: string;
  nodeId: string;
  stepKey: string;
  target: VisualWorkflowPendingMessageTarget;
  message: string;
  send: GatheredNotifySend;
  now?: Date;
}): Promise<{ dueAt: Date; alreadyQueued: boolean }> {
  const now = input.now ?? new Date();
  const gatherKey = buildPendingMessageGatherKey(input);
  const table = schema.visualWorkflowPendingMessages;

  return db.transaction(async (tx) => {
    // Two runs that open a window at the same moment must end up in the same one.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${gatherKey}, 0))`);

    const [existing] = await tx
      .select({ dueAt: table.dueAt })
      .from(table)
      .where(and(eq(table.workflowId, input.workflowId), eq(table.stepKey, input.stepKey)))
      .limit(1);
    if (existing) return { dueAt: existing.dueAt, alreadyQueued: true };

    let openWindowDueAt: Date | null = null;
    if (input.send.mode === "gather") {
      // Only a window still to come is open: one already due (or failing and retried) is not
      // joined, so a new message keeps its own wait and its own retries.
      const [open] = await tx
        .select({ dueAt: table.dueAt })
        .from(table)
        .where(and(eq(table.gatherKey, gatherKey), isNull(table.sentAt), gt(table.dueAt, now)))
        .orderBy(asc(table.dueAt))
        .limit(1);
      openWindowDueAt = open?.dueAt ?? null;
    }
    const dueAt = computePendingMessageDueAt(input.send, now, openWindowDueAt);

    const inserted = await tx
      .insert(table)
      .values({
        organizationId: input.organizationId,
        workflowId: input.workflowId,
        runId: input.runId ?? null,
        nodeId: input.nodeId,
        gatherKey,
        stepKey: input.stepKey,
        target: input.target,
        message: input.message,
        dueAt,
        createdAt: now,
      })
      .onConflictDoNothing({ target: [table.workflowId, table.stepKey] })
      .returning({ dueAt: table.dueAt });
    if (inserted[0]) return { dueAt: inserted[0].dueAt, alreadyQueued: false };

    // The same step run queued under another target meanwhile (its lock is a different one).
    const [raced] = await tx
      .select({ dueAt: table.dueAt })
      .from(table)
      .where(and(eq(table.workflowId, input.workflowId), eq(table.stepKey, input.stepKey)))
      .limit(1);
    return { dueAt: raced?.dueAt ?? dueAt, alreadyQueued: true };
  });
}

function updatesLine(count: number) {
  return `${count} updates`;
}

/** The longest a message's line is once a batch has to be shortened to fit. */
const COMPACT_LINE_LIMIT = 200;

/** A message cut to its first line that says something, for a batch too long to send whole. */
export function compactGatheredMessage(message: string, limit = COMPACT_LINE_LIMIT): string {
  const line =
    message
      .split("\n")
      .map((part) => part.trim())
      .find(Boolean) ?? "";
  const shortened = message.trim() !== line;
  if (line.length > limit) return `${line.slice(0, limit - 1)}…`;
  return shortened ? `${line} …` : line;
}

/** One Slack message of a batch, and which held messages (by position) it carries. */
export type GatheredSlackPart = { text: string; indexes: number[] };

/**
 * The Slack messages for the held messages of a target, so that none is left out:
 *
 * - a lone message goes as it is;
 * - several that fit the limit go as one message, a blank line apart under a count;
 * - several that do not fit are each shortened to their first line and listed, one per line;
 * - if even that is over the limit, the list continues in further messages.
 */
export function planGatheredSlackMessages(
  messages: readonly string[],
  limit = PENDING_MESSAGE_SLACK_TEXT_LIMIT,
): GatheredSlackPart[] {
  if (messages.length === 0) return [];
  if (messages.length === 1) return [{ text: messages[0]!, indexes: [0] }];

  const header = updatesLine(messages.length);
  const whole = [header, ...messages].join("\n\n");
  if (whole.length <= limit) {
    return [{ text: whole, indexes: messages.map((_, index) => index) }];
  }

  const parts: GatheredSlackPart[] = [];
  let lines: string[] = [header];
  let indexes: number[] = [];
  let length = header.length;
  messages.forEach((message, index) => {
    // A line never takes more than a part can hold beside its heading.
    const room = Math.max(limit - header.length - 20, 20);
    const line = `• ${compactGatheredMessage(message, Math.min(COMPACT_LINE_LIMIT, room))}`;
    if (indexes.length > 0 && length + 1 + line.length > limit) {
      parts.push({ text: lines.join("\n"), indexes });
      lines = [`${header} (continued)`];
      indexes = [];
      length = lines[0]!.length;
    }
    lines.push(line);
    indexes.push(index);
    length += 1 + line.length;
  });
  parts.push({ text: lines.join("\n"), indexes });
  return parts;
}

/** One email for the held messages of a target: bodies joined the way Slack's are, nothing cut. */
export function composeGatheredEmail(
  subject: string,
  messages: readonly string[],
): { subject: string; message: string } {
  if (messages.length <= 1) return { subject, message: messages[0] ?? "" };
  const header = updatesLine(messages.length);
  return {
    subject: `${subject} (${header})`,
    message: [header, ...messages].join("\n\n"),
  };
}

export type PendingMessageSendFailure = { code: string };

export type PendingMessageSenders = {
  slack: (input: {
    organizationId: string;
    channelId: string;
    message: string;
  }) => Promise<{ ok: true } | { ok: false; error: PendingMessageSendFailure }>;
  email: (input: {
    organizationId: string;
    target: Extract<VisualWorkflowPendingMessageTarget, { kind: "email" }>;
    subject: string;
    message: string;
  }) => Promise<{ ok: true } | { ok: false; error: PendingMessageSendFailure }>;
};

export function splitEmailRecipients(recipients: string): string[] {
  return recipients
    .split(/[\n,;]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const defaultSenders: PendingMessageSenders = {
  slack: async (input) => {
    const result = await runWorkspaceAutomationSlackNotificationTool(input);
    return result.ok ? { ok: true } : { ok: false, error: { code: result.error.code } };
  },
  email: async (input) => {
    if (!isEmailProviderSlug(input.target.provider) || !input.target.workosUserId) {
      return { ok: false, error: { code: "email_provider_not_connected" } };
    }
    const result = await runWorkspaceAutomationEmailNotificationTool({
      organizationId: input.organizationId,
      provider: input.target.provider,
      workosUserId: input.target.workosUserId,
      from: input.target.from,
      recipients: splitEmailRecipients(input.target.recipients),
      subject: input.subject,
      message: input.message,
    });
    return result.ok ? { ok: true } : { ok: false, error: { code: result.error.code } };
  },
};

export type SweepPendingWorkflowMessagesResult = {
  /** Targets a message was sent to. */
  sent: number;
  /** Held messages those sends carried. */
  messages: number;
  /** Targets whose send failed and will be tried again. */
  retried: number;
  /** Held messages dropped after failing for longer than the retry limit. */
  abandoned: number;
};

/** How long a sweep may hold messages it took before another sweep may take them again. */
export const PENDING_MESSAGE_CLAIM_MS = 5 * MINUTE_MS;

/**
 * Reads the time a claim is taken or checked at: the clock when it happens, not when the sweep
 * began. A sweep that runs long would otherwise stamp leases that have already run out, and the
 * next sweep would take its messages while it is still sending them.
 */
export type PendingMessageClock = () => Date;

const wallClock: PendingMessageClock = () => new Date();

function unclaimed(claimAt: Date) {
  const table = schema.visualWorkflowPendingMessages;
  return or(
    isNull(table.claimedAt),
    lte(table.claimedAt, new Date(claimAt.getTime() - PENDING_MESSAGE_CLAIM_MS)),
  );
}

/**
 * Takes the due, unsent messages of a target for this sweep. The claim is a lease, not the sent
 * mark: a second sweep finds the rows claimed and takes none, and if this sweep dies before it
 * marks them sent the claim lapses and a later sweep sends them. A message can therefore go twice
 * (the sweep died after Slack took it), but is never lost.
 */
async function claimDuePendingMessages(
  gatherKey: string,
  now: Date,
  clock: PendingMessageClock,
): Promise<PendingMessageRow[]> {
  const table = schema.visualWorkflowPendingMessages;
  const claimAt = clock();
  const rows = await db
    .update(table)
    .set({ claimedAt: claimAt })
    .where(
      and(
        eq(table.gatherKey, gatherKey),
        isNull(table.sentAt),
        // Due-ness is the sweep's: what was due when it began.
        lte(table.dueAt, now),
        unclaimed(claimAt),
      ),
    )
    .returning();
  return rows.sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
}

async function markPendingMessagesSent(ids: readonly string[], now: Date) {
  if (ids.length === 0) return;
  const table = schema.visualWorkflowPendingMessages;
  await db
    .update(table)
    .set({ sentAt: now, claimedAt: null })
    .where(inArray(table.id, [...ids]));
}

/**
 * Sends the claimed messages and marks sent the ones that went, part by part, so a later part
 * that fails does not send the earlier ones again. Returns the rows that were not sent.
 */
async function sendClaimedMessages(
  rows: readonly PendingMessageRow[],
  senders: PendingMessageSenders,
  now: Date,
): Promise<
  { ok: true } | { ok: false; error: PendingMessageSendFailure; unsent: PendingMessageRow[] }
> {
  const first = rows[0]!;
  const messages = rows.map((row) => row.message);
  const target = first.target;

  if (target.kind === "email") {
    const outcome = await fromThrowableAsync(
      senders.email({
        organizationId: first.organizationId,
        target,
        ...composeGatheredEmail(target.subject, messages),
      }),
    );
    const failure = isErr(outcome)
      ? { code: "send_threw" }
      : outcome.value.ok
        ? null
        : outcome.value.error;
    if (failure) return { ok: false, error: failure, unsent: [...rows] };
    await markPendingMessagesSent(
      rows.map((row) => row.id),
      now,
    );
    return { ok: true };
  }

  const parts = planGatheredSlackMessages(messages);
  for (const [position, part] of parts.entries()) {
    const outcome = await fromThrowableAsync(
      senders.slack({
        organizationId: first.organizationId,
        channelId: target.channelId,
        message: part.text,
      }),
    );
    const failure = isErr(outcome)
      ? { code: "send_threw" }
      : outcome.value.ok
        ? null
        : outcome.value.error;
    if (failure) {
      const unsent = parts.slice(position).flatMap((left) => left.indexes.map((i) => rows[i]!));
      return { ok: false, error: failure, unsent };
    }
    await markPendingMessagesSent(
      part.indexes.map((index) => rows[index]!.id),
      now,
    );
  }
  return { ok: true };
}

/**
 * Sends the held notifications that are due: one message per target, carrying every due message
 * of that target in the order the steps queued them. Runs every minute from the cron.
 *
 * A message is marked sent only after its send succeeded. A send that fails puts its messages
 * back for the next sweep (every minute at first, then every 15 minutes), until they are a day
 * late and are dropped; a sweep that dies mid-send leaves a claim that lapses after
 * `PENDING_MESSAGE_CLAIM_MS`. A batch too long for one Slack message is shortened to a line per
 * message and, if need be, continued in further messages (`planGatheredSlackMessages`). A workflow that was paused meanwhile
 * still sends; one that was deleted took its held messages with it.
 */
export async function sweepPendingWorkflowMessages(
  options: {
    now?: Date;
    senders?: Partial<PendingMessageSenders>;
    organizationId?: string;
    /** The clock claims are stamped and checked with; the wall clock unless a test sets one. */
    clock?: PendingMessageClock;
  } = {},
): Promise<SweepPendingWorkflowMessagesResult> {
  const now = options.now ?? new Date();
  const senders = { ...defaultSenders, ...options.senders };
  const clock = options.clock ?? wallClock;
  const table = schema.visualWorkflowPendingMessages;
  const result: SweepPendingWorkflowMessagesResult = {
    sent: 0,
    messages: 0,
    retried: 0,
    abandoned: 0,
  };

  const slowRetryTick = now.getUTCMinutes() % PENDING_MESSAGE_SLOW_RETRY_MINUTES === 0;
  const due = await db
    .select({ gatherKey: table.gatherKey })
    .from(table)
    .where(
      and(
        isNull(table.sentAt),
        lte(table.dueAt, now),
        unclaimed(clock()),
        options.organizationId ? eq(table.organizationId, options.organizationId) : undefined,
      ),
    )
    .groupBy(table.gatherKey)
    // A target whose send keeps failing is tried less often once it is clearly not a blip.
    .having(
      slowRetryTick
        ? undefined
        : sql`min(${table.dueAt}) > ${new Date(now.getTime() - PENDING_MESSAGE_FAST_RETRY_MS)}`,
    )
    .orderBy(sql`min(${table.dueAt})`)
    .limit(SWEEP_GATHER_KEY_LIMIT);

  for (const { gatherKey } of due) {
    const rows = await claimDuePendingMessages(gatherKey, now, clock);
    if (rows.length === 0) continue;

    const outcome = await sendClaimedMessages(rows, senders, now);
    if (outcome.ok) {
      result.sent += 1;
      result.messages += rows.length;
      continue;
    }
    if (outcome.unsent.length < rows.length) {
      // Earlier parts of a long batch went before a later one failed.
      result.sent += 1;
      result.messages += rows.length - outcome.unsent.length;
    }

    // Measured from the message itself: when it was queued, or when it was due if that was
    // later (a daily digest). A message is never dropped for a window older than it.
    const expired = outcome.unsent.filter(
      (row) =>
        now.getTime() - Math.max(row.createdAt.getTime(), row.dueAt.getTime()) >
        PENDING_MESSAGE_RETRY_LIMIT_MS,
    );
    const retry = outcome.unsent.filter((row) => !expired.includes(row));
    if (retry.length > 0) {
      await db
        .update(table)
        .set({ claimedAt: null })
        .where(
          inArray(
            table.id,
            retry.map((row) => row.id),
          ),
        );
      result.retried += 1;
    }
    // Dropped messages are closed as sent so the sweep stops finding them.
    await markPendingMessagesSent(
      expired.map((row) => row.id),
      now,
    );
    result.abandoned += expired.length;
    // Ids only: the text, the channel and the addresses are the customer's.
    logger.warn(
      {
        organizationId: rows[0]!.organizationId,
        visualWorkflowId: rows[0]!.workflowId,
        nodeId: rows[0]!.nodeId,
        targetKind: rows[0]!.target.kind,
        errorCode: outcome.error.code,
        retriedMessageIds: retry.map((row) => row.id),
        abandonedMessageIds: expired.map((row) => row.id),
      },
      expired.length > 0
        ? "gathered workflow message dropped after failing past the retry limit"
        : "gathered workflow message failed to send; will retry",
    );
  }

  return result;
}
