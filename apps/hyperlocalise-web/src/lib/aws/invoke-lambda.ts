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

export type LambdaInvocationError =
  /** The Lambda could not be called: not deployed, no permission, the network, an AWS fault. */
  | { code: "lambda_invoke_failed"; cause: unknown }
  /** The Lambda is at its concurrency limit. */
  | { code: "lambda_throttled" }
  /** It ran past its own timeout, this call's, or the caller's signal. */
  | { code: "lambda_timed_out" }
  /** It ran out of memory. */
  | { code: "lambda_out_of_memory" }
  /** The request or the response was over the 6 MB limit. */
  | { code: "lambda_payload_too_large" }
  /** It refused the request itself, so sending the same one again fails the same way. */
  | { code: "lambda_invalid_request" }
  /** Any other error the function returned or crashed with. */
  | { code: "lambda_function_error"; functionError: string; errorType: string | null }
  | { code: "lambda_invalid_response" };

/** The Go error type our Lambdas return for a request they refuse; the runtime sends its name. */
const INVALID_REQUEST_ERROR_TYPE = "invalidRequestError";

const functionErrorSchema = z.object({ errorType: z.string().optional() }).passthrough();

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

/**
 * Invokes one of our Lambdas, waits for it, and returns its parsed JSON response. `timeoutMs`
 * should be longer than the Lambda's own timeout, so that the Lambda reports its timeout first.
 */
export async function invokeLambda(
  functionName: string,
  payload: object,
  options: { timeoutMs: number; signal?: AbortSignal },
): Promise<Result<unknown, LambdaInvocationError>> {
  if (options.signal?.aborted) return err({ code: "lambda_timed_out" });
  const timeout = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let output;
  try {
    output = await lambdaClient().send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: "RequestResponse",
        Payload: Buffer.from(JSON.stringify(payload)),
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
      case INVALID_REQUEST_ERROR_TYPE:
        return err({ code: "lambda_invalid_request" });
      default:
        return err({
          code: "lambda_function_error",
          functionError: output.FunctionError,
          errorType,
        });
    }
  }
  if (body === undefined) return err({ code: "lambda_invalid_response" });
  return ok(body);
}
