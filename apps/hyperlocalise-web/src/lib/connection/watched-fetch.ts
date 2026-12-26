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
import { requestFailed } from "./connection-events";

/** What a gateway answers when the server behind it doesn't. */
const SERVER_IS_DOWN = new Set([502, 503, 504]);

/** The browser's `fetch`, which also tells the app when our servers can't be reached. */
export async function watchedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  try {
    // Looked up each time, so that tests can replace it.
    const response = await globalThis.fetch(input, init);
    if (SERVER_IS_DOWN.has(response.status)) requestFailed();
    return response;
  } catch (error) {
    if (!init?.signal?.aborted) requestFailed();
    throw error;
  }
}
