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
/**
 * The codes of `internal/mt/errors.go`, with two of our own: a timeout, which is not retried, and
 * a used-up plan, which trying again can't help.
 */
export type MachineTranslationErrorCode =
  | "mt_auth_failed"
  | "mt_rate_limited"
  | "mt_quota_exceeded"
  | "mt_upstream_unavailable"
  | "mt_upstream_error"
  | "mt_timeout";

/** Its message never holds what the engine wrote, which can quote the source text. */
export class MachineTranslationError extends Error {
  readonly code: MachineTranslationErrorCode;
  readonly statusCode?: number;
  /** How long the engine asked us to wait, when it said. */
  readonly retryAfterMs?: number;

  constructor(
    code: MachineTranslationErrorCode,
    message: string,
    details: { statusCode?: number; retryAfterMs?: number } = {},
  ) {
    super(message);
    this.name = "MachineTranslationError";
    this.code = code;
    this.statusCode = details.statusCode;
    this.retryAfterMs = details.retryAfterMs;
  }
}
