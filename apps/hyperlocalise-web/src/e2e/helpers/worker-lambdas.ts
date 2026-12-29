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
import { randomUUID } from "node:crypto";

import {
  GetEventSourceMappingCommand,
  InvokeCommand,
  LambdaClient,
  ListEventSourceMappingsCommand,
  UpdateEventSourceMappingCommand,
} from "@aws-sdk/client-lambda";
import {
  GetQueueAttributesCommand,
  PurgeQueueCommand,
  SendMessageCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import { expect, vi } from "vite-plus/test";

import { BACKGROUND_WORK } from "./public-api";

/** Floci, from this machine. docker/floci-e2e/setup-aws.py names each worker's queue after it. */
const FLOCI_URL = process.env.E2E_FLOCI_URL ?? "http://localhost:4566";
const clientConfig = {
  endpoint: FLOCI_URL,
  region: "us-east-1",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
};
const lambda = new LambdaClient(clientConfig);
const sqs = new SQSClient(clientConfig);

const queueUrl = (worker: string) => `${FLOCI_URL}/000000000000/${worker}`;

async function setWorkerEnabled(worker: string, enabled: boolean) {
  const { EventSourceMappings: mappings } = await lambda.send(
    new ListEventSourceMappingsCommand({ FunctionName: worker }),
  );
  const uuid = mappings?.[0]?.UUID;
  if (!uuid) {
    throw new Error(`No queue feeds the worker ${worker}`);
  }
  await lambda.send(new UpdateEventSourceMappingCommand({ UUID: uuid, Enabled: enabled }));
  await vi.waitFor(async () => {
    const mapping = await lambda.send(new GetEventSourceMappingCommand({ UUID: uuid }));
    expect(mapping.State).toBe(enabled ? "Turned on" : "Turned off");
  }, BACKGROUND_WORK);
}

/**
 * Keeps a worker from reading its queue while `run` runs, so a test can act on a job between two
 * steps. Messages wait in the queue and are read afterwards, even when `run` fails.
 */
export async function withWorkerPaused<T>(worker: string, run: () => Promise<T>) {
  await setWorkerEnabled(worker, false);
  try {
    return await run();
  } finally {
    await setWorkerEnabled(worker, true);
  }
}

/** Sends a worker a message, as the step before it does. */
export async function sendToWorker(worker: string, groupId: string, message: object) {
  await sqs.send(
    new SendMessageCommand({
      QueueUrl: queueUrl(worker),
      MessageBody: JSON.stringify(message),
      MessageGroupId: groupId,
    }),
  );
}

async function countMessages(worker: string) {
  const { Attributes: attributes } = await sqs.send(
    new GetQueueAttributesCommand({
      QueueUrl: queueUrl(worker),
      AttributeNames: ["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"],
    }),
  );
  return {
    waiting: Number(attributes?.ApproximateNumberOfMessages),
    inProgress: Number(attributes?.ApproximateNumberOfMessagesNotVisible),
  };
}

/** Waits until this many messages wait for a paused worker. */
export async function waitForWaitingMessages(worker: string, count: number) {
  await vi.waitFor(async () => {
    expect(await countMessages(worker)).toEqual({ waiting: count, inProgress: 0 });
  }, BACKGROUND_WORK);
}

/** Waits until a worker has dealt with every message in its queue. */
export async function waitForIdleWorker(worker: string) {
  await waitForWaitingMessages(worker, 0);
}

/** Throws away the messages that wait for a worker, as if the queue had lost them. */
export async function loseMessages(worker: string) {
  // SQS allows one purge of a queue a minute, and refuses the next one until then.
  await vi.waitFor(
    () => sqs.send(new PurgeQueueCommand({ QueueUrl: queueUrl(worker) })),
    BACKGROUND_WORK,
  );
  await waitForIdleWorker(worker);
}

/** Runs a function itself, such as a scheduled one that no queue feeds, and returns its answer. */
export async function invokeFunction<T>(name: string, event?: object): Promise<T> {
  const result = await lambda.send(
    new InvokeCommand({
      FunctionName: name,
      ...(event ? { Payload: Buffer.from(JSON.stringify(event)) } : {}),
    }),
  );
  const payload = result.Payload ? Buffer.from(result.Payload).toString("utf8") : "";
  if (result.FunctionError) {
    throw new Error(`The function ${name} failed: ${payload}`);
  }
  return JSON.parse(payload) as T;
}

/**
 * Hands a worker one message directly, as its queue would, and returns whether it accepted it.
 * For a worker whose queue other tests also fill, so that waiting for an empty queue can fail.
 */
export async function deliverToWorker(worker: string, message: object): Promise<boolean> {
  const messageId = randomUUID();
  const event = {
    Records: [{ messageId, eventSource: "aws:sqs", body: JSON.stringify(message) }],
  };
  const { batchItemFailures } = await invokeFunction<{ batchItemFailures: unknown[] | null }>(
    worker,
    event,
  );
  return (batchItemFailures ?? []).length === 0;
}
