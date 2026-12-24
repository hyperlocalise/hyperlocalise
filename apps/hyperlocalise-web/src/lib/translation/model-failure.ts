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
import { NoObjectGeneratedError, NoOutputGeneratedError, RetryError } from "ai";

import type { FailureCause } from "@/lib/job-events/failure-cause";
import {
  MachineTranslationError,
  type MachineTranslationErrorCode,
} from "@/lib/providers/machine-translation/machine-translation-error";

/** The problem of a language the model left out of its answer. */
export const NO_TRANSLATION_PROBLEM = "No translation came back.";

const MAX_CAUSE_DEPTH = 5;
const HTTP_CAUSES: Record<number, FailureCause> = {
  401: "model_auth_failed",
  402: "model_quota_exhausted",
  403: "model_auth_failed",
  404: "model_not_found",
  408: "model_timeout",
  413: "model_input_too_long",
  429: "model_rate_limited",
  504: "model_timeout",
};
/** Providers' own codes, which say more than the status. */
const PROVIDER_CODE_CAUSES: Record<string, FailureCause> = {
  content_filter: "content_filtered",
  content_policy_violation: "content_filtered",
  context_length_exceeded: "model_input_too_long",
  insufficient_quota: "model_quota_exhausted",
  model_not_found: "model_not_found",
};
const MACHINE_TRANSLATION_CAUSES: Record<MachineTranslationErrorCode, FailureCause> = {
  mt_auth_failed: "model_auth_failed",
  mt_rate_limited: "model_rate_limited",
  mt_quota_exceeded: "model_quota_exhausted",
  mt_timeout: "model_timeout",
  mt_upstream_unavailable: "model_unavailable",
  mt_upstream_error: "model_error",
};
const CONNECTION_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EPIPE"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

/** The model answered without anything to parse. The AI SDK's own error drops the reason. */
export class ModelNoOutputError extends Error {
  constructor(readonly finishReason: string | undefined) {
    super("the model returned no output");
    this.name = "ModelNoOutputError";
  }
}

function finishReasonCause(finishReason: unknown, fallback: FailureCause): FailureCause {
  if (finishReason === "length") return "output_truncated";
  if (finishReason === "content-filter") return "content_filtered";
  return fallback;
}

function httpCause(status: number, error: Record<string, unknown>): FailureCause {
  const providerCode = asRecord(asRecord(error.data)?.error)?.code;
  if (typeof providerCode === "string") {
    const cause = PROVIDER_CODE_CAUSES[providerCode.toLowerCase()];
    if (cause) return cause;
  }
  const known = HTTP_CAUSES[status];
  if (known) return known;
  if (status >= 500) return "model_unavailable";
  // Gemini answers an invalid key with a 400 that only its message tells apart.
  if (String(error.message).includes("API key not valid")) return "model_auth_failed";
  return status >= 400 ? "model_request_rejected" : "model_error";
}

/**
 * Names why a model call failed, with the codes `translator.ClassifyFailure` uses in Go. It
 * returns a code only: provider messages can quote the source text, so never store or log them.
 */
export function classifyModelFailure(error: unknown): FailureCause {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    if (RetryError.isInstance(current)) {
      current = current.lastError;
      continue;
    }
    if (current instanceof MachineTranslationError) {
      return current.statusCode === undefined || current.code !== "mt_upstream_error"
        ? MACHINE_TRANSLATION_CAUSES[current.code]
        : httpCause(current.statusCode, {});
    }
    if (current instanceof ModelNoOutputError) {
      return finishReasonCause(current.finishReason, "empty_answer");
    }
    if (NoObjectGeneratedError.isInstance(current)) {
      return finishReasonCause(
        current.finishReason,
        current.text?.trim() ? "model_error" : "empty_answer",
      );
    }
    if (NoOutputGeneratedError.isInstance(current)) return "empty_answer";
    const record = asRecord(current);
    if (!record) break;
    // Provider and gateway errors both carry the HTTP status.
    if (typeof record.statusCode === "number") return httpCause(record.statusCode, record);
    if (record.name === "TimeoutError" || record.name === "AbortError") return "model_timeout";
    if (typeof record.code === "string") {
      if (CONNECTION_CODES.has(record.code)) return "model_unavailable";
      if (record.code === "ETIMEDOUT" || record.code.startsWith("UND_ERR_")) {
        return record.code === "UND_ERR_SOCKET" ? "model_unavailable" : "model_timeout";
      }
    }
    current = record.cause;
  }
  return "model_error";
}

const PERMANENT_CAUSES: ReadonlySet<FailureCause> = new Set([
  "model_auth_failed",
  "model_quota_exhausted",
  "model_not_found",
  "model_input_too_long",
  "model_language_unsupported",
  "content_filtered",
  "provider_key_rejected",
  "provider_quota_exhausted",
  "provider_model_not_found",
]);

/** Whether the same call keeps failing until someone changes the key, account, model or text. */
export function isPermanentModelFailure(cause: FailureCause): boolean {
  return PERMANENT_CAUSES.has(cause);
}
