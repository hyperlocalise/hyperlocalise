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
import { DomainDataState, WorkOS } from "@workos-inc/node";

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

/** Calls WorkOS's API for what its SDK does not offer, and returns the answer. */
export async function emulatorRequest<T>(
  method: "POST" | "PUT",
  path: string,
  body: unknown,
): Promise<T> {
  const apiKey = process.env.WORKOS_API_KEY?.trim() || DEFAULT_API_KEY;
  const response = await fetch(new URL(path, getEmulatorBaseUrl()), {
    method,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${method} ${path}: ${response.status} ${text}`);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Changes what only WorkOS itself, or its dashboard, can change. */
async function emulatorControl(path: string) {
  const url = new URL(path, EMULATOR_CONTROL_URL);
  const response = await fetch(url, { method: "POST" });
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}: ${await response.text()}`);
  }
}

/** Makes a WorkOS invitation expire now, instead of days after it was sent. */
export async function expireInvitation(invitationId: string) {
  await emulatorControl(`/invitations/${invitationId}/expire`);
}

/**
 * Connects an organization to its company's identity provider. From then on, members with an email
 * address at this domain can only sign in there. Returns the connection's id.
 */
export async function requireSingleSignOn(organizationId: string, domain: string) {
  await verifyCompanyDomain(organizationId, domain);
  const id = await addConnection(organizationId, domain);
  await emulatorControl(`/organizations/${organizationId}/require-sso`);
  return id;
}

/** Names a company's domain, which its admin has yet to verify. */
export async function addCompanyDomain(organizationId: string, domain: string) {
  await emulatorRequest("POST", "/organization_domains", {
    organization_id: organizationId,
    domain,
  });
}

/** Makes this the company's only domain, with its DNS record found. */
export async function verifyCompanyDomain(organizationId: string, domain: string) {
  await createEmulatorWorkosClient().organizations.updateOrganization({
    organization: organizationId,
    domainData: [{ domain, state: DomainDataState.Verified }],
  });
}

/**
 * Adds a connection to a company's identity provider. Nobody has signed in through it yet, so its
 * setup is not finished: `switchConnection` ends it. Returns the connection's id.
 */
export async function addConnection(organizationId: string, domain: string) {
  const { id } = await emulatorRequest<{ id: string }>("POST", "/connections", {
    organization_id: organizationId,
    connection_type: "OktaSAML",
    saml_options: { idp_metadata_url: `https://${domain}/saml/metadata` },
  });
  return id;
}

/** Connects a company's directory, so that its people come from there. */
export async function connectDirectory(organizationId: string) {
  await emulatorControl(`/organizations/${organizationId}/connect-directory`);
}

/** Switches a connection to an identity provider off or on, as an admin does in WorkOS. */
export async function switchConnection(connectionId: string, state: "on" | "off") {
  await emulatorControl(
    `/connections/${connectionId}/${state === "on" ? "activate" : "deactivate"}`,
  );
}

export function roleSlugForE2e(role: OrganizationMembershipRole) {
  return membershipRoleToWorkosRoleSlug(role);
}
