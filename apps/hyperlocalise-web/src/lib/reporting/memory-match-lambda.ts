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
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";
import { z } from "zod";

import { env } from "@/lib/env";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import type { MemoryMatch } from "@/lib/reporting/memory-match-index";

/** The request version apps/memory-match-lambda reads. */
const MEMORY_MATCH_SCHEMA_VERSION = 1;
/**
 * At most this many texts, and this many bytes of JSON-encoded text, go in one invocation. A
 * synchronous invocation's request and response are each limited to 6 MB; the response repeats
 * an entry's text per match, which can be twice as long as the text sent, so requests stay well
 * under a third of that, and a payload still too large is split by the caller. Invocations cover
 * ranges of the scope's slices, so a batch is as large as the payload allows: each further batch
 * indexes every slice again.
 */
export const MEMORY_MATCH_LAMBDA_TEXTS = 20_000;
export const MEMORY_MATCH_LAMBDA_BYTES = 1_500_000;
/** Longer than the Lambda's own timeout (3 minutes), so the Lambda reports its timeout first. */
const MEMORY_MATCH_LAMBDA_TIMEOUT_MS = 4 * 60_000;

export type MemoryMatchLambdaRequest = {
  memoryIds: string[];
  sourceLocale: string;
  targetLocale: string;
  sourceTexts: string[];
  /** Only entries with an id after this one: the first slice of a range starts after it. */
  afterId?: string;
  /** Only entries with an id up to this one: the last entry of the range's last slice. */
  throughId?: string;
} & MemoryMatchLogContext;

/** Who the match is for. The Lambda only logs it, so that a reported problem can be traced. */
export type MemoryMatchLogContext = {
  organizationId?: string;
  projectId?: string;
  jobId?: string;
};

export type MemoryMatchLambdaError =
  /** The Lambda could not be called: not deployed, no permission, the network, an AWS fault. */
  | { code: "lambda_invoke_failed"; cause: unknown }
  /** The Lambda is at its concurrency limit. */
  | { code: "lambda_throttled" }
  /** It ran past its own timeout, this call's, or the caller's signal. */
  | { code: "lambda_timed_out" }
  /** It ran out of memory. */
  | { code: "lambda_out_of_memory" }
  /** The request or the response was over the 6 MB limit: send fewer texts. */
  | { code: "lambda_payload_too_large" }
  /** Any other error the function returned or crashed with. */
  | { code: "lambda_function_error"; functionError: string; errorType: string | null }
  | { code: "lambda_invalid_response" };

const functionErrorSchema = z.object({ errorType: z.string().optional() }).passthrough();

const responseSchema = z.object({
  matches: z.array(z.object({ score: z.number().int(), normalizedText: z.string().nullable() })),
});

let client: LambdaClient | undefined;

function lambdaClient(): LambdaClient {
  client ??= new LambdaClient({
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

/** Splits texts into invocations that stay within the Lambda's payload limits. */
export function memoryMatchLambdaBatches(texts: readonly string[]): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  let bytes = 0;
  for (const text of texts) {
    // As sent: JSON escapes control characters, quotes and backslashes, up to six bytes each.
    const size = Buffer.byteLength(JSON.stringify(text), "utf8") + 1;
    if (
      batch.length > 0 &&
      (batch.length === MEMORY_MATCH_LAMBDA_TEXTS || bytes + size > MEMORY_MATCH_LAMBDA_BYTES)
    ) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(text);
    bytes += size;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/**
 * Has the memory-match Lambda score the texts against the scope's approved entries; it reads them
 * from the database itself. One match per text, in order. The Lambda runs apart from this
 * process, so a memory too large for it fails the invocation rather than this function.
 */
export async function invokeMemoryMatchLambda(
  functionName: string,
  request: MemoryMatchLambdaRequest,
  options: { signal?: AbortSignal } = {},
): Promise<Result<MemoryMatch[], MemoryMatchLambdaError>> {
  if (options.signal?.aborted) return err({ code: "lambda_timed_out" });
  const timeout = AbortSignal.timeout(MEMORY_MATCH_LAMBDA_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let output;
  try {
    output = await lambdaClient().send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: "RequestResponse",
        Payload: Buffer.from(
          JSON.stringify({ schemaVersion: MEMORY_MATCH_SCHEMA_VERSION, ...request }),
        ),
      }),
      { abortSignal: signal },
    );
  } catch (cause) {
    if (signal.aborted) return err({ code: "lambda_timed_out" });
    const name = cause instanceof Error ? cause.name : "";
    if (name === "TooManyRequestsException") return err({ code: "lambda_throttled" });
    if (name === "RequestTooLargeException" || name === "RequestEntityTooLargeException") {
      return err({ code: "lambda_payload_too_large" });
    }
    return err({ code: "lambda_invoke_failed", cause });
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(output.Payload ?? new Uint8Array()).toString("utf8"));
  } catch {
    body = undefined;
  }
  // An error the handler returned, a crash, a timeout or running out of memory: the status is
  // still 200, and the payload's errorType says which.
  if (output.FunctionError) {
    const parsed = functionErrorSchema.safeParse(body);
    const errorType = parsed.success ? (parsed.data.errorType ?? null) : null;
    switch (errorType) {
      case "Sandbox.Timedout":
        return err({ code: "lambda_timed_out" });
      case "Runtime.OutOfMemory":
        return err({ code: "lambda_out_of_memory" });
      case "Function.ResponseSizeTooLarge":
        return err({ code: "lambda_payload_too_large" });
      default:
        return err({
          code: "lambda_function_error",
          functionError: output.FunctionError,
          errorType,
        });
    }
  }
  if (body === undefined) return err({ code: "lambda_invalid_response" });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success || parsed.data.matches.length !== request.sourceTexts.length) {
    return err({ code: "lambda_invalid_response" });
  }
  return ok(parsed.data.matches);
}
