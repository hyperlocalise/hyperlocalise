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

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { workspaceSettingsFormMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/workspace-settings-form.messages";
import { organizationSwitcherMessages } from "@/components/app-shell/organization-switcher.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath, organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { createEmulatorWorkosClient } from "../helpers/emulator-client";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { localIds } from "../helpers/library-fixture";
import { listMcpProjects, signInMcpClient } from "../helpers/mcp-client";
import { memberRow, openMembersPage, orgRequest } from "../helpers/members";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { emulatorAccessToken } from "../helpers/session-cookie";
import { uiText } from "../helpers/ui-text";
import {
  editFieldButton,
  openGeneralSettings,
  patchWorkspace,
  readWorkosName,
  readWorkspace,
  saveWorkspaceField,
} from "../helpers/workspace-settings";

/** go-svc writes this message, so there is none to import. */
const SLUG_TAKEN = "Workspace slug already exists";

const uniqueSlug = () => `e2e-renamed-${randomUUID().slice(0, 8)}`;

/** The workspace menu at the top of the sidebar, which is named after the workspace. */
function workspaceMenu(page: Page, name: string) {
  return page
    .getByRole("button", { name: uiText(organizationSwitcherMessages.openMenu, { name }) })
    .first();
}

async function listApiKeyProjects(secret: string) {
  const { projects } = await publicApiJson<{ projects: Array<{ id: string }> }>(
    secret,
    "/v1/projects",
  );
  return projects.map(({ id }) => id);
}

/** What the workspace is called now, in the database and in WorkOS. */
async function readIdentity(identity: EmulatorIdentity) {
  return { ...(await readWorkspace(identity)), workosName: await readWorkosName(identity) };
}

function unchanged(identity: EmulatorIdentity) {
  return {
    name: identity.organizationName,
    slug: identity.organizationSlug,
    workosName: identity.organizationName,
  };
}

describe("workspace name and slug", () => {
  useE2eBrowser();

  // @journey people.rename
  it("renames the workspace in the sidebar, the database and WorkOS", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const name = `Renamed Co ${randomUUID().slice(0, 8)}`;

    await openGeneralSettings(page, admin.organizationSlug);
    await workspaceMenu(page, admin.organizationName).waitFor({ state: "visible" });
    await saveWorkspaceField(page, "name", name);
    await workspaceMenu(page, name).waitFor({ state: "visible", timeout: 30_000 });
    // Still on General, where the form is.
    await page.getByTestId("page-settings-general").waitFor({ state: "visible" });
    expect(new URL(page.url()).pathname).toMatch(
      new RegExp(`/org/${admin.organizationSlug}/settings$`),
    );

    await page.reload({ waitUntil: "domcontentloaded" });
    await workspaceMenu(page, name).waitFor({ state: "visible", timeout: 30_000 });
    expect(await readIdentity(admin)).toEqual({
      name,
      slug: admin.organizationSlug,
      workosName: name,
    });
  }, 180_000);

  // @journey people.rename.slug
  it("moves the app to a new slug, and keeps members, API keys and MCP sessions working", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(admin, "Slug change E2E");
    const developer = await provisionWorkspaceMember(admin, "developer");
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: project.organizationId,
      userId: (await localIds(developer)).userId,
    });

    const developerBrowser = await openSecondBrowser(page);
    try {
      const { tokens, refresh } = await signInMcpClient(developerBrowser.page, developer);
      // Signing in for MCP signed the browser in too.
      const { secret } = await createApiKey(developerBrowser.page, developer);
      expect(await listMcpProjects(tokens.accessToken)).toEqual([project.projectId]);
      expect(await listApiKeyProjects(secret)).toEqual([project.projectId]);

      const slug = uniqueSlug();
      await openGeneralSettings(page, admin.organizationSlug);
      await saveWorkspaceField(page, "slug", slug);
      await page.waitForURL((url) => url.pathname.endsWith(`/org/${slug}/settings`), {
        timeout: 30_000,
      });
      expect(await readWorkspace(admin)).toEqual({ name: admin.organizationName, slug });
      admin.organizationSlug = slug;
      developer.organizationSlug = slug;

      await openPage(page, organizationProjectsPath(slug), "page-projects");
      await page
        .getByText(project.projectName, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
      await openMembersPage(page, admin);
      await memberRow(page, developer.email).waitFor({ state: "visible", timeout: 30_000 });
      await openGeneralSettings(page, slug);
      await page
        .getByTestId("page-settings-general")
        .getByText(slug, { exact: true })
        .waitFor({ state: "visible" });

      // Made before the change, and used after it with no new sign-in.
      expect(await listApiKeyProjects(secret)).toEqual([project.projectId]);
      expect(await listMcpProjects(tokens.accessToken)).toEqual([project.projectId]);
      const refreshed = await refresh(tokens.refreshToken);
      expect(await listMcpProjects(refreshed.accessToken)).toEqual([project.projectId]);

      // The other member can open the new address with the session they had.
      await openPage(developerBrowser.page, organizationProjectsPath(slug), "page-projects");
      await developerBrowser.page
        .getByText(project.projectName, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
    } finally {
      await developerBrowser.close();
    }
  }, 300_000);

  // @journey people.rename.links
  it("stops old links after a slug change, and opens the workspace picker instead", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(admin, "Old links E2E");
    const developer = await provisionWorkspaceMember(admin, "developer");
    const oldSlug = admin.organizationSlug;
    const slug = uniqueSlug();
    const oldPaths = [
      organizationPath(oldSlug, "/dashboard"),
      organizationPath(oldSlug, `/projects/${project.projectId}`),
      `/auth/select-organization/${oldSlug}`,
    ];

    const developerBrowser = await openSecondBrowser(page);
    try {
      // Their browser remembers the workspace by its old slug.
      await loginAsIdentity(developerBrowser.page, developer);
      await developerBrowser.page.goto(e2eUrl(`/auth/select-organization/${oldSlug}`), {
        waitUntil: "domcontentloaded",
      });
      await developerBrowser.page.waitForURL((url) => url.pathname.includes(`/org/${oldSlug}/`), {
        timeout: 60_000,
      });

      await openGeneralSettings(page, oldSlug);
      await saveWorkspaceField(page, "slug", slug);
      await page.waitForURL((url) => url.pathname.endsWith(`/org/${slug}/settings`), {
        timeout: 30_000,
      });
      // The person who changed it stays on General.
      await waitForSettledPage(page);
      expect(new URL(page.url()).pathname).toMatch(new RegExp(`/org/${slug}/settings$`));

      for (const visitor of [page, developerBrowser.page]) {
        for (const path of oldPaths) {
          await visitor.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
          await visitor.waitForURL((url) => url.pathname === "/auth/select-organization", {
            timeout: 30_000,
          });
          // The picker offers the workspace at its new address only.
          await visitor
            .locator(`a[href^="/auth/select-organization/${slug}?"]`)
            .waitFor({ state: "visible", timeout: 30_000 });
          expect(await visitor.locator(`a[href*="${oldSlug}"]`).count(), path).toBe(0);
        }
        // No link: the app finds their workspace, whatever slug the browser remembers.
        await visitor.goto(e2eUrl("/dashboard"), { waitUntil: "domcontentloaded" });
        await visitor.waitForURL((url) => url.pathname.endsWith(`/org/${slug}/dashboard`), {
          timeout: 60_000,
        });
      }

      // The API does not know the old slug either. This is sent to the old address.
      expect(await patchWorkspace(admin, { name: "Old Address Co" })).toMatchObject({
        status: 403,
        body: { error: "organization_access_denied" },
      });
      expect(await readWorkspace(admin)).toEqual({ name: admin.organizationName, slug });
    } finally {
      await developerBrowser.close();
    }
  }, 300_000);

  // @journey people.rename.refused
  it("refuses a slug that another workspace has, also when two save it at once", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const other = await provisionWorkspaceIdentity();
    const admin = await loginAsAdmin(page);

    await openGeneralSettings(page, admin.organizationSlug);
    await saveWorkspaceField(page, "slug", other.organizationSlug);
    await page.getByText(SLUG_TAKEN).waitFor({ state: "visible", timeout: 30_000 });
    expect(await readIdentity(admin)).toEqual(unchanged(admin));
    expect(await readIdentity(other)).toEqual(unchanged(other));

    // go-svc needs the other admin's local rows, which their first sign-in creates.
    const otherBrowser = await openSecondBrowser(page);
    try {
      await loginAsIdentity(otherBrowser.page, other);
    } finally {
      await otherBrowser.close();
    }
    const slug = uniqueSlug();
    const workspaces = [admin, other];
    const answers = await Promise.all(
      workspaces.map((workspace) => patchWorkspace(workspace, { slug })),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(answers.find(({ status }) => status === 409)?.body).toMatchObject({
      error: "workspace_slug_conflict",
    });
    const winner = workspaces[answers.findIndex(({ status }) => status === 200)];
    const owners = await db
      .select({ workosOrganizationId: schema.organizations.workosOrganizationId })
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, slug));
    expect(owners).toEqual([{ workosOrganizationId: winner?.workosOrganizationId }]);
    const loser = workspaces.find((workspace) => workspace !== winner);
    expect((await readWorkspace(loser!))?.slug).toBe(loser?.organizationSlug);
  }, 180_000);

  // @journey people.rename.refused
  it("refuses a slug with a wrong format and a name with a reserved word, and says why", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);

    for (const { field, value, reason } of [
      { field: "slug", value: "two--hyphens", reason: workspaceSettingsFormMessages.slugInvalid },
      { field: "slug", value: "acme-demo", reason: workspaceSettingsFormMessages.slugInvalid },
      { field: "name", value: "Acme Test", reason: workspaceSettingsFormMessages.nameInvalid },
    ] as const) {
      // A fresh page, so no message is left from the last case.
      await openGeneralSettings(page, admin.organizationSlug);
      await saveWorkspaceField(page, field, value);
      await page.getByText(uiText(reason)).waitFor({ state: "visible", timeout: 30_000 });
      expect(await patchWorkspace(admin, { [field]: value }), value).toMatchObject({
        status: 400,
        body: {
          error: "invalid_workspace_payload",
          details: { issues: [{ path: [field] }] },
        },
      });
      expect(await readIdentity(admin), value).toEqual(unchanged(admin));
    }
  }, 180_000);

  // @journey people.rename.refused
  it("saves nothing when WorkOS does not take the new name", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const owner = await loginAsAdmin(page);
    // go-svc remembers a membership for 30 seconds from this person's first request, so it still
    // knows them after the workspace is gone from WorkOS.
    const admin = await provisionWorkspaceMember(owner, "admin");
    const authorization = `Bearer ${await emulatorAccessToken(admin)}`;
    const request = (method: "GET" | "PATCH", body?: unknown) =>
      orgRequest(authorization, admin.organizationSlug, method, "/workspace", body);
    expect((await request("GET")).status).toBe(200);

    // The stack shares one emulator, so it cannot be stopped. Without the workspace, it refuses
    // the rename, and go-svc treats every failed call the same.
    await createEmulatorWorkosClient().organizations.deleteOrganization(admin.workosOrganizationId);
    expect(await request("PATCH", { name: "Lost Co", slug: uniqueSlug() })).toMatchObject({
      status: 500,
      body: { error: "workspace_identity_unavailable" },
    });
    expect(await readWorkspace(admin)).toEqual({
      name: owner.organizationName,
      slug: owner.organizationSlug,
    });
  }, 120_000);

  // @journey people.rename.refused
  it.each(["localization_manager", "member"] as const)(
    "does not let a %s rename or archive the workspace, in the app or the API",
    async (role) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const member = await provisionWorkspaceMember(admin, role);
      await page.context().clearCookies();
      await loginAsIdentity(page, member);

      await openGeneralSettings(page, member.organizationSlug);
      await page
        .getByTestId("page-settings-general")
        .getByText(admin.organizationSlug, { exact: true })
        .waitFor({ state: "visible" });
      await waitForSettledPage(page);
      expect(await editFieldButton(page, "name").count()).toBe(0);
      expect(await editFieldButton(page, "slug").count()).toBe(0);

      for (const body of [{ name: "Refused Co" }, { slug: uniqueSlug() }]) {
        expect(await patchWorkspace(member, body)).toMatchObject({
          status: 403,
          body: { error: "forbidden" },
        });
      }
      const authorization = `Bearer ${await emulatorAccessToken(member)}`;
      expect(
        await orgRequest(authorization, member.organizationSlug, "DELETE", "/workspace"),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(await readIdentity(admin)).toEqual(unchanged(admin));
      const [workspace] = await db
        .select({ lifecycleStatus: schema.organizations.lifecycleStatus })
        .from(schema.organizations)
        .where(eq(schema.organizations.workosOrganizationId, admin.workosOrganizationId));
      expect(workspace?.lifecycleStatus).toBe("active");
    },
    180_000,
  );
});
