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
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, localIds, setProjectTeam } from "../helpers/library-fixture";
import {
  hasIpv6Loopback,
  listMcpProjects,
  mcpStatus,
  signInMcpClient,
} from "../helpers/mcp-client";
import { openMembersPage, readMembership, removeMember } from "../helpers/members";
import { createApiKey, publicApiJson, publicApiRequest } from "../helpers/public-api";

describe("MCP server", () => {
  useE2eBrowser();

  // @journey dev.assistant
  it("signs a member in, lists their projects, refreshes, and ends when they are removed", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(admin, "MCP E2E");
    // In a team the developer is not in, so they must not see it.
    const otherProject = await provisionNativeProjectFixture(admin, "MCP other team E2E");
    const otherTeamId = await createTeam(
      project.organizationId,
      `E2E Other Team ${randomUUID().slice(0, 8)}`,
    );
    await setProjectTeam(otherProject.projectId, otherTeamId);

    const developer = await provisionWorkspaceMember(admin, "developer");
    const { userId: developerUserId } = await localIds(developer);
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: project.organizationId,
      userId: developerUserId,
    });

    await page.context().clearCookies();
    const { tokens: first, refresh } = await signInMcpClient(page, developer);
    expect(await listMcpProjects(first.accessToken)).toEqual([project.projectId]);

    const second = await refresh(first.refreshToken);
    expect(await listMcpProjects(second.accessToken)).toEqual([project.projectId]);
    // A refresh replaces both tokens.
    expect(await mcpStatus(first.accessToken)).toBe(401);
    await expect(refresh(first.refreshToken)).rejects.toMatchObject({
      errorCode: "invalid_grant",
    });

    // Signing in for MCP signed the browser in too.
    const { secret } = await createApiKey(page, developer);
    await publicApiJson(secret, "/v1/me");

    await page.context().clearCookies();
    await loginAsIdentity(page, admin);
    await openMembersPage(page, admin);
    // Still valid right before, so the removal is what ends it.
    expect(await mcpStatus(second.accessToken)).toBe(200);
    await removeMember(page, developer.email);
    expect(await readMembership(admin.organizationSlug, developer.email)).toBeUndefined();

    expect(await mcpStatus(second.accessToken)).toBe(401);
    await expect(refresh(second.refreshToken)).rejects.toMatchObject({
      errorCode: "invalid_grant",
    });
    expect((await publicApiRequest(secret, "/v1/me")).status).toBe(401);
  }, 240_000);

  // @journey dev.assistant
  it.skipIf(!hasIpv6Loopback())(
    "signs in an agent that listens on an IPv6 local address",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "MCP IPv6 E2E");

      await page.context().clearCookies();
      const { tokens } = await signInMcpClient(page, admin, "::1");
      expect(await listMcpProjects(tokens.accessToken)).toEqual([project.projectId]);
    },
    120_000,
  );
});
