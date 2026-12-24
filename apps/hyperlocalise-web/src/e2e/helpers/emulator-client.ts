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
import { WorkOS } from "@workos-inc/node";

import type { OrganizationMembershipRole } from "@/lib/database/types";
import { membershipRoleToWorkosRoleSlug } from "@/lib/workos/membership-role";

const DEFAULT_EMULATOR_HOSTNAME = "localhost";
const DEFAULT_EMULATOR_PORT = 4100;
const DEFAULT_API_KEY = "sk_test_default";
const DEFAULT_CLIENT_ID = "client_emulator_e2e";
/** The test control of docker/workos-emulator-e2e/server.mjs, published on the host. */
const EMULATOR_CONTROL_URL = process.env.E2E_WORKOS_CONTROL_URL ?? "http://localhost:4090";

export function getEmulatorBaseUrl() {
  const hostname = process.env.WORKOS_API_HOSTNAME?.trim() || DEFAULT_EMULATOR_HOSTNAME;
  const https = process.env.WORKOS_API_HTTPS === "true";
  const port = process.env.WORKOS_API_PORT
    ? Number.parseInt(process.env.WORKOS_API_PORT, 10)
    : DEFAULT_EMULATOR_PORT;
  const protocol = https ? "https" : "http";
  return `${protocol}://${hostname}${port ? `:${port}` : ""}`;
}

export function createEmulatorWorkosClient() {
  const apiKey = process.env.WORKOS_API_KEY?.trim() || DEFAULT_API_KEY;
  const clientId = process.env.WORKOS_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID;
  const hostname = process.env.WORKOS_API_HOSTNAME?.trim() || DEFAULT_EMULATOR_HOSTNAME;
  const https = process.env.WORKOS_API_HTTPS === "true";
  const port = process.env.WORKOS_API_PORT
    ? Number.parseInt(process.env.WORKOS_API_PORT, 10)
    : DEFAULT_EMULATOR_PORT;

  return new WorkOS(apiKey, {
    clientId,
    apiHostname: hostname,
    https,
    port,
  });
}

export async function assertEmulatorReady() {
  const healthUrl = new URL("/health", getEmulatorBaseUrl());
  const response = await fetch(healthUrl);
  if (!response.ok) {
    throw new Error(
      `workos-emulate is not healthy at ${healthUrl} (status ${response.status}). Start it with \`vp run e2e:emulator\`.`,
    );
  }
}

/** Calls WorkOS's API for what its SDK does not offer. */
export async function emulatorRequest(method: "POST" | "PUT", path: string, body: unknown) {
  const apiKey = process.env.WORKOS_API_KEY?.trim() || DEFAULT_API_KEY;
  const response = await fetch(new URL(path, getEmulatorBaseUrl()), {
    method,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  }
}

/** Makes a WorkOS invitation expire now, instead of days after it was sent. */
export async function expireInvitation(invitationId: string) {
  const url = new URL(`/invitations/${invitationId}/expire`, EMULATOR_CONTROL_URL);
  const response = await fetch(url, { method: "POST" });
  if (!response.ok) {
    throw new Error(`Could not expire the invitation: ${url} answered ${response.status}`);
  }
}

export function roleSlugForE2e(role: OrganizationMembershipRole) {
  return membershipRoleToWorkosRoleSlug(role);
}
