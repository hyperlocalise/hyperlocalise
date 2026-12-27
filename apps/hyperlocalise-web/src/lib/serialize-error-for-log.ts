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
import { safeErrorMessage, safeLogText, safeStack } from "@/lib/safe-error-log-fields";

/** Causes can point back at each other. */
const MAX_CAUSE_DEPTH = 3;

type SerializedLogError = Record<string, unknown>;

export function isError(value: unknown): value is Error {
  return value instanceof Error;
}

/** The rest of an address can name a repository, a workspace or a file. */
function urlHost(url: string | undefined): string | undefined {
  return url && URL.canParse(url) ? new URL(url).host : undefined;
}

/**
 * An error as log fields. Its message is cleaned of customers' data, and the provider's answer is
 * left out.
 */
export function errorToLogObject(error: Error, causeDepth = 0): SerializedLogError {
  const details: SerializedLogError = {
    name: error.name,
    message: safeErrorMessage(error),
    stack: safeStack(error),
    // Anything else thrown as a cause can hold a request or an answer.
    cause:
      error.cause instanceof Error && causeDepth < MAX_CAUSE_DEPTH
        ? errorToLogObject(error.cause, causeDepth + 1)
        : undefined,
  };

  const maybeApiError = error as Error & {
    response?: { status?: number; statusText?: string; url?: string };
    sandboxId?: string;
    command?: string;
    argCount?: number;
    argFlags?: string[];
    responseStatus?: number;
    responseStatusText?: string;
    responseUrl?: string;
    providerErrorCode?: string;
    providerErrorMessage?: string;
    providerRequestId?: string;
  };
  if (maybeApiError.response) {
    details.responseStatus = maybeApiError.response.status;
    details.responseStatusText = maybeApiError.response.statusText;
    details.responseHost = urlHost(maybeApiError.response.url);
  }
  if (maybeApiError.sandboxId !== undefined) {
    details.sandboxId = maybeApiError.sandboxId;
  }
  if (maybeApiError.command !== undefined) {
    details.command = maybeApiError.command;
  }
  if (maybeApiError.argCount !== undefined) {
    details.argCount = maybeApiError.argCount;
  }
  if (maybeApiError.argFlags !== undefined) {
    details.argFlags = maybeApiError.argFlags;
  }
  if (maybeApiError.responseStatus !== undefined) {
    details.responseStatus = maybeApiError.responseStatus;
  }
  if (maybeApiError.responseStatusText !== undefined) {
    details.responseStatusText = maybeApiError.responseStatusText;
  }
  if (maybeApiError.responseUrl !== undefined) {
    details.responseHost = urlHost(maybeApiError.responseUrl);
  }
  if (maybeApiError.providerErrorCode !== undefined) {
    details.providerErrorCode = maybeApiError.providerErrorCode;
  }
  if (maybeApiError.providerErrorMessage !== undefined) {
    details.providerErrorMessage = safeLogText(maybeApiError.providerErrorMessage);
  }
  if (maybeApiError.providerRequestId !== undefined) {
    details.providerRequestId = maybeApiError.providerRequestId;
  }

  return details;
}

export function serializeErrorForLog(error: unknown): SerializedLogError {
  if (!isError(error)) {
    const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown };
    return {
      error: safeErrorMessage(error),
      code: typeof code === "string" || typeof code === "number" ? code : undefined,
      status: typeof status === "number" ? status : undefined,
    };
  }

  return errorToLogObject(error);
}
