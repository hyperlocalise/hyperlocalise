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

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  ACCESS_CHANGE,
  REFUSED_STATUSES,
  countMcpSessions,
  countTeamMemberships,
  openSecondBrowser,
  readActiveApiKeyNames,
  readPersonalGrants,
  sendWorkosWebhook,
  shareProjectWithPerson,
} from "../helpers/access-fixture";
import { createEmulatorWorkosClient } from "../helpers/emulator-client";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, localIds, setProjectTeam } from "../helpers/library-fixture";
import { mcpStatus, signInMcpClient } from "../helpers/mcp-client";
import {
  acceptInvitation,
  expectKeptOut,
  inviteMember,
  openMembersPage,
  openWorkspacePicker,
  orgRequest,
  readMembership,
  removeMember,
} from "../helpers/members";
import { createApiKey, publicApiRequest } from "../helpers/public-api";

const TEST_TIMEOUT_MS = 300_000;

/**
 * A workspace with a member who reaches a project of another team only through a grant, in
 * French. The member is in the default team, so they have more than the grant to lose.
 */
async function provisionSharedProject(page: Page, role: "translator" | "developer") {
  const admin = await loginAsAdmin(page);
  const adminAuthorization = await openMembersPage(page, admin);
  const project = await provisionNativeProjectFixture(admin, "Shared E2E", {
    targetLocales: ["fr-FR", "de-DE"],
  });
  const otherTeamId = await createTeam(
    project.organizationId,
    `E2E Other Team ${randomUUID().slice(0, 8)}`,
  );
  await setProjectTeam(project.projectId, otherTeamId);

  const member = await provisionWorkspaceMember(admin, role);
  const { userId } = await localIds(member);
  await ensureDefaultWorkspaceTeamMembership({ organizationId: project.organizationId, userId });
  await shareProjectWithPerson(adminAuthorization, admin.organizationSlug, {
    projectId: project.projectId,
    workosUserId: member.workosUserId,
    locales: ["fr-FR"],
  });
  return { admin, member, project, userId };
}

/** The status go-svc answers this person's request for the project. */
async function projectStatus(authorization: string, member: EmulatorIdentity, projectId: string) {
  return (await orgRequest(authorization, member.organizationSlug, "GET", `/projects/${projectId}`))
    .status;
}

describe("a removed member", () => {
  useE2eBrowser();

  // @journey people.remove
  it(
    "loses their open page, API key, MCP session and grants, and a new invitation brings none back",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { admin, member, project, userId } = await provisionSharedProject(page, "translator");
      const { organizationId, projectId } = project;

      // The member signs in on their own browser, for MCP and on the app, and makes a key.
      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        const { tokens, refresh } = await signInMcpClient(memberPage, member);
        const { keyName, secret } = await createApiKey(memberPage, member);
        const memberAuthorization = await openMembersPage(memberPage, member);

        // Everything works before the removal, so the removal is what ends it.
        expect(await projectStatus(memberAuthorization, member, projectId)).toBe(200);
        expect((await publicApiRequest(secret, "/v1/me")).status).toBe(200);
        expect(await mcpStatus(tokens.accessToken)).toBe(200);
        expect(await readPersonalGrants(organizationId, userId)).toEqual({
          [projectId]: ["fr-FR"],
        });
        expect(await readActiveApiKeyNames(organizationId, userId)).toEqual([keyName]);
        expect(await countMcpSessions(organizationId, userId)).toBe(1);
        expect(await countTeamMemberships(organizationId, userId)).toBeGreaterThan(0);

        // The admin's Members page was read before the member was added: read it again.
        await openMembersPage(page, admin);
        await removeMember(page, member.email);
        expect(await readMembership(admin.organizationSlug, member.email)).toBeUndefined();

        // What they held is gone from the database, not only hidden.
        expect(await readPersonalGrants(organizationId, userId)).toEqual({});
        expect(await readActiveApiKeyNames(organizationId, userId)).toEqual([]);
        expect(await countMcpSessions(organizationId, userId)).toBe(0);
        expect(await countTeamMemberships(organizationId, userId)).toBe(0);

        // And each way in is refused.
        await vi.waitFor(async () => {
          expect((await publicApiRequest(secret, "/v1/me")).status).toBe(401);
        }, ACCESS_CHANGE);
        expect(await mcpStatus(tokens.accessToken)).toBe(401);
        await expect(refresh(tokens.refreshToken)).rejects.toMatchObject({
          errorCode: "invalid_grant",
        });
        expect(REFUSED_STATUSES).toContain(
          await projectStatus(memberAuthorization, member, projectId),
        );
        // The page they still have open sends them out of the workspace on its next load.
        await expectKeptOut(memberPage, admin.organizationSlug);

        // Invited again and accepted: a member once more, with none of the old access.
        await inviteMember(page, { email: member.email, role: "translator" });
        await openWorkspacePicker(memberPage, member);
        await acceptInvitation(memberPage, admin);
        expect(await readMembership(admin.organizationSlug, member.email)).toMatchObject({
          role: "translator",
          accepted: true,
        });

        expect(await readPersonalGrants(organizationId, userId)).toEqual({});
        expect(await readActiveApiKeyNames(organizationId, userId)).toEqual([]);
        expect(await countMcpSessions(organizationId, userId)).toBe(0);
        expect((await publicApiRequest(secret, "/v1/me")).status).toBe(401);
        expect(await mcpStatus(tokens.accessToken)).toBe(401);
        await expect(refresh(tokens.refreshToken)).rejects.toMatchObject({
          errorCode: "invalid_grant",
        });
        // The project was theirs only through the grant, which did not come back.
        const newAuthorization = await openMembersPage(memberPage, member);
        expect(REFUSED_STATUSES).toContain(
          await projectStatus(newAuthorization, member, projectId),
        );
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.remove.directory
  it(
    "loses access when WorkOS reports the membership deleted, and a badly signed report changes nothing",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { admin, member, project, userId } = await provisionSharedProject(page, "developer");
      const { organizationId, projectId } = project;

      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        await loginAsIdentity(memberPage, member);
        const { keyName, secret } = await createApiKey(memberPage, member);
        const memberAuthorization = await openMembersPage(memberPage, member);
        expect(await projectStatus(memberAuthorization, member, projectId)).toBe(200);

        const deleted = {
          id: member.workosMembershipId,
          object: "organization_membership",
          organization_id: admin.workosOrganizationId,
          user_id: member.workosUserId,
          status: "inactive",
        };

        // Signed with another secret, or not at all: refused, and nothing changes.
        expect(
          await sendWorkosWebhook("organization_membership.deleted", deleted, {
            secret: `whsec_wrong_${randomUUID()}`,
          }),
        ).toMatchObject({ status: 401, body: { error: "invalid_signature" } });
        expect(
          await sendWorkosWebhook("organization_membership.deleted", deleted, { secret: null }),
        ).toMatchObject({ status: 401, body: { error: "invalid_signature" } });
        expect(await readMembership(admin.organizationSlug, member.email)).toMatchObject({
          role: "developer",
          accepted: true,
        });
        expect(await readPersonalGrants(organizationId, userId)).toEqual({
          [projectId]: ["fr-FR"],
        });
        expect(await readActiveApiKeyNames(organizationId, userId)).toEqual([keyName]);
        expect((await publicApiRequest(secret, "/v1/me")).status).toBe(200);
        expect(await projectStatus(memberAuthorization, member, projectId)).toBe(200);

        // The membership is deleted in WorkOS, which tells the app.
        await createEmulatorWorkosClient().userManagement.deleteOrganizationMembership(
          member.workosMembershipId!,
        );
        expect(await sendWorkosWebhook("organization_membership.deleted", deleted)).toMatchObject({
          status: 200,
          body: { ok: true },
        });

        // Read before anything else signs the member in, so the webhook alone did this.
        expect(await readMembership(admin.organizationSlug, member.email)).toBeUndefined();
        expect(await readPersonalGrants(organizationId, userId)).toEqual({});
        expect(await readActiveApiKeyNames(organizationId, userId)).toEqual([]);
        expect(await countTeamMemberships(organizationId, userId)).toBe(0);

        await vi.waitFor(async () => {
          expect((await publicApiRequest(secret, "/v1/me")).status).toBe(401);
        }, ACCESS_CHANGE);
        expect(REFUSED_STATUSES).toContain(
          await projectStatus(memberAuthorization, member, projectId),
        );
        await expectKeptOut(memberPage, admin.organizationSlug);
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
