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
import { SendMessageBatchCommand, SQSClient } from "@aws-sdk/client-sqs";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";

import { env } from "@/lib/env";

/** The message the file-translation-chunk Lambda reads (`apps/file-translation-chunk-lambda`). */
export type FileTranslationChunkMessage = {
  version: 1;
  jobId: string;
  chunkId: string;
  workflowRunId: string;
};

const SQS_BATCH_LIMIT = 10;

let client: SQSClient | null = null;

function sqsClient(): SQSClient {
  client ??= new SQSClient({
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
  return client;
}

/** The pipeline's queue, or null when the pipeline is off and every job uses the sandbox. */
export function fileTranslationPipelineQueueUrl(): string | null {
  return env.FILE_TRANSLATION_PIPELINE_QUEUE_URL?.trim() || null;
}

/**
 * Sends chunk messages. A chunk whose message is lost stays sent; the workflow's periodic check
 * sends it again, so a failure here throws for the step to retry and never loses work.
 */
export async function sendFileTranslationChunks(input: {
  jobId: string;
  workflowRunId: string;
  chunkIds: readonly string[];
}): Promise<void> {
  const queueUrl = fileTranslationPipelineQueueUrl();
  if (!queueUrl) {
    throw new Error("file translation pipeline queue is not configured");
  }
  for (let offset = 0; offset < input.chunkIds.length; offset += SQS_BATCH_LIMIT) {
    const batch = input.chunkIds.slice(offset, offset + SQS_BATCH_LIMIT);
    const result = await sqsClient().send(
      new SendMessageBatchCommand({
        QueueUrl: queueUrl,
        Entries: batch.map((chunkId, index) => ({
          Id: String(index),
          MessageBody: JSON.stringify({
            version: 1,
            jobId: input.jobId,
            chunkId,
            workflowRunId: input.workflowRunId,
          } satisfies FileTranslationChunkMessage),
        })),
      }),
    );
    if (result.Failed && result.Failed.length > 0) {
      throw new Error(`file translation chunk send failed for ${result.Failed.length} chunks`);
    }
  }
}
