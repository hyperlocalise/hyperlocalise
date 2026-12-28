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

/** What an action answers go-svc with: `result` when it worked, or an error code and its words. */
export type ActionResult = { status: number; body: Record<string, unknown> };

export function fail(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): ActionResult {
  return { status, body: { error: code, message, ...(details ? { details } : {}) } };
}

export function ok(body: Record<string, unknown>, status = 200): ActionResult {
  return { status, body: { result: body } };
}

export function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
