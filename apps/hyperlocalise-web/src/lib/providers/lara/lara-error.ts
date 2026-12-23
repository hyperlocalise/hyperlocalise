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
/** The codes of `internal/mt/errors.go`, and a timeout, which is not retried. */
export type LaraErrorCode =
  | "mt_auth_failed"
  | "mt_rate_limited"
  | "mt_upstream_unavailable"
  | "mt_upstream_error"
  | "mt_timeout";

/** Its message never holds what Lara wrote, which can quote the source text. */
export class LaraError extends Error {
  readonly code: LaraErrorCode;
  readonly statusCode?: number;
  /** How long Lara asked us to wait, when it said. */
  readonly retryAfterMs?: number;

  constructor(
    code: LaraErrorCode,
    message: string,
    details: { statusCode?: number; retryAfterMs?: number } = {},
  ) {
    super(message);
    this.name = "LaraError";
    this.code = code;
    this.statusCode = details.statusCode;
    this.retryAfterMs = details.retryAfterMs;
  }
}
