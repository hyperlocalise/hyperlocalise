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

import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { resolveWorkspaceFileTranslationPipelineFlag } from "@/lib/flags/workspace-flags";
import { storedPreferences } from "@/lib/providers/model-preferences";
import { isMachineTranslationChoice } from "@/lib/providers/shared/model-preferences";
import { loadSandboxByokCredential } from "@/lib/translation/sandbox-byok";
import { resolveSandboxLlmProfile } from "@/lib/translation/sandbox-llm";
import { loadTranslationModelGroups } from "@/lib/translation/translation-model-groups";

import { isFileTranslationPipelineFormat } from "./file-translation-pipeline-plan";

/** The message the file-translation-prepare Lambda reads. Matches its Go contract. */
export type FileTranslationPrepareMessage = {
  version: 1;
  jobId: string;
  runId: string;
  /** Run only these of the job's languages. */
  targetLocales?: string[];
};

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

function prepareQueueUrl(): string | null {
  return env.FILE_TRANSLATION_PREPARE_QUEUE_URL?.trim() || null;
}

/**
 * Whether a file job runs on the queued Go pipeline: the queue is set up, the workspace has the
 * rollout flag, the file is a key-value format, and the job uses the managed model. Every other
 * file job runs in the sandbox workflow.
 */
async function runsOnPipeline(
  jobId: string,
  targetLocales?: string[],
): Promise<{ organizationId: string } | null> {
  if (!prepareQueueUrl()) return null;
  const [job] = await db
    .select({
      organizationId: schema.jobs.organizationId,
      type: schema.translationJobDetails.type,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(eq(schema.jobs.id, jobId))
    .limit(1);
  if (!job || job.type !== "file") return null;
  const input = job.inputPayload as {
    fileFormat?: string;
    metadata?: Record<string, string>;
    targetLocales?: string[];
  } | null;
  if (!input?.fileFormat || !isFileTranslationPipelineFormat(input.fileFormat)) return null;
  if (
    !(await resolveWorkspaceFileTranslationPipelineFlag({ organizationId: job.organizationId }))
  ) {
    return null;
  }
  // The pipeline only runs the managed LLM. A job with a language on anything else goes to the
  // workflow, whether the job pinned that model or the workspace has set it.
  const groups = await loadTranslationModelGroups({
    organizationId: job.organizationId,
    metadata: input.metadata,
    targetLocales: targetLocales?.length ? targetLocales : (input.targetLocales ?? []),
  });
  for (const group of groups) {
    const model = group.model ?? (await storedPreferences(job.organizationId))?.translation;
    if (model && isMachineTranslationChoice(model)) return null;
    if (await loadSandboxByokCredential(job.organizationId, model)) return null;
  }
  if (resolveSandboxLlmProfile(env, null).provider !== "ai_gateway") return null;
  return { organizationId: job.organizationId };
}

/**
 * Starts a file job on the queued Go pipeline when it qualifies, and returns the run ID that
 * owns it. Returns null when the job should run in the sandbox workflow instead.
 * `targetLocales` limits the run to those of the job's languages.
 */
export async function startFileTranslationPipeline(
  jobId: string,
  targetLocales?: string[],
): Promise<string | null> {
  const eligible = await runsOnPipeline(jobId, targetLocales);
  if (!eligible) return null;
  const runId = `ftp_${randomUUID()}`;
  await sqsClient().send(
    new SendMessageCommand({
      QueueUrl: prepareQueueUrl()!,
      MessageBody: JSON.stringify({
        version: 1,
        jobId,
        runId,
        ...(targetLocales?.length ? { targetLocales } : {}),
      } satisfies FileTranslationPrepareMessage),
      // Fair queues: one workspace's large jobs do not hold up the others.
      MessageGroupId: eligible.organizationId,
    }),
  );
  console.info("file_translation.pipeline.started", { jobId, runId });
  return runId;
}
