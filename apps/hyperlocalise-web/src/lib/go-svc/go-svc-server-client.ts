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
import { env } from "@/lib/env";
import { currentRequestId, REQUEST_ID_HEADER } from "@/lib/request-log-context";
import { GoSvcClient } from "./go-svc-client";
import {
  mintGoSvcDelegatedUserToken,
  type GoSvcDelegatedUser,
} from "./go-svc-delegated-user-token";
import { mintGoSvcServiceToken } from "./go-svc-service-token";

/** Sends the ID of the request being handled, so go-svc's log line can be found from ours. */
const fetchWithRequestId: typeof fetch = (input, init) => {
  const requestId = currentRequestId();
  if (!requestId) return globalThis.fetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  return globalThis.fetch(input, { ...init, headers });
};

/** Background workflows cannot use a browser session. Keep signing in this server module. */
export function createGoSvcServerClient() {
  const secret = env.WORKOS_COOKIE_PASSWORD;
  if (!secret) throw new Error("Go service authentication is not configured");
  return new GoSvcClient({
    baseUrl: env.NEXT_PUBLIC_API_BASE_URL,
    getServiceToken: () => mintGoSvcServiceToken(secret),
    fetch: fetchWithRequestId,
  });
}

/**
 * Calls go-svc as a person this server has already authenticated without a WorkOS session, such as
 * an MCP client's user. go-svc applies their permissions; only their workspace's routes answer.
 */
export function createGoSvcUserClient(user: GoSvcDelegatedUser) {
  const secret = env.WORKOS_COOKIE_PASSWORD;
  if (!secret) throw new Error("Go service authentication is not configured");
  return new GoSvcClient({
    baseUrl: env.NEXT_PUBLIC_API_BASE_URL,
    getAccessToken: () => mintGoSvcDelegatedUserToken(secret, user),
    fetch: fetchWithRequestId,
  });
}
