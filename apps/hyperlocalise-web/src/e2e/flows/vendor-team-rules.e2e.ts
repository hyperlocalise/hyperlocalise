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
import { describe, expect, it } from "vite-plus/test";

import { vendorTeamPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/my-team/_components/vendor-team-page-content.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { createTeam, localIds } from "../helpers/library-fixture";
import {
  expectKeptOut,
  openMembersPage,
  orgRequest,
  readMembership,
  readTeamNames,
} from "../helpers/members";
import { uiText } from "../helpers/ui-text";
import {
  makeVendorTeamManager,
  provisionTeamTaskFixture,
  provisionVendorTaskFixture,
  readTaskOwner,
} from "../helpers/vendor-task-fixture";

const TEST_TIMEOUT_MS = 300_000;

/** The roles a vendor team's manager may not invite (vendorTeamInvitableRoles in go-svc). */
const ROLES_A_VENDOR_MANAGER_CANNOT_INVITE = [
  "admin",
  "localization_manager",
  "developer",
  "member",
] as const satisfies readonly OrganizationMembershipRole[];

/** A new vendor team of the workspace, with nobody in it yet. */
async function createVendorTeam(organizationId: string) {
  const name = `Vendor Rules E2E ${randomUUID().slice(0, 8)}`;
  const [team] = await db
    .insert(schema.teams)
    .values({ organizationId, slug: `vendor-${randomUUID().slice(0, 8)}`, name, isVendor: true })
    .returning({ id: schema.teams.id });
  return { teamId: team!.id, name };
}

/** Adds a person to a team through go-svc, as the team's page does. */
function addToTeam(
  authorization: string,
  organizationSlug: string,
  teamId: string,
  person: EmulatorIdentity,
  role?: "member" | "manager",
) {
  return orgRequest(authorization, organizationSlug, "POST", `/teams/${teamId}/members`, {
    workosUserId: person.workosUserId,
    ...(role ? { role } : {}),
  });
}

function removeFromTeam(
  authorization: string,
  organizationSlug: string,
  teamId: string,
  person: EmulatorIdentity,
) {
  return orgRequest(
    authorization,
    organizationSlug,
    "DELETE",
    `/teams/${teamId}/members/${person.workosUserId}`,
  );
}

/** The person's teams, by name, read from the database. */
async function teamNamesOf(person: EmulatorIdentity) {
  const { userId } = await localIds(person);
  return readTeamNames(userId);
}

/**
 * Opens My team as its vendor manager and returns the Authorization header the page sent to
 * go-svc. A vendor cannot open the Members page, so the header comes from the team's own list.
 */
async function openMyTeam(page: Page, manager: EmulatorIdentity) {
  const listPath = `/v1/orgs/${manager.organizationSlug}/vendor-team/members`;
  const [request] = await Promise.all([
    page.waitForRequest(
      (candidate) => candidate.method() === "GET" && new URL(candidate.url()).pathname === listPath,
      { timeout: 60_000 },
    ),
    openPage(page, organizationPath(manager.organizationSlug, "/my-team"), "page-my-team"),
  ]);
  const { authorization } = await request.allHeaders();
  if (!authorization) {
    throw new Error("My team sent no Authorization header to go-svc");
  }
  await waitForSettledPage(page);
  return authorization;
}

function teamRow(page: Page, email: string) {
  return page.getByRole("listitem").filter({ hasText: email });
}

function removeButton(page: Page, email: string) {
  return teamRow(page, email).getByRole("button", {
    name: uiText(vendorTeamPageContentMessages.remove),
  });
}

type VendorTeamList = {
  team: { id: string; name: string };
  members: { email: string; canRemove: boolean }[];
  roles: string[];
};

describe("vendor team rules", () => {
  useE2eBrowser();

  // @journey people.agency
  it(
    "keeps a person in a vendor team out of every other team, and the last admin out of vendor teams",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const slug = admin.organizationSlug;
      const authorization = await openMembersPage(page, admin);
      const { organizationId } = await localIds(admin);

      const plainTeamName = `E2E Plain ${randomUUID().slice(0, 8)}`;
      const plainTeamId = await createTeam(organizationId, plainTeamName);
      const otherPlainTeamId = await createTeam(
        organizationId,
        `E2E Other Plain ${randomUUID().slice(0, 8)}`,
      );
      const vendorTeam = await createVendorTeam(organizationId);
      const otherVendorTeam = await createVendorTeam(organizationId);

      const person = await provisionWorkspaceMember(admin, "translator");

      // In a plain team first: joining a vendor team takes them out of it.
      expect(await addToTeam(authorization, slug, plainTeamId, person)).toMatchObject({
        status: 201,
      });
      expect(await teamNamesOf(person)).toContain(plainTeamName);
      expect(await addToTeam(authorization, slug, vendorTeam.teamId, person)).toMatchObject({
        status: 201,
      });
      expect(await teamNamesOf(person)).toEqual([vendorTeam.name]);

      // Now a vendor, they join no other team, plain or vendor.
      const vendorElsewhere = { status: 409, body: { error: "vendor_in_other_team" } };
      expect(await addToTeam(authorization, slug, otherPlainTeamId, person)).toMatchObject(
        vendorElsewhere,
      );
      expect(await addToTeam(authorization, slug, otherVendorTeam.teamId, person)).toMatchObject(
        vendorElsewhere,
      );
      expect(await teamNamesOf(person)).toEqual([vendorTeam.name]);

      // Moving them to another vendor team takes two steps: out of the first, then in.
      expect(await removeFromTeam(authorization, slug, vendorTeam.teamId, person)).toMatchObject({
        status: 204,
      });
      expect(await addToTeam(authorization, slug, otherVendorTeam.teamId, person)).toMatchObject({
        status: 201,
      });
      expect(await teamNamesOf(person)).toEqual([otherVendorTeam.name]);

      // The only admin cannot join a vendor team: the workspace would have no admin left.
      const adminTeamsBefore = await teamNamesOf(admin);
      const lastAdmin = { status: 409, body: { error: "last_admin_protected" } };
      expect(await addToTeam(authorization, slug, vendorTeam.teamId, admin)).toMatchObject(
        lastAdmin,
      );
      expect(await teamNamesOf(admin)).toEqual(adminTeamsBefore);

      // With a second admin, that one may join a vendor team. Once they have, they no longer
      // count as an admin outside vendor teams, so the first is the last again.
      const secondAdmin = await provisionWorkspaceMember(admin, "admin");
      expect(await addToTeam(authorization, slug, vendorTeam.teamId, secondAdmin)).toMatchObject({
        status: 201,
      });
      expect(await teamNamesOf(secondAdmin)).toEqual([vendorTeam.name]);
      expect(await addToTeam(authorization, slug, otherVendorTeam.teamId, admin)).toMatchObject(
        lastAdmin,
      );
      expect(await teamNamesOf(admin)).toEqual(adminTeamsBefore);
      expect(await readMembership(slug, admin.email)).toMatchObject({
        role: "admin",
        accepted: true,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.agency.invite
  it(
    "lets a vendor manager invite only translators and reviewers, and see only their own team",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const slug = admin.organizationSlug;
      const adminAuthorization = await openMembersPage(page, admin);
      const { organizationId } = await localIds(admin);

      // Someone in another vendor team, whom this manager must not see.
      const otherVendorTeam = await createVendorTeam(organizationId);
      const otherVendor = await provisionWorkspaceMember(admin, "translator");
      expect(
        await addToTeam(adminAuthorization, slug, otherVendorTeam.teamId, otherVendor),
      ).toMatchObject({ status: 201 });

      const manager = await provisionWorkspaceMember(admin, "reviewer");
      await page.context().clearCookies();
      // Signed in first, as in the vendor flows: the first sign-in sets up their teams.
      await loginAsIdentity(page, manager);
      const team = await makeVendorTeamManager(manager);
      const authorization = await openMyTeam(page, manager);

      // The invite dialog offers translator and reviewer only.
      const dialog = await openDialog(
        page,
        page.getByRole("button", { name: uiText(vendorTeamPageContentMessages.invite) }),
        uiText(vendorTeamPageContentMessages.inviteTitle),
      );
      await dialog.getByRole("combobox").click();
      const options = page.getByRole("option");
      await options.first().waitFor({ state: "visible" });
      expect((await options.allInnerTexts()).map((text) => text.trim()).sort()).toEqual(
        [
          uiText(vendorTeamPageContentMessages.roleReviewer),
          uiText(vendorTeamPageContentMessages.roleTranslator),
        ].sort(),
      );
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      // Sent without the dialog, any other role is refused and invites nobody.
      for (const role of ROLES_A_VENDOR_MANAGER_CANNOT_INVITE) {
        const email = `e2e-vendor-${role}-${randomUUID().slice(0, 8)}@example.test`;
        expect(
          await orgRequest(authorization, slug, "POST", "/vendor-team/members", { email, role }),
          role,
        ).toMatchObject({ status: 403, body: { error: "forbidden" } });
        expect(await readMembership(slug, email), role).toBeUndefined();
      }

      // A translator and a reviewer are invited, into this team only.
      const invited: string[] = [];
      for (const role of ["translator", "reviewer"] as const) {
        const email = `e2e-vendor-${role}-${randomUUID().slice(0, 8)}@example.test`;
        expect(
          await orgRequest(authorization, slug, "POST", "/vendor-team/members", { email, role }),
          role,
        ).toMatchObject({ status: 201 });
        const membership = await readMembership(slug, email);
        expect(membership, role).toMatchObject({ role, accepted: false });
        expect(await readTeamNames(membership!.userId)).toEqual([team.name]);
        invited.push(email);
      }

      // The team list shows this team's people and nobody else.
      const list = await orgRequest(authorization, slug, "GET", "/vendor-team/members");
      expect(list.status).toBe(200);
      const body = list.body as unknown as VendorTeamList;
      expect(body.team).toMatchObject({ id: team.teamId, name: team.name });
      expect(body.roles.sort()).toEqual(["reviewer", "translator"]);
      expect(body.members.map(({ email }) => email.toLowerCase()).sort()).toEqual(
        [manager.email, ...invited].map((email) => email.toLowerCase()).sort(),
      );
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByTestId("page-my-team").waitFor({ state: "visible", timeout: 30_000 });
      for (const email of invited) {
        await teamRow(page, email).waitFor({ state: "visible", timeout: 30_000 });
      }
      expect(await teamRow(page, admin.email).count()).toBe(0);
      expect(await teamRow(page, otherVendor.email).count()).toBe(0);

      // The workspace's member list, team list and member directory stay closed to them, and so
      // does the admins' invite route.
      const closed = { status: 403, body: { error: "organization_access_denied" } };
      for (const path of ["/members", "/teams", "/teams/member-directory"]) {
        expect(await orgRequest(authorization, slug, "GET", path), path).toMatchObject(closed);
      }
      const email = `e2e-vendor-direct-${randomUUID().slice(0, 8)}@example.test`;
      expect(
        await orgRequest(authorization, slug, "POST", "/members", { email, role: "translator" }),
      ).toMatchObject(closed);
      expect(await readMembership(slug, email)).toBeUndefined();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.agency.remove
  it(
    "lets a vendor manager remove their own freelancer, and nobody else",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const slug = admin.organizationSlug;
      const adminAuthorization = await openMembersPage(page, admin);

      const manager = await provisionWorkspaceMember(admin, "reviewer");
      const freelancer = await provisionWorkspaceMember(admin, "translator");
      // Put in the team by an admin, with roles a vendor manager could not have invited.
      const developer = await provisionWorkspaceMember(admin, "developer");
      const coManager = await provisionWorkspaceMember(admin, "translator");
      // In the workspace but not in the team.
      const outsider = await provisionWorkspaceMember(admin, "translator");

      const freelancerBrowser = await openSecondBrowser(page);
      try {
        const freelancerPage = freelancerBrowser.page;
        // Each signs in before joining the vendor team: the first sign-in sets up their teams.
        await loginAsIdentity(freelancerPage, freelancer);
        await page.context().clearCookies();
        await loginAsIdentity(page, manager);
        const team = await makeVendorTeamManager(manager);
        for (const [person, role] of [
          [freelancer, "member"],
          [developer, "member"],
          [coManager, "manager"],
        ] as const) {
          expect(
            await addToTeam(adminAuthorization, slug, team.teamId, person, role),
            person.email,
          ).toMatchObject({ status: 201 });
        }
        const task = await provisionVendorTaskFixture(freelancer);
        await openPage(freelancerPage, organizationPath(slug, "/my-jobs"), "page-my-jobs");
        await freelancerPage
          .getByText(task.taskTitle)
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });

        const authorization = await openMyTeam(page, manager);

        // Only the freelancer has a Remove button.
        await removeButton(page, freelancer.email).waitFor({ state: "visible", timeout: 30_000 });
        for (const person of [manager, developer, coManager]) {
          await teamRow(page, person.email).waitFor({ state: "visible", timeout: 30_000 });
          expect(await removeButton(page, person.email).count(), person.email).toBe(0);
        }
        expect(await teamRow(page, outsider.email).count()).toBe(0);

        // Sent anyway, go-svc refuses each of the others and changes nothing.
        const remove = (person: EmulatorIdentity) =>
          orgRequest(authorization, slug, "DELETE", `/vendor-team/members/${person.workosUserId}`);
        const forbidden = { status: 403, body: { error: "forbidden" } };
        expect(await remove(manager)).toMatchObject(forbidden);
        expect(await remove(coManager)).toMatchObject(forbidden);
        expect(await remove(developer)).toMatchObject(forbidden);
        const notInTeam = { status: 404, body: { error: "member_not_found" } };
        expect(await remove(outsider)).toMatchObject(notInTeam);
        expect(await remove(admin)).toMatchObject(notInTeam);
        for (const person of [manager, coManager, developer, outsider, admin]) {
          expect(await readMembership(slug, person.email), person.email).toMatchObject({
            accepted: true,
          });
        }

        // The manager removes the freelancer from My team.
        await removeButton(page, freelancer.email).click();
        const confirm = page.getByRole("alertdialog");
        await confirm.waitFor({ state: "visible" });
        await confirm
          .getByRole("button", { name: uiText(vendorTeamPageContentMessages.removeConfirm) })
          .click();
        await confirm.waitFor({ state: "hidden", timeout: 30_000 });
        await teamRow(page, freelancer.email).waitFor({ state: "hidden", timeout: 30_000 });

        // They are out of the workspace, and their open page sends them away.
        expect(await readMembership(slug, freelancer.email)).toBeUndefined();
        await expectKeptOut(freelancerPage, slug);
      } finally {
        await freelancerBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.agency.removed
  it(
    "gives a removed freelancer's open task back to the vendor team for its manager",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const slug = admin.organizationSlug;
      const adminAuthorization = await openMembersPage(page, admin);

      const manager = await provisionWorkspaceMember(admin, "reviewer");
      const freelancer = await provisionWorkspaceMember(admin, "translator");
      const nextFreelancer = await provisionWorkspaceMember(admin, "translator");

      const freelancerBrowser = await openSecondBrowser(page);
      try {
        // Each signs in before joining the vendor team: the first sign-in sets up their teams.
        await loginAsIdentity(freelancerBrowser.page, freelancer);
        await freelancerBrowser.page.context().clearCookies();
        await loginAsIdentity(freelancerBrowser.page, nextFreelancer);
        await page.context().clearCookies();
        await loginAsIdentity(page, manager);
        const team = await makeVendorTeamManager(manager);
        for (const person of [freelancer, nextFreelancer]) {
          expect(
            await addToTeam(adminAuthorization, slug, team.teamId, person, "member"),
            person.email,
          ).toMatchObject({ status: 201 });
        }
        const { userId: freelancerUserId } = await localIds(freelancer);
        const { userId: nextFreelancerUserId } = await localIds(nextFreelancer);

        // The manager hands the team's task to the freelancer.
        const task = await provisionTeamTaskFixture(admin, team.teamId);
        const authorization = await openMyTeam(page, manager);
        const handOut = (ownerUserId: string | null) =>
          orgRequest(authorization, slug, "POST", `/jobs/${task.taskId}/hand-out`, {
            ownerUserId,
          });
        expect(await handOut(freelancerUserId)).toMatchObject({ status: 200 });
        expect(await readTaskOwner(task.taskId)).toBe(freelancerUserId);

        // Removed from the workspace, the freelancer no longer holds it: it is back with the team.
        expect(
          await orgRequest(
            authorization,
            slug,
            "DELETE",
            `/vendor-team/members/${freelancer.workosUserId}`,
          ),
        ).toMatchObject({ status: 204 });
        expect(await readMembership(slug, freelancer.email)).toBeUndefined();
        expect(await readTaskOwner(task.taskId)).toBeNull();

        // So the manager can hand it to someone else in the team.
        expect(await handOut(nextFreelancerUserId)).toMatchObject({ status: 200 });
        expect(await readTaskOwner(task.taskId)).toBe(nextFreelancerUserId);
      } finally {
        await freelancerBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
