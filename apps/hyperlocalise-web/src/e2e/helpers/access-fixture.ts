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
import { createHmac, randomUUID } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";
import type { Page } from "playwright";

import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { newE2eContext } from "../fixtures/context";
import { orgRequest } from "./members";

/**
 * What go-svc may answer a person who has no access: signed out, not in the workspace, or not
 * allowed to see the thing at all. Each route picks one, and none of them lets the person in.
 */
export const REFUSED_STATUSES = [401, 403, 404] as const;

/** Time for a membership change to reach every cache that reads it. */
export const ACCESS_CHANGE = { timeout: 30_000, interval: 1_000 };

/**
 * Opens a second browser, with its own cookies, next to the shared one: a person who stays signed
 * in on their own page while someone else changes their access. Close it when done.
 */
export async function openSecondBrowser(page: Page) {
  const browser = page.context().browser();
  if (!browser) {
    throw new Error("The e2e page has no browser to open a second context in");
  }
  const context = await newE2eContext(browser);
  return { page: await context.newPage(), close: () => context.close() };
}

/**
 * Shares a project with one person for these languages, through the go-svc route the project's
 * People settings use, as the person whose `Authorization` header is given. Returns the grant id.
 */
export async function shareProjectWithPerson(
  authorization: string,
  organizationSlug: string,
  input: { projectId: string; workosUserId: string; locales: string[]; role?: string },
) {
  const response = await orgRequest(
    authorization,
    organizationSlug,
    "POST",
    `/projects/${input.projectId}/access-grants`,
    { workosUserId: input.workosUserId, role: input.role ?? "translator", locales: input.locales },
  );
  if (response.status !== 201) {
    throw new Error(`Sharing the project answered ${response.status}: ${JSON.stringify(response)}`);
  }
  return (response.body.grant as { id: string }).id;
}

/** The personal project grants of a person in a workspace, as `projectId: locales`. */
export async function readPersonalGrants(organizationId: string, userId: string) {
  const rows = await db
    .select({
      projectId: schema.projectAccessGrants.projectId,
      locales: schema.projectAccessGrants.locales,
    })
    .from(schema.projectAccessGrants)
    .where(
      and(
        eq(schema.projectAccessGrants.organizationId, organizationId),
        eq(schema.projectAccessGrants.userId, userId),
      ),
    );
  return Object.fromEntries(rows.map(({ projectId, locales }) => [projectId, locales]));
}

/** The number of teams a person is in, in one workspace. */
export async function countTeamMemberships(organizationId: string, userId: string) {
  const rows = await db
    .select({ teamId: schema.teamMemberships.teamId })
    .from(schema.teamMemberships)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMemberships.teamId))
    .where(
      and(
        eq(schema.teams.organizationId, organizationId),
        eq(schema.teamMemberships.userId, userId),
      ),
    );
  return rows.length;
}

/** The names of a person's API keys in a workspace that are not revoked. */
export async function readActiveApiKeyNames(organizationId: string, userId: string) {
  const rows = await db
    .select({ name: schema.organizationApiKeys.name })
    .from(schema.organizationApiKeys)
    .where(
      and(
        eq(schema.organizationApiKeys.organizationId, organizationId),
        eq(schema.organizationApiKeys.createdByUserId, userId),
        isNull(schema.organizationApiKeys.revokedAt),
      ),
    );
  return rows.map(({ name }) => name).sort();
}

/** The number of MCP sessions a person has open in a workspace. */
export async function countMcpSessions(organizationId: string, userId: string) {
  const rows = await db
    .select({ id: schema.mcpSessions.id })
    .from(schema.mcpSessions)
    .where(
      and(
        eq(schema.mcpSessions.organizationId, organizationId),
        eq(schema.mcpSessions.userId, userId),
      ),
    );
  return rows.length;
}

/**
 * Sends a WorkOS webhook event to the app, signed as WorkOS signs it. The emulator delivers no
 * webhooks, so a test sends the one WorkOS would. Pass `secret` to sign with another secret, or
 * `null` to send no signature.
 */
export async function sendWorkosWebhook(
  event: string,
  data: Record<string, unknown>,
  { secret = process.env.WORKOS_WEBHOOK_SECRET ?? "" }: { secret?: string | null } = {},
) {
  const body = JSON.stringify({
    id: `event_${randomUUID()}`,
    event,
    data,
    created_at: new Date().toISOString(),
  });
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (secret !== null) {
    if (!secret) {
      throw new Error("WORKOS_WEBHOOK_SECRET is not set for the e2e run");
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const digest = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    headers["workos-signature"] = `t=${timestamp},v1=${digest}`;
  }
  const response = await fetch(e2eUrl("/api/webhooks/workos"), { method: "POST", headers, body });
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
  };
}
