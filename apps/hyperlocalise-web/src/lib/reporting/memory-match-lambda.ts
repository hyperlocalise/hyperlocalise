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
import { z } from "zod";

import { invokeLambda, type LambdaInvocationError } from "@/lib/aws/invoke-lambda";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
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

export type MemoryMatchLambdaError = LambdaInvocationError;

const responseSchema = z.object({
  matches: z.array(z.object({ score: z.number().int(), normalizedText: z.string().nullable() })),
});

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
  const response = await invokeLambda(
    functionName,
    { schemaVersion: MEMORY_MATCH_SCHEMA_VERSION, ...request },
    { timeoutMs: MEMORY_MATCH_LAMBDA_TIMEOUT_MS, signal: options.signal },
  );
  if (isErr(response)) return response;
  const parsed = responseSchema.safeParse(response.value);
  if (!parsed.success || parsed.data.matches.length !== request.sourceTexts.length) {
    return err({ code: "lambda_invalid_response" });
  }
  return ok(parsed.data.matches);
}
