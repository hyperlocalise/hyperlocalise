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

/** Fields added to every log line, such as the ID of the request it was logged in. */
type LogContext = Record<string, unknown>;

let source: () => LogContext | undefined = () => undefined;

export function setLogContextSource(next: () => LogContext | undefined) {
  source = next;
}

export function readLogContext(): LogContext | undefined {
  return source();
}
