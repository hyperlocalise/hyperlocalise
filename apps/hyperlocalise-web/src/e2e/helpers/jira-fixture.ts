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

import { jiraProjectMenuMessages } from "@/components/jira/jira-project-menu.messages";
import { JIRA_PIPES_SLUG } from "@/lib/jira/constants";

import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import { requestAs } from "./person-task-fixture";
import { uiText } from "./ui-text";

/** The test controls of docker/jira-mock-e2e/server.mjs, published on the host. */
const JIRA_MOCK_URL = process.env.E2E_JIRA_MOCK_URL ?? "http://localhost:4360";
const UI_TIMEOUT_MS = 30_000;

export type JiraProject = {
  id: string;
  key: string;
  name: string;
  /** False: the account sees the project, and may not create issues in it. */
  canCreate?: boolean;
  /** Names of fields that the project's admin made required, which the app can't fill. */
  requiredFields?: string[];
};

export type JiraSite = { id: string; name: string; url: string; projects: JiraProject[] };

/** An issue the mock created. */
export type JiraIssue = {
  id: string;
  key: string;
  url: string;
  siteId: string;
  projectId: string;
  summary: string;
  issueType: string;
  priority: string | null;
  /** In Atlassian Document Format. */
  description: unknown;
};

/** A person's Atlassian account. `token` is what the app calls Jira with for them. */
export type JiraConnection = { token: string };

export function jiraSite(name: string, projects: JiraProject[]): JiraSite {
  return { id: crypto.randomUUID(), name, url: `https://${name}.atlassian.net`, projects };
}

function jiraMock({ token }: JiraConnection, path = "", method = "GET", body?: unknown) {
  return fetch(new URL(`/connections/${encodeURIComponent(token)}${path}`, JIRA_MOCK_URL), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/**
 * Connects this person's own Atlassian account, which has these sites. The page must be signed in as
 * them. It takes the sign-in address from go-svc, and leaves the page on Integrations.
 */
export async function connectJira(
  page: Page,
  identity: EmulatorIdentity,
  sites: readonly JiraSite[],
): Promise<JiraConnection> {
  const { status, body } = await requestAs(
    { identity },
    "GET",
    `/pipes/${JIRA_PIPES_SLUG}/authorize-url`,
  );
  expect(status, JSON.stringify(body)).toBe(200);
  await page.goto(String(body.url));
  // The emulator's own page, so there is no app message for this label.
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  const integrationsPath = `/org/${identity.organizationSlug}/integrations`;
  await page.waitForURL((url) => url.pathname.endsWith(integrationsPath), {
    timeout: UI_TIMEOUT_MS,
    waitUntil: "domcontentloaded",
  });
  return loadJiraSites(identity, sites);
}

/** Gives an Atlassian account that this person has connected in the app these sites. */
export async function loadJiraSites(
  identity: EmulatorIdentity,
  sites: readonly JiraSite[],
): Promise<JiraConnection> {
  // The token go-svc gets for this person: the emulator keeps it until they connect again.
  const access = await createEmulatorWorkosClient().pipes.getAccessToken({
    provider: JIRA_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
  });
  if (!access.active) throw new Error(`Jira is not connected: ${access.error}`);
  const connection = { token: access.accessToken.accessToken };
  expect((await jiraMock(connection, "", "PUT", { sites })).status).toBe(204);
  return connection;
}

/**
 * How Jira answers this connection from now on. "expired" refuses the token, "down" is an outage.
 * In "normal", it still fails to create an issue whose summary contains one of `failSummaries`.
 */
export async function setJiraMode(
  connection: JiraConnection,
  mode: "normal" | "expired" | "down",
  failSummaries: readonly string[] = [],
) {
  const response = await jiraMock(connection, "/mode", "PUT", { mode, failSummaries });
  expect(response.status).toBe(204);
}

/** The issues created with this connection, by summary. */
export async function readJiraIssues(connection: JiraConnection): Promise<JiraIssue[]> {
  const response = await jiraMock(connection, "/issues");
  expect(response.status).toBe(200);
  const { issues } = (await response.json()) as { issues: JiraIssue[] };
  return issues.toSorted((left, right) => left.summary.localeCompare(right.summary));
}

/** Where the link in an issue's description leads. */
export function issueLink({ description }: JiraIssue) {
  return /"href":"([^"]+)"/.exec(JSON.stringify(description))?.[1];
}

/** A project in the open list of **Send to Jira**. */
export function projectOption(page: Page, project: JiraProject) {
  return page.getByRole("option").filter({ hasText: project.name });
}

/** Picks a project by its key in the open list of **Send to Jira**. */
export async function pickJiraProject(page: Page, project: JiraProject) {
  await page
    .getByRole("combobox", { name: uiText(jiraProjectMenuMessages.searchProjects) })
    .fill(project.key, { timeout: UI_TIMEOUT_MS });
  await projectOption(page, project).click({ timeout: UI_TIMEOUT_MS });
}
