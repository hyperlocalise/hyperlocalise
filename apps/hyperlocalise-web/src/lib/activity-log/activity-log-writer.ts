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
import "server-only";

import { randomUUID } from "node:crypto";

import { SendMessageBatchCommand, SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";

import { env } from "@/lib/env";
import { createLogger, serializeErrorForLog, type Logger } from "@/lib/log";
import {
  ACTIVITY_LOG_SQS_SCHEMA_VERSION,
  assertSafeActivityLogPayload,
  type ActivityLogEventInput,
  type ActivityLogEnqueueError,
  type ActivityLogSqsMessage,
  type ActivityLogWorkflowEvent,
} from "@/lib/activity-log/activity-log-contract";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, ok, type Result } from "@/lib/primitives/result/results";

const logger = createLogger("activity-log-writer");
const sqsClient = new SQSClient({
  region: env.AWS_REGION,
  ...(env.AWS_ROLE_ARN
    ? {
        credentials: awsCredentialsProvider({
          audience: "sts.amazonaws.com",
          roleArn: env.AWS_ROLE_ARN,
        }),
      }
    : {}),
});
export const ACTIVITY_LOG_SQS_SEND_TIMEOUT_MS = 2_000;

export type ActivityLogWriterLogger = Pick<Logger, "error">;

export type ActivityLogWriterOptions = {
  correlationId?: string;
  logger?: ActivityLogWriterLogger;
  signal?: AbortSignal;
};

function logWriteFailure(
  log: ActivityLogWriterLogger,
  input: ActivityLogEventInput,
  correlationId: string,
  failure: "payload_validation" | "sqs_enqueue",
  error?: unknown,
): void {
  log.error(
    {
      correlationId,
      eventType: input.eventType,
      failure,
      organizationId: input.organizationId,
      targetId: input.targetId,
      targetKind: input.targetKind,
      ...(error ? { error: serializeErrorForLog(error) } : {}),
    },
    "workspace activity log enqueue failed",
  );
}

export type ActivityLogEnqueueRecord = {
  createdAt: Date;
  id: string;
};

type ActivityLogEnqueueResult = Result<ActivityLogEnqueueRecord, ActivityLogEnqueueError>;

/** SQS accepts at most 10 entries per SendMessageBatch call. */
export const ACTIVITY_LOG_SQS_BATCH_SIZE = 10;
/** Stays under SQS's oldest per-batch payload limit (256 KiB) so no account setting matters. */
const ACTIVITY_LOG_SQS_BATCH_MAX_BYTES = 256 * 1024;
/** Batch sends in flight at once. */
const ACTIVITY_LOG_SQS_BATCH_CONCURRENCY = 5;

type PreparedActivityLogMessage = {
  body: string;
  bytes: number;
  input: ActivityLogEventInput;
  record: ActivityLogEnqueueRecord;
};

/** Validates an event and builds its SQS message body; null when the payload is unsafe. */
function prepareActivityLogMessage(
  input: ActivityLogEventInput,
): PreparedActivityLogMessage | null {
  try {
    assertSafeActivityLogPayload(input.payload);
  } catch {
    return null;
  }
  const event: ActivityLogWorkflowEvent = {
    ...input,
    createdAt: new Date().toISOString(),
    id: randomUUID(),
  };
  const message: ActivityLogSqsMessage = {
    event,
    messageType: "activity_log",
    schemaVersion: ACTIVITY_LOG_SQS_SCHEMA_VERSION,
  };
  const body = JSON.stringify(message);
  return {
    body,
    bytes: Buffer.byteLength(body, "utf8"),
    input,
    record: { createdAt: new Date(event.createdAt), id: event.id },
  };
}

function sendAbortSignal(options: ActivityLogWriterOptions): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(ACTIVITY_LOG_SQS_SEND_TIMEOUT_MS);
  return options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
}

/** Enqueues one validated activity event without writing to the database. */
export async function enqueueActivityLogEvent(
  input: ActivityLogEventInput,
  options: ActivityLogWriterOptions = {},
): Promise<ActivityLogEnqueueResult> {
  const correlationId = options.correlationId ?? randomUUID();
  const log = options.logger ?? logger;

  const prepared = prepareActivityLogMessage(input);
  if (!prepared) {
    logWriteFailure(log, input, correlationId, "payload_validation");
    return err({ code: "activity_log_enqueue_failed" });
  }

  try {
    await sqsClient.send(
      new SendMessageCommand({
        MessageBody: prepared.body,
        QueueUrl: env.ACTIVITY_LOG_SQS_QUEUE_URL,
      }),
      { abortSignal: sendAbortSignal(options) },
    );

    return ok(prepared.record);
  } catch (error) {
    logWriteFailure(log, input, correlationId, "sqs_enqueue", error);
    return err({ code: "activity_log_enqueue_failed" });
  }
}

type IndexedMessage = { index: number; message: PreparedActivityLogMessage };

/** Groups messages into SQS batches by entry count and total payload size. */
function chunkIntoBatches(messages: IndexedMessage[]): IndexedMessage[][] {
  const batches: IndexedMessage[][] = [];
  let current: IndexedMessage[] = [];
  let currentBytes = 0;
  for (const entry of messages) {
    const full =
      current.length >= ACTIVITY_LOG_SQS_BATCH_SIZE ||
      currentBytes + entry.message.bytes > ACTIVITY_LOG_SQS_BATCH_MAX_BYTES;
    if (current.length > 0 && full) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(entry);
    currentBytes += entry.message.bytes;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

/**
 * Enqueues many activity events, up to 10 per SQS SendMessageBatch call, so a large job costs
 * one round trip per ten events instead of one per event. Each event is still its own SQS
 * message. Results are in input order; failures are logged per event.
 */
export async function enqueueActivityLogEvents(
  inputs: ActivityLogEventInput[],
  options: ActivityLogWriterOptions = {},
): Promise<ActivityLogEnqueueResult[]> {
  const correlationId = options.correlationId ?? randomUUID();
  const log = options.logger ?? logger;
  // Every event starts as failed and is marked enqueued once SQS accepts it.
  const results: ActivityLogEnqueueResult[] = inputs.map(() =>
    err({ code: "activity_log_enqueue_failed" }),
  );

  const prepared: IndexedMessage[] = [];
  inputs.forEach((input, index) => {
    const message = prepareActivityLogMessage(input);
    if (message) {
      prepared.push({ index, message });
      return;
    }
    logWriteFailure(log, input, correlationId, "payload_validation");
  });

  await mapWithConcurrency(
    chunkIntoBatches(prepared),
    ACTIVITY_LOG_SQS_BATCH_CONCURRENCY,
    async (batch) => {
      const fail = (entry: IndexedMessage, error: unknown) => {
        logWriteFailure(log, entry.message.input, correlationId, "sqs_enqueue", error);
        results[entry.index] = err({ code: "activity_log_enqueue_failed" });
      };
      try {
        const response = await sqsClient.send(
          new SendMessageBatchCommand({
            Entries: batch.map((entry) => ({
              Id: String(entry.index),
              MessageBody: entry.message.body,
            })),
            QueueUrl: env.ACTIVITY_LOG_SQS_QUEUE_URL,
          }),
          { abortSignal: sendAbortSignal(options) },
        );
        const failed = new Map((response.Failed ?? []).map((entry) => [entry.Id, entry]));
        for (const entry of batch) {
          const failure = failed.get(String(entry.index));
          if (failure) {
            fail(entry, new Error(`SQS batch entry failed: ${failure.Code ?? "unknown"}`));
          } else {
            results[entry.index] = ok(entry.message.record);
          }
        }
      } catch (error) {
        for (const entry of batch) fail(entry, error);
      }
    },
  );

  return results;
}
