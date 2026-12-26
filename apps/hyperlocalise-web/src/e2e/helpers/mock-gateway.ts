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
import { expect } from "vite-plus/test";

/** The test controls of docker/mock-gateway-e2e/server.mjs, published on the host. */
const MOCK_GATEWAY_URL = process.env.E2E_MOCK_GATEWAY_URL ?? "http://localhost:4070";

/** A request that reached the mock gateway. `token` is its bearer token. */
export type GatewayRequest = {
  host: string;
  method: string;
  path: string;
  token: string | null;
  userAgent: string | null;
  status: number | null;
};

/** The requests for this host, oldest first, or only the ones sent with `token`. */
export async function gatewayRequests(host: string, token?: string): Promise<GatewayRequest[]> {
  const query = new URLSearchParams(token ? { host, token } : { host });
  const response = await fetch(new URL(`/requests?${query}`, MOCK_GATEWAY_URL));
  expect(response.status).toBe(200);
  return ((await response.json()) as { requests: GatewayRequest[] }).requests;
}

/** Whether the stack asked for this outside host and was refused. */
export async function wasBlocked(host: string): Promise<boolean> {
  const response = await fetch(
    new URL(`/blocked?${new URLSearchParams({ host })}`, MOCK_GATEWAY_URL),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { hosts: string[] }).hosts.includes(host);
}
