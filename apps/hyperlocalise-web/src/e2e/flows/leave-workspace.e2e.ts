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
import { createHash, randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { leaveWorkspaceDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/leave-workspace-dialog.messages";
import { membersPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-page-content.messages";
import { mapWorkspaceAutomationApiErrorToFieldErrors } from "@/lib/agents/workspace-automation-view-model";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl } from "../constants";
import {
  completeEmulatorLogin,
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceIdentity,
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
  shareProjectWithPerson,
} from "../helpers/access-fixture";
import {
  formButton,
  openAutomation,
  setAutomationActive,
  switchAndSaveAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import { addEmulatorMembership, type EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, localIds, setProjectTeam } from "../helpers/library-fixture";
import { mcpStatus, signInMcpClient } from "../helpers/mcp-client";
import {
  acceptInvitation,
  expectKeptOut,
  inviteMember,
  memberRow,
  membersRequest,
  openMemberMenu,
  openMembersPage,
  openWorkspacePicker,
  orgRequest,
  readMembership,
} from "../helpers/members";
import { gatewayRequests } from "../helpers/mock-gateway";
import {
  HUBSPOT_API_HOST,
  HUBSPOT_EMAIL,
  connectHubspot,
  openIntegrations,
  readHubspotToken,
  seedHubspotImportAutomation,
} from "../helpers/pipes-fixture";
import { createApiKey, publicApiRequest } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
/** go-svc lists this many API keys and automations in the preview, and counts the rest. */
const LEAVE_PREVIEW_LIMIT = 50;
const PAST_THE_LIMIT = LEAVE_PREVIEW_LIMIT + 2;

/**
 * Adds a person who has a workspace of their own to `workspace`, and returns them as a member of
 * it. With a workspace of their own they land there after leaving, instead of being signed out.
 */
async function joinWorkspace(
  person: EmulatorIdentity,
  workspace: EmulatorIdentity,
  role: OrganizationMembershipRole,
): Promise<EmulatorIdentity> {
  const workosMembershipId = await addEmulatorMembership({
    user: person,
    organization: workspace,
    role,
  });
  return {
    ...person,
    workosMembershipId,
    workosOrganizationId: workspace.workosOrganizationId,
    organizationName: workspace.organizationName,
    organizationSlug: workspace.organizationSlug,
  };
}

/** API keys owned by this person, written straight to the database: the UI would take minutes. */
async function seedApiKeys(organizationId: string, userId: string, count: number) {
  const rows = Array.from({ length: count }, (_, index) => {
    const secret = `hl_e2e_${randomUUID()}`;
    return {
      organizationId,
      createdByUserId: userId,
      name: `E2E seeded key ${String(index).padStart(3, "0")}`,
      keyHash: createHash("sha256").update(secret).digest("hex"),
      keyPrefix: secret.slice(0, 14),
    };
  });
  await db.insert(schema.organizationApiKeys).values(rows);
  return rows.map(({ name }) => name);
}

/**
 * An automation whose tool signs in with an account `workosUserId` connected, the shape go-svc
 * looks for in `tool_config` (each tool keeps the connecting person under `workosUserId`).
 */
async function seedAutomationUsingConnection(
  organizationId: string,
  input: { name: string; workosUserId: string; status?: "active" | "paused" | "archived" },
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId,
      name: input.name,
      instructions: "E2E automation that uses a connected account",
      status: input.status ?? "active",
      toolConfig: { hubspot: { workosUserId: input.workosUserId } },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}

async function readAutomation(automationId: string) {
  const [automation] = await db
    .select({
      status: schema.workspaceAutomations.status,
      toolConfig: schema.workspaceAutomations.toolConfig,
    })
    .from(schema.workspaceAutomations)
    .where(eq(schema.workspaceAutomations.id, automationId))
    .limit(1);
  return automation;
}

/** A finished run that imported the one email. */
const IMPORTED = {
  status: "succeeded",
  error: null,
  output: { importHubspotContent: { imported: 1, skipped: 0, failed: 0 } },
};

/** The token the app sends HubSpot for this person, who must have connected it. */
async function connectedHubspotToken(identity: EmulatorIdentity) {
  const token = await readHubspotToken(identity);
  if (!token.active) {
    throw new Error(`HubSpot is not connected for ${identity.email}: ${token.error}`);
  }
  return token.accessToken.accessToken;
}

/** How many times the email's content was read with this token. Only an import reads it. */
async function emailReads(token: string) {
  const requests = await gatewayRequests(HUBSPOT_API_HOST, token);
  return requests.filter(
    ({ path, status }) => path === `/marketing/v3/emails/${HUBSPOT_EMAIL.id}` && status === 200,
  ).length;
}

/** What an automation last imported of the email. */
async function readHubspotImport(automationId: string) {
  const states = schema.hubspotContentSyncStates;
  const [state] = await db
    .select({
      projectId: states.projectId,
      sourcePath: states.sourcePath,
      lastImportedAt: states.lastImportedAt,
    })
    .from(states)
    .where(and(eq(states.automationId, automationId), eq(states.sourceId, HUBSPOT_EMAIL.id)));
  return state;
}

async function openLeaveDialog(page: Page, member: EmulatorIdentity) {
  const menu = await openMemberMenu(page, member.email);
  await menu
    .getByRole("menuitem", { name: uiText(membersPageContentMessages.leaveWorkspaceMenu) })
    .click();
  const dialog = page.getByRole("dialog", {
    name: uiText(leaveWorkspaceDialogMessages.title, { name: member.organizationName }),
  });
  await dialog.waitFor({ state: "visible", timeout: 30_000 });
  // The preview has loaded once the checking line is gone.
  await dialog
    .getByText(uiText(leaveWorkspaceDialogMessages.checking))
    .waitFor({ state: "hidden", timeout: 30_000 });
  return dialog;
}

/** A link to this workspace on the workspace picker. */
function workspaceLink(page: Page, slug: string) {
  return page.locator(`a[href^="/auth/select-organization/${slug}?"]`);
}

async function projectStatus(authorization: string, member: EmulatorIdentity, projectId: string) {
  return (await orgRequest(authorization, member.organizationSlug, "GET", `/projects/${projectId}`))
    .status;
}

describe("a person leaving a workspace", () => {
  useE2eBrowser();

  // The last admin's blocked leave is in members.e2e.ts ("keeps the last admin from leaving...").

  // @journey people.leave.warned
  it(
    "is shown their API keys and the automations that use their accounts, counted past the list's end",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const person = await provisionWorkspaceIdentity();
      const member = await joinWorkspace(person, admin, "translator");
      const { organizationId, userId } = await localIds(member);

      await seedApiKeys(organizationId, userId, PAST_THE_LIMIT);
      for (let index = 0; index < PAST_THE_LIMIT; index += 1) {
        await seedAutomationUsingConnection(organizationId, {
          name: `E2E automation ${String(index).padStart(3, "0")}`,
          workosUserId: member.workosUserId,
        });
      }
      // Neither of these is the member's to lose: archived, or someone else's account.
      const archivedName = `E2E archived automation ${randomUUID().slice(0, 8)}`;
      await seedAutomationUsingConnection(organizationId, {
        name: archivedName,
        workosUserId: member.workosUserId,
        status: "archived",
      });
      const adminsName = `E2E admin's automation ${randomUUID().slice(0, 8)}`;
      await seedAutomationUsingConnection(organizationId, {
        name: adminsName,
        workosUserId: admin.workosUserId,
      });

      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        await openWorkspacePicker(memberPage, person);
        const authorization = await openMembersPage(memberPage, member);

        const preview = await membersRequest(
          authorization,
          member.organizationSlug,
          "GET",
          "/leave",
        );
        expect(preview).toMatchObject({
          status: 200,
          body: {
            blockedReason: null,
            apiKeyTotal: PAST_THE_LIMIT,
            automationTotal: PAST_THE_LIMIT,
          },
        });
        const body = preview.body as {
          apiKeys: { name: string }[];
          automations: { name: string }[];
        };
        expect(body.apiKeys).toHaveLength(LEAVE_PREVIEW_LIMIT);
        expect(body.automations).toHaveLength(LEAVE_PREVIEW_LIMIT);
        const automationNames = body.automations.map(({ name }) => name);
        expect(automationNames).not.toContain(archivedName);
        expect(automationNames).not.toContain(adminsName);

        // The dialog shows the same lists, each with the count of what it leaves out.
        const dialog = await openLeaveDialog(memberPage, member);
        await dialog
          .getByText(uiText(leaveWorkspaceDialogMessages.apiKeys, { count: PAST_THE_LIMIT }))
          .waitFor({ state: "visible" });
        await dialog
          .getByText(uiText(leaveWorkspaceDialogMessages.automations, { count: PAST_THE_LIMIT }))
          .waitFor({ state: "visible" });
        expect(
          await dialog
            .getByText(
              uiText(leaveWorkspaceDialogMessages.moreItems, {
                count: PAST_THE_LIMIT - LEAVE_PREVIEW_LIMIT,
              }),
              { exact: true },
            )
            .count(),
        ).toBe(2);
        expect(await dialog.getByText(archivedName).count()).toBe(0);
        expect(await dialog.getByText(adminsName).count()).toBe(0);

        // Cancel leaves everything as it was.
        await dialog
          .getByRole("button", { name: uiText(leaveWorkspaceDialogMessages.cancel) })
          .click();
        await dialog.waitFor({ state: "hidden" });
        expect(await readMembership(admin.organizationSlug, member.email)).toMatchObject({
          role: "translator",
          accepted: true,
        });
        expect(await readActiveApiKeyNames(organizationId, userId)).toHaveLength(PAST_THE_LIMIT);
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.leave
  it(
    "loses their page, API key, MCP session, grants and teams, pauses the automations that use their account, and a new invitation brings nothing back",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const project = await provisionNativeProjectFixture(admin, "Leave E2E", {
        targetLocales: ["fr-FR", "de-DE"],
      });
      const { organizationId, projectId } = project;
      const otherTeamId = await createTeam(
        organizationId,
        `E2E Other Team ${randomUUID().slice(0, 8)}`,
      );
      await setProjectTeam(projectId, otherTeamId);

      // A person with a workspace of their own, who joins the admin's as a translator, is in its
      // default team, and reaches the project only through a French grant.
      const person = await provisionWorkspaceIdentity();
      const member = await joinWorkspace(person, admin, "translator");
      const { userId } = await localIds(member);
      await ensureDefaultWorkspaceTeamMembership({ organizationId, userId });
      await shareProjectWithPerson(adminAuthorization, admin.organizationSlug, {
        projectId,
        workosUserId: member.workosUserId,
        locales: ["fr-FR"],
      });
      const automationName = `E2E leaver's automation ${randomUUID().slice(0, 8)}`;
      const automationId = await seedAutomationUsingConnection(organizationId, {
        name: automationName,
        workosUserId: member.workosUserId,
      });

      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        const { tokens, refresh } = await signInMcpClient(memberPage, member);
        const { keyName, secret } = await createApiKey(memberPage, member);
        const memberAuthorization = await openMembersPage(memberPage, member);

        // Everything works before leaving, so leaving is what ends it.
        expect(await projectStatus(memberAuthorization, member, projectId)).toBe(200);
        expect((await publicApiRequest(secret, "/v1/me")).status).toBe(200);
        expect(await mcpStatus(tokens.accessToken)).toBe(200);
        expect(await readPersonalGrants(organizationId, userId)).toEqual({
          [projectId]: ["fr-FR"],
        });
        expect(await readActiveApiKeyNames(organizationId, userId)).toEqual([keyName]);
        expect(await countMcpSessions(organizationId, userId)).toBe(1);
        expect(await countTeamMemberships(organizationId, userId)).toBeGreaterThan(0);

        // The dialog names the key and the automation before they leave.
        const dialog = await openLeaveDialog(memberPage, member);
        await dialog
          .getByText(uiText(leaveWorkspaceDialogMessages.apiKeys, { count: 1 }))
          .waitFor({ state: "visible" });
        await dialog.getByText(keyName).waitFor({ state: "visible" });
        await dialog
          .getByText(uiText(leaveWorkspaceDialogMessages.automations, { count: 1 }))
          .waitFor({ state: "visible" });
        await dialog.getByText(automationName).waitFor({ state: "visible" });
        expect(await dialog.getByText(uiText(leaveWorkspaceDialogMessages.lastAdmin)).count()).toBe(
          0,
        );

        await dialog
          .getByRole("button", { name: uiText(leaveWorkspaceDialogMessages.leave) })
          .click();
        // Leaving signs them out. The app asks WorkOS to return to `/dashboard`, a relative
        // address the emulator refuses, so the browser stops on its logout page. Sign in again
        // there: with one workspace left, they land in their own.
        const ownWorkspace = (url: URL) =>
          url.pathname.includes(`/org/${person.organizationSlug}/`);
        await memberPage.waitForURL(
          (url) => ownWorkspace(url) || url.pathname === "/user_management/sessions/logout",
          { timeout: 60_000 },
        );
        if (!ownWorkspace(new URL(memberPage.url()))) {
          await completeEmulatorLogin(memberPage, person.email);
        }
        await memberPage.waitForURL(ownWorkspace, { timeout: 60_000 });

        // What they held is gone from the database, not only hidden.
        expect(await readMembership(admin.organizationSlug, member.email)).toBeUndefined();
        expect(await readPersonalGrants(organizationId, userId)).toEqual({});
        expect(await readActiveApiKeyNames(organizationId, userId)).toEqual([]);
        expect(await countMcpSessions(organizationId, userId)).toBe(0);
        expect(await countTeamMemberships(organizationId, userId)).toBe(0);

        // The automation using their account is paused, so it does not fail on its next run. It
        // still names them until an admin reconnects the tool and resumes it (HL-1423).
        expect(await readAutomation(automationId)).toEqual({
          status: "paused",
          toolConfig: { hubspot: { workosUserId: member.workosUserId } },
        });

        // Each way in is refused.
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
        // Leaving twice is refused as for anyone outside the workspace.
        expect(REFUSED_STATUSES).toContain(
          (await membersRequest(memberAuthorization, member.organizationSlug, "POST", "/leave"))
            .status,
        );
        await expectKeptOut(memberPage, admin.organizationSlug);

        // The workspace is gone from their picker; their own is still there.
        await memberPage.goto(e2eUrl("/auth/select-organization"), {
          waitUntil: "domcontentloaded",
        });
        await memberPage
          .getByTestId("page-select-organization")
          .waitFor({ state: "visible", timeout: 30_000 });
        await workspaceLink(memberPage, person.organizationSlug).waitFor({ state: "visible" });
        expect(await workspaceLink(memberPage, admin.organizationSlug).count()).toBe(0);

        // The admin no longer sees them on the Members page.
        await openMembersPage(page, admin);
        await memberRow(page, member.email).waitFor({ state: "hidden", timeout: 30_000 });

        // Invited again and accepted: a member once more, with none of the old access.
        await inviteMember(page, { email: member.email, role: "translator" });
        await openWorkspacePicker(memberPage, person);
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

  it.todo(
    // The e2e stack has no Bitbucket stand-in, so an organization-owned connection cannot be set up
    // or synced here. Needs a Bitbucket mock (like HL-1255 for GitLab).
    "asks for a reconnect when the person who set up an organization-owned connection leaves, and syncs again once another admin reconnects",
  );

  // @journey people.leave.automation
  it(
    "runs an automation paused by a member leaving once an admin reconnects its tool and resumes it",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Resume E2E", {
        sourceLocale: HUBSPOT_EMAIL.locale,
      });
      const { organizationId, projectId } = project;
      const person = await provisionWorkspaceIdentity();
      const member = await joinWorkspace(person, admin, "localization_manager");
      const { userId } = await localIds(member);

      const memberBrowser = await openSecondBrowser(page);
      try {
        const memberPage = memberBrowser.page;
        await loginAsIdentity(memberPage, member);
        await openIntegrations(memberPage, member);
        await connectHubspot(memberPage);
        const memberToken = await connectedHubspotToken(member);
        const automationId = await seedHubspotImportAutomation({
          organizationId,
          projectId,
          name: `E2E HubSpot import ${randomUUID().slice(0, 8)}`,
          person: { userId, workosUserId: member.workosUserId },
        });

        // While they are a member, it reads HubSpot with their account.
        const runNow = formButton(page, uiText(automationDetailPageContentMessages.runNow));
        await openAutomation(page, admin.organizationSlug, automationId);
        await runNow.click();
        expect(await waitForAutomationRuns(automationId, 1)).toMatchObject(IMPORTED);
        const memberReads = await emailReads(memberToken);
        expect(memberReads).toBeGreaterThan(0);
        const firstImport = await readHubspotImport(automationId);
        expect(firstImport).toMatchObject({ projectId, sourcePath: HUBSPOT_EMAIL.sourcePath });

        const memberAuthorization = await openMembersPage(memberPage, member);
        expect(
          await membersRequest(memberAuthorization, admin.organizationSlug, "POST", "/leave"),
        ).toMatchObject({ status: 204 });
        expect(await readAutomation(automationId)).toMatchObject({
          status: "paused",
          toolConfig: { hubspot: { workosUserId: member.workosUserId } },
        });

        // The admin has no HubSpot account connected yet, so resuming is refused and says why.
        await openAutomation(page, admin.organizationSlug, automationId);
        await switchAndSaveAutomation(page, true);
        await page
          .locator('[data-slot="field-error"]')
          .getByText(
            mapWorkspaceAutomationApiErrorToFieldErrors("hubspot_not_connected").hubspot!,
            { exact: true },
          )
          .waitFor({ state: "visible", timeout: 30_000 });
        expect(await readAutomation(automationId)).toMatchObject({
          status: "paused",
          toolConfig: { hubspot: { workosUserId: member.workosUserId } },
        });

        // With their own account connected, the automation is active again and uses that one.
        await openIntegrations(page, admin);
        await connectHubspot(page);
        const adminToken = await connectedHubspotToken(admin);
        await setAutomationActive(page, admin.organizationSlug, automationId, true);
        expect(await readAutomation(automationId)).toMatchObject({
          status: "active",
          toolConfig: {
            hubspot: { workosUserId: admin.workosUserId, emailIds: [HUBSPOT_EMAIL.id] },
          },
        });

        await openAutomation(page, admin.organizationSlug, automationId);
        await runNow.click();
        expect(await waitForAutomationRuns(automationId, 2)).toMatchObject(IMPORTED);
        expect(await emailReads(adminToken)).toBeGreaterThan(0);
        // Nothing more was read with the account of the person who left.
        expect(await emailReads(memberToken)).toBe(memberReads);
        const secondImport = await readHubspotImport(automationId);
        expect(secondImport!.lastImportedAt!.getTime()).toBeGreaterThan(
          firstImport!.lastImportedAt!.getTime(),
        );
      } finally {
        await memberBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
