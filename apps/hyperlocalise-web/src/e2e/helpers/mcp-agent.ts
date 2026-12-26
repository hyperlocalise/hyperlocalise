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
/** Agents signed in to the MCP server as people of a workspace, and the calls they are refused. */
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import type { OrganizationMembershipRole } from "@/lib/database/types";

import { e2eUrl } from "../constants";
import type { EmulatorIdentity } from "./emulator-identity";
import { addTeammate, type Teammate } from "./job-template-fixture";
import { callMcpTool, mcpToolJson, signInMcpClient } from "./mcp-client";
import { readStringRows } from "./project-branches";
import { BACKGROUND_WORK } from "./public-api";

/**
 * Signs an agent in as this person, and returns its access token. The browser stays signed in as
 * the person, so a test can open the app's pages next.
 */
export async function signInAgent(page: Page, person: EmulatorIdentity) {
  await page.context().clearCookies();
  const { tokens } = await signInMcpClient(page, person);
  // Signing in ends on the agent's own address. The editor helpers clear what the app saved in the
  // browser, and only a page of the app can.
  await page.goto(e2eUrl("/robots.txt"));
  return tokens.accessToken;
}

export type AgentTeammate = Teammate & { agent: string };

/** Adds a person with this role to the workspace's default team, and signs an agent in as them. */
export async function addAgentTeammate(
  page: Page,
  owner: EmulatorIdentity,
  organizationId: string,
  role: OrganizationMembershipRole,
): Promise<AgentTeammate> {
  const teammate = await addTeammate(owner, organizationId, role, {
    firstName: "Agent",
    lastName: role,
  });
  return { ...teammate, agent: await signInAgent(page, teammate.identity) };
}

/** A tool, its arguments and the error code it must answer with. */
export type Refusal = readonly [tool: string, args: Record<string, unknown>, error: string];

/** Calls each tool and checks that it answers with this error. `who` names the caller in a failure. */
export async function expectRefusals(agent: string, who: string, refusals: readonly Refusal[]) {
  for (const [tool, args, error] of refusals) {
    expect(await callMcpTool(agent, tool, args), `${tool} as ${who}`).toMatchObject({
      isError: true,
      body: { error },
    });
  }
}

/**
 * Uploads a JSON source file with `upload_sources`, waits until the import has written its strings,
 * and returns their ids by key.
 */
export async function uploadJsonSource(
  agent: string,
  projectId: string,
  sourcePath: string,
  strings: Record<string, string>,
  branch = "main",
): Promise<Record<string, string>> {
  await mcpToolJson(agent, "upload_sources", {
    projectId,
    sourcePath,
    content: JSON.stringify(strings),
    ...(branch === "main" ? {} : { branch }),
  });
  return vi.waitFor(async () => {
    const rows = await readStringRows(projectId, branch);
    const stored = Object.fromEntries(rows.map(({ key, sourceText }) => [key, sourceText]));
    expect(stored).toMatchObject(strings);
    return Object.fromEntries(rows.map(({ key, id }) => [key, id]));
  }, BACKGROUND_WORK);
}
