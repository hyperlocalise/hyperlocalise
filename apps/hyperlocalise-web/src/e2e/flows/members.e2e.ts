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
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vite-plus/test";

import { leaveWorkspaceDialogMessages } from "@/packages/workspace/managing-members/leave-dialog.messages";
import { membersPageContentMessages } from "@/packages/workspace/managing-members/members-page-view.messages";
import { inviteMemberDialogMessages } from "@/packages/workspace/managing-members/invite-member-dialog.messages";
import { membersSettingsViewModelMessages } from "@/packages/workspace/managing-members/members.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  loginWithRole,
  openPage,
  provisionPerson,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  approveButton,
  approveTranslation,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
} from "../helpers/content-editor-fixture";
import { createEmulatorWorkosClient, roleSlugForE2e } from "../helpers/emulator-client";
import { createTeam, localIds } from "../helpers/library-fixture";
import {
  acceptButton,
  changeMemberRole,
  expectKeptOut,
  inviteMember,
  memberRow,
  membersRequest,
  openInviteDialog,
  openMemberMenu,
  openMembersPage,
  openWorkspacePicker,
  readMembership,
  readTeamNames,
  revokeInvitation,
  roleOption,
} from "../helpers/members";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
/** public-api reads the key owner's role from WorkOS and keeps it for 30 seconds. */
const ROLE_CACHE = { timeout: 75_000, interval: 2_000 };
/** Time for a save to reach the database after the click. */
const SAVED = { timeout: 15_000, interval: 250 };

/** What a localization manager's key may do that a translator's may not. */
const MANAGER_ONLY_PERMISSIONS = [
  "translations:approve",
  "translation-memories:write",
  "reports:read",
] as const;

/** The state of every WorkOS invitation to this email address in a workspace. */
async function readInvitationStates(workosOrganizationId: string, email: string) {
  const invitations = await createEmulatorWorkosClient().userManagement.listInvitations({
    organizationId: workosOrganizationId,
    email,
  });
  return invitations.data.map((invitation) => invitation.state);
}

/** The permissions public-api gives this key now. */
async function keyPermissions(secret: string) {
  const { principal } = await publicApiJson<{ principal: { permissions: string[] } }>(
    secret,
    "/v1/me",
  );
  return principal.permissions;
}

describe("members", () => {
  useE2eBrowser();

  // @journey people.invite
  it(
    "invites a person with a role and team, who accepts and is active",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { organizationId } = await localIds(admin);
      const teamName = `E2E Invite Team ${randomUUID().slice(0, 8)}`;
      await createTeam(organizationId, teamName);
      const invitee = await provisionPerson();

      await openMembersPage(page, admin);
      await inviteMember(page, { email: invitee.email, role: "translator", teamName });
      await memberRow(page, invitee.email)
        .getByText(uiText(membersSettingsViewModelMessages.statusPending), { exact: true })
        .waitFor({ state: "visible" });
      const pending = await readMembership(admin.organizationSlug, invitee.email);
      expect(pending).toMatchObject({ role: "translator", accepted: false });
      expect(await readTeamNames(pending!.userId)).toEqual([teamName]);
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([
        "pending",
      ]);

      await openWorkspacePicker(page, invitee);
      await acceptButton(page, admin.organizationName).click();
      await page.waitForURL(
        (url) => url.pathname.includes(`/org/${admin.organizationSlug}/dashboard`),
        { timeout: 60_000 },
      );
      await page.getByTestId("page-dashboard").waitFor({ state: "visible", timeout: 30_000 });

      const active = await readMembership(admin.organizationSlug, invitee.email);
      expect(active).toMatchObject({
        role: "translator",
        accepted: true,
        workosUserId: invitee.workosUserId,
      });
      expect(await readTeamNames(active!.userId)).toContain(teamName);
      expect(await readInvitationStates(admin.workosOrganizationId, invitee.email)).toEqual([
        "accepted",
      ]);

      // The admin sees them as an active member.
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openMembersPage(page, admin);
      await memberRow(page, invitee.email)
        .getByText(uiText(membersSettingsViewModelMessages.statusActive), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.many
  it(
    "invites several people at once, and keeps only the ones it could not invite",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const [first, second] = [await provisionPerson(), await provisionPerson()];
      await openMembersPage(page, admin);
      const dialog = await openInviteDialog(page);
      const emails = dialog.getByRole("textbox", {
        name: uiText(inviteMemberDialogMessages.emails),
        exact: true,
      });
      const send = (count: number) =>
        dialog.getByRole("button", {
          name: uiText(inviteMemberDialogMessages.send, { count }),
          exact: true,
        });

      // Pasted from a list, with one twice. Nobody is invited while an address is wrong.
      await emails.fill(`${first.email}, ${second.email}\n${first.email}; nobody.example`);
      await send(2).click();
      await dialog
        .getByText(uiText(inviteMemberDialogMessages.emailInvalid, { emails: "nobody.example" }))
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await readMembership(admin.organizationSlug, first.email)).toBeUndefined();

      // The admin is in the workspace already, so that invitation fails.
      await emails.fill(`${first.email}, ${admin.email}\n${second.email}`);
      await dialog.getByRole("combobox").first().click();
      const role = roleOption(page, "translator");
      await role.click();
      await role.waitFor({ state: "hidden" });
      await send(3).click();
      await dialog
        .getByText(uiText(inviteMemberDialogMessages.failed, { count: 1 }), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await emails.inputValue()).toBe(admin.email);
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: uiText(formDialogMessages.discard), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });

      for (const { email } of [first, second]) {
        await memberRow(page, email).waitFor({ state: "visible", timeout: 30_000 });
        expect(await readMembership(admin.organizationSlug, email)).toMatchObject({
          role: "translator",
          accepted: false,
        });
        expect(await readInvitationStates(admin.workosOrganizationId, email)).toEqual(["pending"]);
      }
      expect(await readMembership(admin.organizationSlug, admin.email)).toMatchObject({
        role: "admin",
        accepted: true,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.others
  it(
    "keeps an invitation from another person, and a revoked invitation from anyone",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      // Both have a workspace of their own, so signing in lands somewhere they may be.
      const invited = await provisionWorkspaceIdentity();
      const someoneElse = await provisionWorkspaceIdentity();

      await openMembersPage(page, admin);
      await inviteMember(page, { email: invited.email, role: "translator" });

      // Someone with another email address is not offered the invitation, nor let in.
      await openWorkspacePicker(page, someoneElse);
      expect(await acceptButton(page, admin.organizationName).count()).toBe(0);
      await expectKeptOut(page, admin.organizationSlug);
      expect(await readMembership(admin.organizationSlug, someoneElse.email)).toBeUndefined();
      expect(await readMembership(admin.organizationSlug, invited.email)).toMatchObject({
        accepted: false,
      });

      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openMembersPage(page, admin);
      await revokeInvitation(page, invited.email);
      expect(await readMembership(admin.organizationSlug, invited.email)).toBeUndefined();
      expect(await readInvitationStates(admin.workosOrganizationId, invited.email)).toEqual([
        "revoked",
      ]);

      // The person it was for cannot accept it any more.
      await openWorkspacePicker(page, invited);
      expect(await acceptButton(page, admin.organizationName).count()).toBe(0);
      await expectKeptOut(page, admin.organizationSlug);
      expect(await readMembership(admin.organizationSlug, invited.email)).toBeUndefined();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.invite.refused
  it(
    "refuses an admin invitation from a localization manager",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const manager = await loginWithRole(page, "localization_manager");
      const authorization = await openMembersPage(page, manager);
      const email = `e2e-admin-${randomUUID().slice(0, 8)}@example.test`;

      const dialog = await openInviteDialog(page);
      await dialog.getByRole("combobox").first().click();
      await roleOption(page, "localization_manager").waitFor({ state: "visible" });
      expect(await roleOption(page, "admin").count()).toBe(0);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      // Sent without the dialog, as the page would if it offered Admin.
      expect(
        await membersRequest(authorization, manager.organizationSlug, "POST", "", {
          email,
          role: "admin",
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(await readMembership(manager.organizationSlug, email)).toBeUndefined();
      expect(await readInvitationStates(manager.workosOrganizationId, email)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.role.change
  it(
    "takes settings, approval and API key permissions away with a lower role",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(admin, [
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
        { key: "cart.title", sourceText: "Your basket", text: "Votre panier" },
      ]);
      const manager = await provisionWorkspaceMember(admin, "localization_manager");

      await page.context().clearCookies();
      await loginAsIdentity(page, manager);
      const { userId: managerUserId } = await localIds(manager);
      await ensureDefaultWorkspaceTeamMembership({
        organizationId: project.organizationId,
        userId: managerUserId,
      });

      // As a localization manager: API keys in settings, every permission a key can have, and
      // Approve in the editor.
      const { keyName, secret } = await createApiKey(page, manager);
      expect(await keyPermissions(secret)).toEqual(
        expect.arrayContaining([...MANAGER_ONLY_PERMISSIONS, "strings:write"]),
      );
      await openContentEditor(page, project, file.sourcePath);
      await approveTranslation(editorRow(page, "Open the cart"));
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["cart.open"]).toEqual({
          text: "Ouvrir le panier",
          status: "approved",
        });
      }, SAVED);

      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openMembersPage(page, admin);
      await changeMemberRole(page, manager.email, "translator");
      expect(await readMembership(admin.organizationSlug, manager.email)).toMatchObject({
        role: "translator",
        accepted: true,
      });
      const workosMembership =
        await createEmulatorWorkosClient().userManagement.getOrganizationMembership(
          manager.workosMembershipId!,
        );
      expect(workosMembership.role.slug).toBe(roleSlugForE2e("translator"));

      // The key still works, with a translator's permissions only.
      await vi.waitFor(async () => {
        const permissions = await keyPermissions(secret);
        expect(permissions).toContain("strings:write");
        for (const permission of MANAGER_ONLY_PERMISSIONS) {
          expect(permissions).not.toContain(permission);
        }
      }, ROLE_CACHE);

      // As a translator: their own API key, but no webhooks in settings or Approve in the editor.
      await page.context().clearCookies();
      await loginAsIdentity(page, manager);
      await openPage(
        page,
        organizationPath(manager.organizationSlug, "/settings/api-keys"),
        "page-api-keys",
      );
      await page
        .getByRole("row")
        .filter({ hasText: keyName })
        .waitFor({ state: "visible", timeout: 30_000 });
      await page.goto(e2eUrl(organizationPath(manager.organizationSlug, "/settings/webhooks")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page.waitForURL((url) => url.pathname === "/auth/access-denied", { timeout: 30_000 });

      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, "Your basket");
      await openRow(row);
      // The row is open and shows its other actions, so a button to approve would show too.
      await row
        .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
        .waitFor({ state: "visible" });
      expect(await approveButton(row).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.role.last
  it(
    "keeps the last admin from leaving, being removed or being demoted",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const authorization = await openMembersPage(page, admin);
      const request = (method: Parameters<typeof membersRequest>[2], suffix = "", body?: unknown) =>
        membersRequest(authorization, admin.organizationSlug, method, suffix, body);

      // The page offers no way to remove or demote oneself, and refuses to let the only admin leave.
      const menu = await openMemberMenu(page, admin.email);
      for (const item of [
        membersPageContentMessages.changeRole,
        membersPageContentMessages.removeMemberMenu,
      ]) {
        expect(await menu.getByRole("menuitem", { name: uiText(item) }).count()).toBe(0);
      }
      await menu
        .getByRole("menuitem", { name: uiText(membersPageContentMessages.leaveWorkspaceMenu) })
        .click();
      const leaveDialog = page.getByRole("alertdialog", {
        name: uiText(leaveWorkspaceDialogMessages.title, { name: admin.organizationName }),
      });
      await leaveDialog
        .getByText(uiText(leaveWorkspaceDialogMessages.lastAdmin))
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(
        await leaveDialog
          .getByRole("button", { name: uiText(leaveWorkspaceDialogMessages.leave) })
          .count(),
      ).toBe(0);
      await leaveDialog
        .getByRole("button", { name: uiText(leaveWorkspaceDialogMessages.cancel) })
        .click();
      await leaveDialog.waitFor({ state: "hidden" });

      // go-svc refuses each of them when sent anyway.
      const lastAdmin = { status: 409, body: { error: "last_admin_protected" } };
      expect(await request("POST", "/leave")).toMatchObject(lastAdmin);
      expect(await request("DELETE", `/${admin.workosUserId}`)).toMatchObject(lastAdmin);
      expect(
        await request("PATCH", `/${admin.workosUserId}`, { role: "localization_manager" }),
      ).toMatchObject(lastAdmin);
      expect(await readMembership(admin.organizationSlug, admin.email)).toMatchObject({
        role: "admin",
        accepted: true,
      });

      // An admin who has not accepted their invitation cannot run the workspace, so does not count.
      const invitedAdminEmail = `e2e-admin-${randomUUID().slice(0, 8)}@example.test`;
      await inviteMember(page, { email: invitedAdminEmail, role: "admin" });
      expect(await request("GET", "/leave")).toMatchObject({
        status: 200,
        body: { blockedReason: "last_admin" },
      });
      expect(await request("POST", "/leave")).toMatchObject(lastAdmin);
      expect(
        await request("PATCH", `/${admin.workosUserId}`, { role: "localization_manager" }),
      ).toMatchObject(lastAdmin);

      // With another admin who has accepted, this one is no longer the last.
      await provisionWorkspaceMember(admin, "admin");
      expect(await request("GET", "/leave")).toMatchObject({
        status: 200,
        body: { blockedReason: null },
      });
      expect(await readMembership(admin.organizationSlug, admin.email)).toMatchObject({
        role: "admin",
        accepted: true,
      });

      // The invitation's placeholder person is removed with it.
      const invitedAdmin = await readMembership(admin.organizationSlug, invitedAdminEmail);
      expect(await request("DELETE", `/${invitedAdmin!.workosUserId}`)).toMatchObject({
        status: 204,
      });
    },
    TEST_TIMEOUT_MS,
  );
});
