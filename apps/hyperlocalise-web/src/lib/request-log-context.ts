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
import { AsyncLocalStorage } from "node:async_hooks";

import { setLogContextSource } from "@/lib/log-context-source";

/** Read by go-svc and public-api as the request's ID. */
export const REQUEST_ID_HEADER = "x-request-id";

type RequestLogContext = { requestId: string };

const storage = new AsyncLocalStorage<RequestLogContext>();

// `@/lib/log` cannot import `node:async_hooks` itself: it must also load without Node builtins.
setLogContextSource(() => storage.getStore());

/** Runs `run` so that every line logged in it, and every go-svc call made in it, has the ID. */
export function runWithRequestLogContext<T>(context: RequestLogContext, run: () => T): T {
  return storage.run(context, run);
}

/** The ID of the API request being handled, or nothing outside one. */
export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}
