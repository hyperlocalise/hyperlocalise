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
import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { GoSvcClientError, goSvcResponseError, orgPath, type GoSvcRequest } from "./go-svc-request";

/** A slow action that go-svc does outside the request. See internal/operations in the repository. */
export type GoSvcOperation<T> = {
  id: string;
  type: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  result: T | null;
  error: { code: string; message: string; retryable: boolean } | null;
};

/** The action started, but how it ended cannot be read. It may still succeed. */
export const OPERATION_STATUS_UNKNOWN = "operation_status_unknown";

export type RunOperationOptions = GoSvcRequestOptions & {
  /** The same key and body follow the operation that an earlier call started. Random when left out. */
  idempotencyKey?: string;
};

const DEFAULT_WAIT_SECONDS = 2;
/** Reads that may fail in a row before the caller hears of it, about a minute without a network. */
const MAX_FAILED_READS = 10;
const FAILED_READ_WAIT_MS = 5_000;

/**
 * Starts an action that can take minutes, and waits until it has ended. go-svc may also answer when
 * the work is done, because it treats `Prefer` as a wish; that answer has the shape of `T` too.
 *
 * Aborting stops the waiting, not the action. The request that starts it is therefore never aborted:
 * go-svc may be doing the work inside it. Only its answer is no longer waited for.
 */
export async function runOperation<T>(
  request: GoSvcRequest,
  organizationSlug: string,
  path: string,
  body: unknown,
  { signal, idempotencyKey = crypto.randomUUID(), ...options }: RunOperationOptions = {},
): Promise<T> {
  signal?.throwIfAborted();
  // The browser may lose the answer after the action started. The key makes the second request
  // return the same action.
  const headers = { Prefer: "respond-async", "Idempotency-Key": idempotencyKey };
  const start = async () => {
    const response = await request.response(path, {
      method: "POST",
      body,
      headers,
      ...options,
    });
    return { response, answer: await readAnswer(response) };
  };
  const starting = start().catch((error: unknown) => {
    if (error instanceof GoSvcClientError && error.code === "network_error") {
      return start();
    }
    throw error;
  });
  const started = await unlessAborted(starting, signal);
  if (started.response.status !== 202) {
    return started.answer as T;
  }

  let { response } = started;
  let { operation } = started.answer as { operation: GoSvcOperation<T> };
  const operationPath = orgPath(organizationSlug, "operations", operation.id);
  let failedReads = 0;
  while (operation.status === "queued" || operation.status === "running") {
    await wait(failedReads > 0 ? FAILED_READ_WAIT_MS : retryAfterMs(response), signal);
    try {
      response = await request.response(operationPath, { signal });
      ({ operation } = (await readAnswer(response, signal)) as { operation: GoSvcOperation<T> });
      failedReads = 0;
    } catch (error) {
      if (signal?.aborted) {
        throw error;
      }
      failedReads += 1;
      if (!isPassing(error) || failedReads >= MAX_FAILED_READS) {
        // Not the read's own error: it would say that the action failed.
        throw new GoSvcClientError({
          code: OPERATION_STATUS_UNKNOWN,
          message:
            "The connection was lost while waiting. The work may still finish, so check the result before you start it again.",
          cause: error,
        });
      }
    }
  }

  if (operation.status !== "succeeded") {
    throw new GoSvcClientError({
      code: operation.error?.code ?? "operation_cancelled",
      message: operation.error?.message ?? "This was cancelled. Nothing was changed.",
    });
  }
  return operation.result as T;
}

/**
 * Reads the body. The connection can drop after the status arrived, which says as little about the
 * action as no answer at all, so it is the same `network_error`.
 */
async function readAnswer(response: Response, signal?: AbortSignal): Promise<unknown> {
  if (!response.ok) {
    throw await goSvcResponseError(response);
  }
  try {
    return await response.json();
  } catch (cause) {
    signal?.throwIfAborted();
    throw new GoSvcClientError({
      code: "network_error",
      message: "Unable to read the answer of go-svc",
      cause,
    });
  }
}

/** Whether reading again can help: the action goes on while go-svc cannot be reached. */
function isPassing(error: unknown): boolean {
  return (
    error instanceof GoSvcClientError &&
    (error.code === "network_error" || error.status === 429 || (error.status ?? 0) >= 500)
  );
}

function retryAfterMs(response: Response): number {
  const seconds = Number(response.headers.get("Retry-After"));
  return (seconds > 0 ? seconds : DEFAULT_WAIT_SECONDS) * 1_000;
}

/** Rejects as soon as `signal` aborts, and leaves the work itself alone. */
function unlessAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return work;
  }
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}
