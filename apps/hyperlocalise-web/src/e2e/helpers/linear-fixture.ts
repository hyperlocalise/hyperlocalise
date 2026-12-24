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
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { LINEAR_PIPES_SLUG } from "@/lib/linear/constants";

import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/linear-mock-e2e/server.mjs, published on the host. */
const LINEAR_MOCK_URL = process.env.E2E_LINEAR_MOCK_URL ?? "http://localhost:4110";
const CONNECT_TIMEOUT_MS = 30_000;

export type LinearTeam = { id: string; key: string; name: string };

/** An issue the mock created. */
export type LinearIssue = {
  id: string;
  identifier: string;
  url: string;
  teamId: string;
  title: string;
  description: string | null;
  priority: number;
};

/** A person's Linear account. `token` is what the app calls Linear with for them. */
export type LinearConnection = { token: string };

function linearMock({ token }: LinearConnection, path = "", method = "GET", body?: unknown) {
  return fetch(new URL(`/connections/${encodeURIComponent(token)}${path}`, LINEAR_MOCK_URL), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/**
 * Connects this person's own Linear account, which can use these teams. The Linear row on the
 * Integrations page opens a WorkOS widget that the emulator cannot serve, so this takes the sign-in
 * address from go-svc and allows access there. It leaves the page on Integrations.
 */
export async function connectLinear(
  page: Page,
  identity: EmulatorIdentity,
  teams: readonly LinearTeam[],
): Promise<LinearConnection> {
  const { status, body } = await requestAs(
    { identity },
    "GET",
    `/pipes/${LINEAR_PIPES_SLUG}/authorize-url`,
  );
  expect(status, JSON.stringify(body)).toBe(200);
  await page.goto(String(body.url));
  // The emulator's own page, so there is no app message for this label.
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  const integrationsPath = `/org/${identity.organizationSlug}/integrations`;
  await page.waitForURL((url) => url.pathname.endsWith(integrationsPath), {
    timeout: CONNECT_TIMEOUT_MS,
    waitUntil: "domcontentloaded",
  });

  return loadLinearTeams(identity, teams);
}

/** Gives a Linear account that this person has connected in the app these teams. */
export async function loadLinearTeams(
  identity: EmulatorIdentity,
  teams: readonly LinearTeam[],
): Promise<LinearConnection> {
  // The token go-svc gets for this person: the emulator keeps it until they connect again.
  const access = await createEmulatorWorkosClient().pipes.getAccessToken({
    provider: LINEAR_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
  });
  if (!access.active) throw new Error(`Linear is not connected: ${access.error}`);
  return openLinearAccount(access.accessToken.accessToken, teams);
}

/** A Linear account with these teams and no issues, which answers this token or API key. */
export async function openLinearAccount(
  token: string,
  teams: readonly LinearTeam[],
): Promise<LinearConnection> {
  const connection = { token };
  expect((await linearMock(connection, "", "PUT", { teams })).status).toBe(204);
  return connection;
}

/** Ends this person's access to Linear, so that the app must ask them to connect again. */
export async function expireLinearConnection(identity: EmulatorIdentity) {
  await createEmulatorWorkosClient().pipes.updateUserConnectedAccount({
    userId: identity.workosUserId,
    slug: LINEAR_PIPES_SLUG,
    organizationId: identity.workosOrganizationId,
    state: "needs_reauthorization",
  });
}

/**
 * How Linear answers this connection from now on. "expired" refuses the token, "down" is an outage.
 * In "normal", it still fails to create an issue whose title contains one of `failTitles`.
 */
export async function setLinearMode(
  connection: LinearConnection,
  mode: "normal" | "expired" | "down",
  failTitles: readonly string[] = [],
) {
  const response = await linearMock(connection, "/mode", "PUT", { mode, failTitles });
  expect(response.status).toBe(204);
}

/** The issues created with this connection, by title. */
export async function readLinearIssues(connection: LinearConnection): Promise<LinearIssue[]> {
  const response = await linearMock(connection, "/issues");
  expect(response.status).toBe(200);
  const { issues } = (await response.json()) as { issues: LinearIssue[] };
  return issues.toSorted((left, right) => left.title.localeCompare(right.title));
}
