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

import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { acceptInvitationFormMessages } from "@/app/auth/select-organization/_components/accept-invitation-form.messages";
import { membersSettingsViewModelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-settings-view-model.messages";
import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionPerson,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  REFUSED_STATUSES,
  openSecondBrowser,
  readActiveApiKeyNames,
} from "../helpers/access-fixture";
import {
  createEmulatorWorkosClient,
  expireInvitation,
  roleSlugForE2e,
} from "../helpers/emulator-client";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, localIds } from "../helpers/library-fixture";
import { listMcpProjects, signInMcpClient } from "../helpers/mcp-client";
import {
  acceptButton,
  acceptInvitation,
  expectKeptOut,
  inviteMember,
  memberRow,
  membersRequest,
  openMembersPage,
  openWorkspacePicker,
  orgRequest,
  readMembership,
} from "../helpers/members";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const GO_SVC_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

/** Every WorkOS invitation to this email address in a workspace. */
async function listInvitations(workosOrganizationId: string, email: string) {
  const invitations = await createEmulatorWorkosClient().userManagement.listInvitations({
    organizationId: workosOrganizationId,
    email,
  });
  return invitations.data;
}

/** The state of every WorkOS invitation to this email address in a workspace. */
async function readInvitationStates(workosOrganizationId: string, email: string) {
  const invitations = await listInvitations(workosOrganizationId, email);
  return invitations.map((invitation) => invitation.state);
}

/** How many people are in a team, invited ones included. */
async function countTeamMembers(teamId: string) {
  const rows = await db
    .select({ userId: schema.teamMemberships.userId })
    .from(schema.teamMemberships)
    .where(eq(schema.teamMemberships.teamId, teamId));
  return rows.length;
}

/** How many membership rows this workspace has for the email, in any letter case. */
async function countMembershipsForEmail(organizationSlug: string, email: string) {
  const rows = await db
    .select({ id: schema.organizationMemberships.id })
    .from(schema.organizationMemberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.organizationMemberships.userId))
    .innerJoin(
      schema.organizations,
      eq(schema.organizations.id, schema.organizationMemberships.organizationId),
    )
    .where(
      and(
        eq(schema.organizations.slug, organizationSlug),
        sql`lower(${schema.users.email}) = ${email.toLowerCase()}`,
      ),
    );
  return rows.length;
}

/** How many local users have this email, in any letter case. */
async function countUsersForEmail(email: string) {
  const rows = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(sql`lower(${schema.users.email}) = ${email.toLowerCase()}`);
  return rows.length;
}

/** The local id of a workspace, which exists from provisioning, before anyone signs in. */
async function organizationIdForSlug(organizationSlug: string) {
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, organizationSlug))
    .limit(1);
  if (!organization) {
    throw new Error(`E2E workspace not found for ${organizationSlug}`);
  }
  return organization.id;
}

/** Accepts this person's invitation to a workspace through go-svc, as Iris does. */
async function acceptThroughGoSvc(authorization: string, organizationSlug: string) {
  const response = await fetch(
    new URL(`/v1/invitations/${encodeURIComponent(organizationSlug)}/accept`, GO_SVC_URL),
    { method: "POST", headers: { Authorization: authorization } },
  );
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
  };
}

describe("invitation edge cases", () => {
  useE2eBrowser();

  // @journey people.invite.others
  it(
    "gives a person who has not accepted yet no way into the workspace",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Pending Invite E2E");
      // The invitee has a workspace of their own, so they can sign in and hold a session.
      const invitee = await provisionWorkspaceIdentity();

      await openMembersPage(page, admin);
      await inviteMember(page, { email: invitee.email, role: "localization_manager" });
      await memberRow(page, invitee.email)
        .getByText(uiText(membersSettingsViewModelMessages.statusPending), { exact: true })
        .waitFor({ state: "visible" });
      const pending = await readMembership(admin.organizationSlug, invitee.email);
      expect(pending).toMatchObject({ role: "localization_manager", accepted: false });

      // MCP: the session they sign in to lists their own workspace, not the one that invited them.
      await page.context().clearCookies();
      const { tokens } = await signInMcpClient(page, invitee);
      expect(await listMcpProjects(tokens.accessToken)).not.toContain(project.projectId);

      // The app: the workspace's pages send them away.
      await page.context().clearCookies();
      await loginAsIdentity(page, invitee);
      const authorization = await openMembersPage(page, invitee);
      await expectKeptOut(page, admin.organizationSlug);

      // go-svc: no members, no project and no API key in the workspace that invited them.
      const request = (method: Parameters<typeof orgRequest>[2], path: string, body?: unknown) =>
        orgRequest(authorization, admin.organizationSlug, method, path, body);
      expect(REFUSED_STATUSES).toContain((await request("GET", "/members")).status);
      expect(REFUSED_STATUSES).toContain(
        (await request("GET", `/projects/${project.projectId}`)).status,
      );
      expect(REFUSED_STATUSES).toContain(
        (await request("POST", "/api-keys", { name: `E2E key ${randomUUID().slice(0, 8)}` }))
          .status,
      );
      const { organizationId } = await localIds(admin);
      expect(await readActiveApiKeyNames(organizationId, pending!.userId)).toEqual([]);

      // None of that accepted the invitation for them.
      expect(await readMembership(admin.organizationSlug, invitee.email)).toMatchObject({
        accepted: false,
      });
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([
        "pending",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.twice
  it(
    "keeps one membership for an email invited twice in another letter case, and refuses an existing member",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const authorization = await openMembersPage(page, admin);
      const invitee = await provisionPerson();
      const shouted = `  ${invitee.email.toUpperCase()} `;

      await inviteMember(page, { email: invitee.email, role: "translator" });
      expect(await countMembershipsForEmail(admin.organizationSlug, invitee.email)).toBe(1);

      // Inviting the same person again sends the invitation again; it makes no second row.
      expect(
        await membersRequest(authorization, admin.organizationSlug, "POST", "", {
          email: shouted,
          role: "translator",
        }),
      ).toMatchObject({ status: 200, body: { member: { email: invitee.email } } });
      expect(await countMembershipsForEmail(admin.organizationSlug, invitee.email)).toBe(1);
      expect(await countUsersForEmail(invitee.email)).toBe(1);
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([
        "pending",
      ]);

      // The invitation sent to the shouted address is theirs to accept.
      await openWorkspacePicker(page, invitee);
      await acceptInvitation(page, admin);
      expect(await readMembership(admin.organizationSlug, invitee.email)).toMatchObject({
        role: "translator",
        accepted: true,
        workosUserId: invitee.workosUserId,
      });

      // Once they are a member, a new invitation is refused, whatever the case, and changes nothing.
      for (const email of [invitee.email, shouted]) {
        expect(
          await membersRequest(authorization, admin.organizationSlug, "POST", "", {
            email,
            role: "localization_manager",
          }),
        ).toMatchObject({ status: 409, body: { error: "member_already_exists" } });
      }
      expect(await countMembershipsForEmail(admin.organizationSlug, invitee.email)).toBe(1);
      expect(await readMembership(admin.organizationSlug, invitee.email)).toMatchObject({
        role: "translator",
        accepted: true,
      });
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([
        "accepted",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.twice
  it(
    "refuses an invitation accepted twice, or in a workspace that did not send one",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const invitee = await provisionWorkspaceIdentity();
      const otherWorkspace = await provisionWorkspaceIdentity();

      await openMembersPage(page, admin);
      await inviteMember(page, { email: invitee.email, role: "translator" });

      await page.context().clearCookies();
      await loginAsIdentity(page, invitee);
      const authorization = await openMembersPage(page, invitee);
      const notFound = { status: 404, body: { error: "invitation_not_found" } };

      // A workspace that never invited them, and the one they already belong to.
      expect(
        await acceptThroughGoSvc(authorization, otherWorkspace.organizationSlug),
      ).toMatchObject(notFound);
      expect(await acceptThroughGoSvc(authorization, invitee.organizationSlug)).toMatchObject(
        notFound,
      );
      expect(await readMembership(otherWorkspace.organizationSlug, invitee.email)).toBeUndefined();

      // The workspace that invited them: accepted once.
      expect(await acceptThroughGoSvc(authorization, admin.organizationSlug)).toMatchObject({
        status: 200,
        body: { organization: { slug: admin.organizationSlug } },
      });
      expect(await readMembership(admin.organizationSlug, invitee.email)).toMatchObject({
        role: "translator",
        accepted: true,
      });

      // And not again.
      expect(await acceptThroughGoSvc(authorization, admin.organizationSlug)).toMatchObject(
        notFound,
      );
      expect(await countMembershipsForEmail(admin.organizationSlug, invitee.email)).toBe(1);
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([
        "accepted",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.refused
  it(
    "refuses an invitation into a missing team or another workspace's team, and leaves nothing behind",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const authorization = await openMembersPage(page, admin);
      const otherWorkspace = await provisionWorkspaceIdentity();
      const otherTeamId = await createTeam(
        await organizationIdForSlug(otherWorkspace.organizationSlug),
        `E2E Foreign Team ${randomUUID().slice(0, 8)}`,
      );
      // An address no one has used, so any user row for it would be the invitation's leftover.
      const email = `e2e-team-invite-${randomUUID().slice(0, 8)}@example.test`;

      const invite = (teamId: string) =>
        membersRequest(authorization, admin.organizationSlug, "POST", "", {
          email,
          role: "translator",
          teamId,
        });
      for (const teamId of [randomUUID(), otherTeamId]) {
        expect(await invite(teamId), teamId).toMatchObject({
          status: 404,
          body: { error: "team_not_found" },
        });
      }
      // A team ID that is not a UUID is a bad request, not a missing team.
      expect(await invite("not-a-uuid")).toMatchObject({
        status: 400,
        body: { error: "invalid_member_payload" },
      });

      expect(await readMembership(admin.organizationSlug, email)).toBeUndefined();
      expect(await countUsersForEmail(email)).toBe(0);
      expect(await readInvitationStates(admin.workosOrganizationId, email)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.expired
  it(
    "refuses an expired invitation, and a new invitation to the same person works",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const invitee = await provisionWorkspaceIdentity();
      await openMembersPage(page, admin);
      await inviteMember(page, { email: invitee.email, role: "translator" });
      const [invitation] = await listInvitations(admin.workosOrganizationId, invitee.email);
      await expireInvitation(invitation!.id);
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([
        "expired",
      ]);

      const inviteeBrowser = await openSecondBrowser(page);
      try {
        const inviteePage = inviteeBrowser.page;
        // The app: the picker still offers it, and says why it no longer works.
        await openWorkspacePicker(inviteePage, invitee);
        await acceptButton(inviteePage, admin.organizationName).click();
        await inviteePage
          .getByRole("alert")
          .filter({ hasText: uiText(acceptInvitationFormMessages.invitationNotFound) })
          .waitFor({ state: "visible", timeout: 30_000 });

        // go-svc, which Iris uses: refused too.
        const authorization = await openMembersPage(inviteePage, invitee);
        expect(await acceptThroughGoSvc(authorization, admin.organizationSlug)).toMatchObject({
          status: 404,
          body: { error: "invitation_not_found" },
        });
        expect(await readMembership(admin.organizationSlug, invitee.email)).toMatchObject({
          role: "translator",
          accepted: false,
        });
        await expectKeptOut(inviteePage, admin.organizationSlug);

        // Invited again, they get a new invitation next to the expired one, and can accept it.
        await inviteMember(page, { email: invitee.email, role: "translator" });
        expect(
          (await readInvitationStates(admin.workosOrganizationId, invitee.email)).sort(),
        ).toEqual(["expired", "pending"]);
        await openWorkspacePicker(inviteePage, invitee);
        await acceptInvitation(inviteePage, admin);
        expect(await readMembership(admin.organizationSlug, invitee.email)).toMatchObject({
          role: "translator",
          accepted: true,
          workosUserId: invitee.workosUserId,
        });
        expect(await countMembershipsForEmail(admin.organizationSlug, invitee.email)).toBe(1);
        expect(await countUsersForEmail(invitee.email)).toBe(1);
        expect(
          (await readInvitationStates(admin.workosOrganizationId, invitee.email)).sort(),
        ).toEqual(["accepted", "expired"]);
      } finally {
        await inviteeBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.refused
  it(
    "leaves no member, placeholder user or team membership when the invitation is refused",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const authorization = await openMembersPage(page, admin);
      const teamId = await createTeam(
        await organizationIdForSlug(admin.organizationSlug),
        `E2E Refused Team ${randomUUID().slice(0, 8)}`,
      );
      // WorkOS refuses to invite someone who is in the organization already. This person is, but
      // only there: they have never signed in and the app was not told, so it tries to invite them.
      const invitee = await provisionPerson();
      const { userManagement } = createEmulatorWorkosClient();
      const workosMembership = await userManagement.createOrganizationMembership({
        organizationId: admin.workosOrganizationId,
        userId: invitee.workosUserId,
        roleSlug: roleSlugForE2e("translator"),
      });
      const invite = () =>
        membersRequest(authorization, admin.organizationSlug, "POST", "", {
          email: invitee.email,
          role: "translator",
          teamId,
        });

      expect(await invite()).toMatchObject({
        status: 500,
        body: { error: "member_invite_failed" },
      });
      expect(await readMembership(admin.organizationSlug, invitee.email)).toBeUndefined();
      expect(await countUsersForEmail(invitee.email)).toBe(0);
      expect(await countTeamMembers(teamId)).toBe(0);
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([]);

      // The same request works once WorkOS takes it, so nothing else had refused it.
      await userManagement.deleteOrganizationMembership(workosMembership.id);
      expect(await invite()).toMatchObject({
        status: 201,
        body: { member: { email: invitee.email } },
      });
      expect(await readMembership(admin.organizationSlug, invitee.email)).toMatchObject({
        role: "translator",
        accepted: false,
      });
      expect(await countTeamMembers(teamId)).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // Revoking a pending invitation from the Members page, and the link no longer working, is in
  // members.e2e.ts ("keeps an invitation from another person, and a revoked invitation from anyone").
});
