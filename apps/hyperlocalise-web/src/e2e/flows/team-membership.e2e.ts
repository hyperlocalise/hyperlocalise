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

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { addTeamMemberDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/add-team-member-dialog.messages";
import { teamDetailPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/team-detail-page-view.messages";
import { teamDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/team-dialog.messages";
import { teamsPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/teams-page-view.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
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
import { ACCESS_CHANGE, REFUSED_STATUSES, openSecondBrowser } from "../helpers/access-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  localIds,
  seedGlossary,
  seedMemory,
  setProjectTeam,
} from "../helpers/library-fixture";
import { listMcpProjects, signInMcpClient } from "../helpers/mcp-client";
import { openMembersPage, orgRequest } from "../helpers/members";
import { createApiKey, publicApiRequest } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;

type TeamRecord = { id: string; slug: string; name: string };

function uniqueName(prefix: string) {
  return `${prefix} ${randomUUID().slice(0, 8)}`;
}

/** Creates a team through go-svc, as the Teams page does. The maker becomes its manager. */
async function createTeamThroughApi(authorization: string, organizationSlug: string, name: string) {
  const response = await orgRequest(authorization, organizationSlug, "POST", "/teams", { name });
  if (response.status !== 201) {
    throw new Error(`Creating the team answered ${response.status}: ${JSON.stringify(response)}`);
  }
  return response.body.team as TeamRecord;
}

/** Adds a person to a team through go-svc, as the team page's Add member dialog does. */
async function addToTeam(
  authorization: string,
  organizationSlug: string,
  teamId: string,
  person: EmulatorIdentity,
  role?: "manager" | "member",
) {
  return orgRequest(authorization, organizationSlug, "POST", `/teams/${teamId}/members`, {
    workosUserId: person.workosUserId,
    ...(role ? { role } : {}),
  });
}

async function removeFromTeam(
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

/** Takes a person out of every team, including a default team they got when signing in. */
async function leaveAllTeams(userId: string) {
  await db.delete(schema.teamMemberships).where(eq(schema.teamMemberships.userId, userId));
}

/** A person's role in a team, or `undefined` when they are not in it. */
async function readTeamRole(teamId: string, userId: string) {
  const [membership] = await db
    .select({ role: schema.teamMemberships.role })
    .from(schema.teamMemberships)
    .where(
      and(eq(schema.teamMemberships.teamId, teamId), eq(schema.teamMemberships.userId, userId)),
    )
    .limit(1);
  return membership?.role;
}

async function readTeamRow(teamId: string) {
  const [team] = await db
    .select({ name: schema.teams.name, slug: schema.teams.slug })
    .from(schema.teams)
    .where(eq(schema.teams.id, teamId))
    .limit(1);
  return team;
}

/** Signs a person in once, so their user and membership rows exist, then signs them out. */
async function signInOnce(page: Page, person: EmulatorIdentity) {
  await page.context().clearCookies();
  await loginAsIdentity(page, person);
  await page.context().clearCookies();
}

/** Opens a team's page in Settings. The page has no test ID, so it waits for its heading. */
async function openTeamPage(page: Page, organizationSlug: string, team: TeamRecord) {
  await page.goto(e2eUrl(organizationPath(organizationSlug, `/settings/teams/${team.id}`)), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page
    .getByRole("heading", { name: team.name })
    .waitFor({ state: "visible", timeout: 30_000 });
  await waitForSettledPage(page);
}

function teamMemberRow(page: Page, email: string) {
  return page.getByRole("row").filter({ hasText: email });
}

async function addMemberOnTeamPage(page: Page, email: string) {
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(teamDetailPageViewMessages.addMember) }),
    uiText(addTeamMemberDialogMessages.title),
  );
  await dialog.getByRole("checkbox").and(dialog.getByLabel(email)).click();
  await dialog
    .getByRole("button", { name: uiText(addTeamMemberDialogMessages.addMember, { count: 1 }) })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await teamMemberRow(page, email).waitFor({ state: "visible", timeout: 30_000 });
}

async function removeMemberOnTeamPage(page: Page, email: string) {
  await teamMemberRow(page, email)
    .getByRole("button", {
      name: uiText(teamDetailPageViewMessages.actionsForMember, { email }),
    })
    .click();
  await page
    .getByRole("menuitem", { name: uiText(teamDetailPageViewMessages.removeFromTeam) })
    .click();
  const dialog = page.getByRole("alertdialog", {
    name: uiText(teamDetailPageViewMessages.removeMemberTitle, { email }),
  });
  await dialog.waitFor({ state: "visible" });
  await dialog
    .getByRole("button", { name: uiText(teamDetailPageViewMessages.removeMemberConfirm) })
    .click();
  // The dialog hides the page behind it from role lookups until it closes.
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await teamMemberRow(page, email).waitFor({ state: "hidden", timeout: 30_000 });
}

describe("team membership", () => {
  useE2eBrowser();

  // @journey people.teams.add
  it(
    "opens a team's project, glossary and memory to a person an admin adds, and closes them when removed",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const slug = admin.organizationSlug;

      const team = await createTeamThroughApi(adminAuthorization, slug, uniqueName("E2E Team"));
      const project = await provisionNativeProjectFixture(admin, "Team members E2E");
      await setProjectTeam(project.projectId, team.id);
      const glossary = await seedGlossary(project.organizationId, {
        name: uniqueName("Team glossary"),
        teamId: team.id,
      });
      const memory = await seedMemory(project.organizationId, uniqueName("Team memory"));
      await attachMemory(project, memory.id);

      const member = await provisionWorkspaceMember(admin, "translator");
      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        // MCP first: signing in needs a signed-out browser, and it leaves the member signed in.
        const { tokens } = await signInMcpClient(memberPage, member);
        const { userId } = await localIds(member);
        await leaveAllTeams(userId);
        const { secret } = await createApiKey(memberPage, member);
        const memberAuthorization = await openMembersPage(memberPage, member);

        const appStatus = async (path: string) =>
          (await orgRequest(memberAuthorization, slug, "GET", path)).status;
        const apiStatus = async (path: string) => (await publicApiRequest(secret, path)).status;
        const appPaths = [
          `/projects/${project.projectId}`,
          `/glossaries/${glossary.id}`,
          `/translation-memories/${memory.id}`,
        ];
        const apiPaths = [
          `/v1/projects/${project.projectId}`,
          `/v1/glossaries/${glossary.id}`,
          `/v1/translation-memories/${memory.id}`,
        ];

        const expectClosed = async () => {
          await vi.waitFor(async () => {
            for (const path of appPaths) {
              expect(REFUSED_STATUSES, path).toContain(await appStatus(path));
            }
            for (const path of apiPaths) {
              expect(REFUSED_STATUSES, path).toContain(await apiStatus(path));
            }
            expect(await listMcpProjects(tokens.accessToken)).not.toContain(project.projectId);
          }, ACCESS_CHANGE);
        };

        // Outside the team, none of it is theirs.
        await expectClosed();

        // The admin adds them on the team's page.
        await openTeamPage(page, slug, team);
        await addMemberOnTeamPage(page, member.email);
        expect(await readTeamRole(team.id, userId)).toBe("member");

        await vi.waitFor(async () => {
          for (const path of appPaths) {
            expect(await appStatus(path), path).toBe(200);
          }
          for (const path of apiPaths) {
            expect(await apiStatus(path), path).toBe(200);
          }
          expect(await listMcpProjects(tokens.accessToken)).toContain(project.projectId);
        }, ACCESS_CHANGE);

        // And takes them out again: every way in closes.
        await removeMemberOnTeamPage(page, member.email);
        expect(await readTeamRole(team.id, userId)).toBeUndefined();
        await expectClosed();
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teams.manager
  it(
    "lets a team manager add and remove people in their own team only, and refuses a plain member",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const slug = admin.organizationSlug;

      const managed = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Managed"));
      const joined = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Joined"));
      const elsewhere = await createTeamThroughApi(
        adminAuthorization,
        slug,
        uniqueName("Elsewhere"),
      );

      const manager = await provisionWorkspaceMember(admin, "translator");
      const plain = await provisionWorkspaceMember(admin, "translator");
      const newcomer = await provisionWorkspaceMember(admin, "translator");

      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        for (const person of [plain, newcomer]) {
          await signInOnce(memberPage, person);
          await leaveAllTeams((await localIds(person)).userId);
        }
        await loginAsIdentity(memberPage, manager);
        const { userId: managerUserId } = await localIds(manager);
        await leaveAllTeams(managerUserId);
        const { userId: newcomerUserId } = await localIds(newcomer);

        // The admin makes them a manager of one team and a plain member of another.
        expect(
          await addToTeam(adminAuthorization, slug, managed.id, manager, "manager"),
        ).toMatchObject({ status: 201, body: { member: { role: "manager" } } });
        expect(
          await addToTeam(adminAuthorization, slug, joined.id, manager, "member"),
        ).toMatchObject({ status: 201, body: { member: { role: "member" } } });
        expect(await addToTeam(adminAuthorization, slug, managed.id, plain)).toMatchObject({
          status: 201,
          body: { member: { role: "member" } },
        });

        const managerAuthorization = await openMembersPage(memberPage, manager);

        // In the team they manage, they add someone and take them out again.
        expect(await addToTeam(managerAuthorization, slug, managed.id, newcomer)).toMatchObject({
          status: 201,
          body: { member: { workosUserId: newcomer.workosUserId, role: "member" } },
        });
        expect(await readTeamRole(managed.id, newcomerUserId)).toBe("member");
        expect(
          await removeFromTeam(managerAuthorization, slug, managed.id, newcomer),
        ).toMatchObject({ status: 204 });
        expect(await readTeamRole(managed.id, newcomerUserId)).toBeUndefined();

        // In a team where they are only a member, they may not.
        const forbidden = { status: 403, body: { error: "forbidden" } };
        expect(await addToTeam(managerAuthorization, slug, joined.id, newcomer)).toMatchObject(
          forbidden,
        );
        expect(await removeFromTeam(managerAuthorization, slug, joined.id, manager)).toMatchObject(
          forbidden,
        );
        // A team they are not in does not exist for them.
        const notFound = { status: 404, body: { error: "team_not_found" } };
        expect(await addToTeam(managerAuthorization, slug, elsewhere.id, newcomer)).toMatchObject(
          notFound,
        );
        expect(await readTeamRole(joined.id, newcomerUserId)).toBeUndefined();
        expect(await readTeamRole(elsewhere.id, newcomerUserId)).toBeUndefined();

        // Managing a team's people is not managing the team.
        expect(
          await orgRequest(managerAuthorization, slug, "PATCH", `/teams/${managed.id}`, {
            name: uniqueName("Renamed"),
          }),
        ).toMatchObject(forbidden);
        expect(
          await orgRequest(managerAuthorization, slug, "DELETE", `/teams/${managed.id}`),
        ).toMatchObject(forbidden);
        expect((await readTeamRow(managed.id))?.name).toBe(managed.name);

        // A plain member of the team changes nobody, not even in their own team.
        await memberPage.context().clearCookies();
        await loginAsIdentity(memberPage, plain);
        const plainAuthorization = await openMembersPage(memberPage, plain);
        expect(await addToTeam(plainAuthorization, slug, managed.id, newcomer)).toMatchObject(
          forbidden,
        );
        expect(await removeFromTeam(plainAuthorization, slug, managed.id, manager)).toMatchObject(
          forbidden,
        );
        expect(await readTeamRole(managed.id, newcomerUserId)).toBeUndefined();
        expect(await readTeamRole(managed.id, managerUserId)).toBe("manager");
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teams.manager
  it(
    "shows a person who is not an admin only their own teams",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const slug = admin.organizationSlug;

      const ownTeam = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Own"));
      const otherTeam = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Other"));
      const member = await provisionWorkspaceMember(admin, "translator");

      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        await loginAsIdentity(memberPage, member);
        await leaveAllTeams((await localIds(member)).userId);
        expect(await addToTeam(adminAuthorization, slug, ownTeam.id, member)).toMatchObject({
          status: 201,
        });
        const memberAuthorization = await openMembersPage(memberPage, member);

        const teamIds = async (authorization: string) => {
          const { status, body } = await orgRequest(authorization, slug, "GET", "/teams");
          expect(status).toBe(200);
          return (body.teams as TeamRecord[]).map(({ id }) => id);
        };

        // The admin sees every team; the member sees theirs only.
        expect(await teamIds(adminAuthorization)).toEqual(
          expect.arrayContaining([ownTeam.id, otherTeam.id]),
        );
        expect(await teamIds(memberAuthorization)).toEqual([ownTeam.id]);
        expect(
          await orgRequest(memberAuthorization, slug, "GET", `/teams/${ownTeam.id}`),
        ).toMatchObject({ status: 200, body: { team: { id: ownTeam.id } } });
        expect(
          await orgRequest(memberAuthorization, slug, "GET", `/teams/${otherTeam.id}`),
        ).toMatchObject({ status: 404, body: { error: "team_not_found" } });
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teams.manager
  it(
    "shows the member directory only to people who manage a team",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const slug = admin.organizationSlug;

      const team = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Directory"));
      const member = await provisionWorkspaceMember(admin, "translator");

      expect(
        await orgRequest(adminAuthorization, slug, "GET", "/teams/member-directory"),
      ).toMatchObject({ status: 200, body: { members: expect.any(Array) } });

      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        await loginAsIdentity(memberPage, member);
        await leaveAllTeams((await localIds(member)).userId);
        expect(await addToTeam(adminAuthorization, slug, team.id, member, "member")).toMatchObject({
          status: 201,
        });
        const memberAuthorization = await openMembersPage(memberPage, member);

        // A plain team member manages no team, so they cannot read everyone's email.
        const refused = await orgRequest(
          memberAuthorization,
          slug,
          "GET",
          "/teams/member-directory",
        );
        expect(refused).toMatchObject({ status: 403, body: { error: "forbidden" } });
        expect(JSON.stringify(refused.body)).not.toContain(admin.email);

        // Once they manage the team, they pick people from it.
        await removeFromTeam(adminAuthorization, slug, team.id, member);
        expect(await addToTeam(adminAuthorization, slug, team.id, member, "manager")).toMatchObject(
          {
            status: 201,
          },
        );
        expect(
          await orgRequest(memberAuthorization, slug, "GET", "/teams/member-directory"),
        ).toMatchObject({ status: 200, body: { members: expect.any(Array) } });
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teams.change
  it(
    "renames a team on its page, and refuses a slug another team has",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const slug = admin.organizationSlug;

      const team = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Before"));
      const other = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Taken"));

      const newName = uniqueName("After");
      const newSlug = `e2e-after-${randomUUID().slice(0, 8)}`;
      await openTeamPage(page, slug, team);
      const dialog = await openDialog(
        page,
        page.getByRole("button", { name: uiText(teamDetailPageViewMessages.editTeam) }),
        uiText(teamDetailPageViewMessages.editTeamTitle),
      );
      await dialog.getByLabel(uiText(teamDialogMessages.nameLabel), { exact: true }).fill(newName);
      await dialog.getByLabel(uiText(teamDialogMessages.slugLabel), { exact: true }).fill(newSlug);
      await dialog.getByRole("button", { name: uiText(teamDialogMessages.saveChanges) }).click();
      await dialog.waitFor({ state: "hidden", timeout: 30_000 });
      await page
        .getByRole("heading", { name: newName })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await readTeamRow(team.id)).toEqual({ name: newName, slug: newSlug });

      // The other team's slug, on rename or on a new team of the same name, is refused.
      const taken = { status: 409, body: { error: "team_slug_already_exists" } };
      expect(
        await orgRequest(adminAuthorization, slug, "PATCH", `/teams/${team.id}`, {
          slug: other.slug,
        }),
      ).toMatchObject(taken);
      expect(
        await orgRequest(adminAuthorization, slug, "POST", "/teams", { name: other.name }),
      ).toMatchObject(taken);
      expect(await readTeamRow(team.id)).toEqual({ name: newName, slug: newSlug });
      expect(await readTeamRow(other.id)).toEqual({ name: other.name, slug: other.slug });
    },
    TEST_TIMEOUT_MS,
  );

  // Only the slug has a unique index (teams_org_slug_key); go-svc checks the name, ignoring case.
  // @journey people.teams.change
  it(
    "refuses renaming a team to another team's name",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const slug = admin.organizationSlug;

      const team = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Mine"));
      const other = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Theirs"));
      const response = await orgRequest(adminAuthorization, slug, "PATCH", `/teams/${team.id}`, {
        name: other.name,
      });
      expect(response).toMatchObject({ status: 409, body: { error: "team_slug_already_exists" } });
      expect((await readTeamRow(team.id))?.name).toBe(team.name);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teams.change
  it(
    "refuses deleting a team that owns a project or a glossary, or by someone who is not an admin, and deletes an empty team",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const slug = admin.organizationSlug;

      const withProject = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Proj"));
      const project = await provisionNativeProjectFixture(admin, "Team delete E2E");
      await setProjectTeam(project.projectId, withProject.id);
      const withGlossary = await createTeamThroughApi(
        adminAuthorization,
        slug,
        uniqueName("Gloss"),
      );
      await seedGlossary(project.organizationId, { teamId: withGlossary.id });
      const empty = await createTeamThroughApi(adminAuthorization, slug, uniqueName("Empty"));

      const deleteTeam = (authorization: string, teamId: string) =>
        orgRequest(authorization, slug, "DELETE", `/teams/${teamId}`);

      expect(await deleteTeam(adminAuthorization, withProject.id)).toMatchObject({
        status: 409,
        body: { error: "team_has_projects" },
      });
      expect(await deleteTeam(adminAuthorization, withGlossary.id)).toMatchObject({
        status: 409,
        body: { error: "team_has_glossaries" },
      });
      expect(await readTeamRow(withProject.id)).toBeDefined();
      expect(await readTeamRow(withGlossary.id)).toBeDefined();

      // A translator, even one in the team, cannot delete it.
      const member = await provisionWorkspaceMember(admin, "translator");
      const memberBrowser = await openSecondBrowser(page);
      try {
        await loginAsIdentity(memberBrowser.page, member);
        expect(await addToTeam(adminAuthorization, slug, empty.id, member)).toMatchObject({
          status: 201,
        });
        const memberAuthorization = await openMembersPage(memberBrowser.page, member);
        expect(await deleteTeam(memberAuthorization, empty.id)).toMatchObject({
          status: 403,
          body: { error: "forbidden" },
        });
        expect(await readTeamRow(empty.id)).toBeDefined();
      } finally {
        await memberBrowser.close();
      }

      // The admin deletes the empty team from the Teams page.
      await openPage(page, organizationPath(slug, "/settings/teams"), "page-teams");
      await page
        .getByRole("button", {
          name: uiText(teamsPageViewMessages.actionsForTeam, { teamName: empty.name }),
        })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(teamsPageViewMessages.deleteTeamMenu) })
        .click();
      const dialog = page.getByRole("alertdialog", {
        name: uiText(teamsPageViewMessages.deleteTeamTitle, { teamName: empty.name }),
      });
      await dialog.waitFor({ state: "visible" });
      await dialog
        .getByRole("button", { name: uiText(teamsPageViewMessages.deleteTeamConfirm) })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: 30_000 });
      await vi.waitFor(async () => {
        expect(await readTeamRow(empty.id)).toBeUndefined();
      }, ACCESS_CHANGE);
      await page.getByText(empty.name).waitFor({ state: "hidden", timeout: 30_000 });
      expect(await readTeamRow(withProject.id)).toBeDefined();
    },
    TEST_TIMEOUT_MS,
  );
});
