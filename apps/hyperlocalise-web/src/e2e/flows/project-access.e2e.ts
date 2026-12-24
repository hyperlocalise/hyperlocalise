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

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  REFUSED_STATUSES,
  readPersonalGrants,
  shareProjectWithPerson,
} from "../helpers/access-fixture";
import {
  SAVED,
  editorRow,
  openContentEditorWithAuth,
  provisionEditorFixture,
  readTranslations,
  seedTaskForFile,
  type SeededFile,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, localIds, setProjectTeam } from "../helpers/library-fixture";
import { listMcpProjects, signInMcpClient } from "../helpers/mcp-client";
import { openMembersPage, orgRequest } from "../helpers/members";
import { createApiKey, publicApiJson, publicApiRequest } from "../helpers/public-api";

const TEST_TIMEOUT_MS = 300_000;
const SOURCE_TEXT = "Welcome home";

/** A member of the admin's workspace in the default team only, signed in on the page. */
async function signInDefaultTeamMember(
  page: Page,
  admin: EmulatorIdentity,
  role: "translator" | "developer",
) {
  const member = await provisionWorkspaceMember(admin, role);
  const { organizationId, userId } = await localIds(member);
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId });
  await page.context().clearCookies();
  await loginAsIdentity(page, member);
  return { member, userId };
}

/** Saves a translation of the file's one string through go-svc, as the editor does. */
async function saveTranslation(
  editor: { base: string; headers: Record<string, string> },
  file: SeededFile,
  targetLocale: string,
  text: string,
) {
  const response = await fetch(`${editor.base}/files/detail/cat/translations`, {
    method: "POST",
    headers: { ...editor.headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      sourcePath: file.sourcePath,
      targetLocale,
      externalStringId: file.keyIds["home.title"],
      text,
    }),
  });
  const body = await response.text();
  return { status: response.status, body: body ? (JSON.parse(body) as { error?: string }) : {} };
}

describe("project access", () => {
  useE2eBrowser();

  // @journey people.share.language
  it(
    "opens a project shared for French to French only, in the app and the public API, and closes it when the share is revoked",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminAuthorization = await openMembersPage(page, admin);
      const { project, file } = await provisionEditorFixture(
        admin,
        [{ key: "home.title", sourceText: SOURCE_TEXT }],
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      // Owned by a team the translator is not in, so the share is their only way in.
      const ownerTeamId = await createTeam(
        project.organizationId,
        `E2E Owner Team ${randomUUID().slice(0, 8)}`,
      );
      await setProjectTeam(project.projectId, ownerTeamId);

      const { member: translator, userId } = await signInDefaultTeamMember(
        page,
        admin,
        "translator",
      );
      const projectPath = `/projects/${project.projectId}`;
      const before = await openMembersPage(page, translator);
      expect(REFUSED_STATUSES).toContain(
        (await orgRequest(before, admin.organizationSlug, "GET", projectPath)).status,
      );

      const grantId = await shareProjectWithPerson(adminAuthorization, admin.organizationSlug, {
        projectId: project.projectId,
        workosUserId: translator.workosUserId,
        locales: ["fr-FR"],
      });
      expect(await readPersonalGrants(project.organizationId, userId)).toEqual({
        [project.projectId]: ["fr-FR"],
      });

      // The public API honours the share too, with the translator's own key: the project and
      // its French open, and German stays closed.
      const { secret } = await createApiKey(page, translator);
      const apiProjectPath = `/v1/projects/${project.projectId}`;
      const { projects: sharedProjects } = await publicApiJson<{ projects: Array<{ id: string }> }>(
        secret,
        "/v1/projects",
      );
      expect(sharedProjects.map(({ id }) => id)).toContain(project.projectId);
      const { locales } = await publicApiJson<{ locales: Array<{ locale: string }> }>(
        secret,
        `${apiProjectPath}/locales`,
      );
      expect(locales.map(({ locale }) => locale)).toEqual(["fr-FR"]);
      const apiTranslationPath = (locale: string) =>
        `${apiProjectPath}/strings/${file.keyIds["home.title"]}/translations/${locale}`;
      const putApiTranslation = (locale: string, text: string) =>
        publicApiRequest(secret, apiTranslationPath(locale), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, status: "draft" }),
        });
      // A translator changes only strings an open task of theirs covers.
      await seedTaskForFile(project, userId, file, ["fr-FR"]);
      expect((await putApiTranslation("fr-FR", "Bienvenue")).status).toBe(200);
      const germanByApi = await putApiTranslation("de-DE", "Willkommen");
      expect(germanByApi.status).toBe(403);
      expect(await germanByApi.json()).toMatchObject({ error: "locale_forbidden" });

      // The editor opens the project in French and shows its string.
      const editor = await openContentEditorWithAuth(page, project, file.sourcePath);
      await editorRow(page, SOURCE_TEXT).waitFor({ state: "visible", timeout: 30_000 });
      expect((await orgRequest(before, admin.organizationSlug, "GET", projectPath)).status).toBe(
        200,
      );

      // French saves.
      const french = await saveTranslation(editor, file, "fr-FR", "Bienvenue à la maison");
      expect(french.status, JSON.stringify(french.body)).toBeLessThan(300);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId, "fr-FR"))["home.title"]).toMatchObject({
          text: "Bienvenue à la maison",
        });
      }, SAVED);

      // German, which the share does not cover, is refused and nothing is saved.
      expect(await saveTranslation(editor, file, "de-DE", "Willkommen zu Hause")).toMatchObject({
        status: 403,
        body: { error: "forbidden" },
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual({});

      // Revoking the share closes the project, in the editor and the project routes alike.
      expect(
        (
          await orgRequest(
            adminAuthorization,
            admin.organizationSlug,
            "DELETE",
            `${projectPath}/access-grants/${grantId}`,
          )
        ).status,
      ).toBe(204);
      expect(await readPersonalGrants(project.organizationId, userId)).toEqual({});
      expect(REFUSED_STATUSES).toContain(
        (await saveTranslation(editor, file, "fr-FR", "Plus maintenant")).status,
      );
      expect((await readTranslations(project.projectId, "fr-FR"))["home.title"]).toMatchObject({
        text: "Bienvenue à la maison",
      });
      expect(REFUSED_STATUSES).toContain(
        (await orgRequest(before, admin.organizationSlug, "GET", projectPath)).status,
      );
      expect((await publicApiRequest(secret, apiProjectPath)).status).toBe(404);
      expect(REFUSED_STATUSES).toContain(
        (await putApiTranslation("fr-FR", "Plus maintenant")).status,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teamonly
  it(
    "shows a person only their own teams' projects, in the app, the public API and MCP",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const ownProject = await provisionNativeProjectFixture(admin, "Own team E2E");
      const otherProject = await provisionNativeProjectFixture(admin, "Other team E2E");
      const otherTeamId = await createTeam(
        ownProject.organizationId,
        `E2E Other Team ${randomUUID().slice(0, 8)}`,
      );
      await setProjectTeam(otherProject.projectId, otherTeamId);

      const { member } = await signInDefaultTeamMember(page, admin, "translator");

      // In the app: the Projects page and the go-svc list behind it.
      await openPage(page, organizationPath(admin.organizationSlug, "/projects"), "page-projects");
      await page
        .getByText(ownProject.projectName)
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
      await waitForSettledPage(page);
      expect(await page.getByText(otherProject.projectName).count()).toBe(0);

      const authorization = await openMembersPage(page, member);
      const { body } = await orgRequest(authorization, admin.organizationSlug, "GET", "/projects");
      const appProjectIds = (body.projects as Array<{ id: string }>).map(({ id }) => id);
      expect(appProjectIds).toContain(ownProject.projectId);
      expect(appProjectIds).not.toContain(otherProject.projectId);
      expect(REFUSED_STATUSES).toContain(
        (
          await orgRequest(
            authorization,
            admin.organizationSlug,
            "GET",
            `/projects/${otherProject.projectId}`,
          )
        ).status,
      );

      // Through the public API, with the member's own key.
      const { secret } = await createApiKey(page, member);
      const { projects } = await publicApiJson<{ projects: Array<{ id: string }> }>(
        secret,
        "/v1/projects",
      );
      expect(projects.map(({ id }) => id)).toEqual([ownProject.projectId]);
      const otherPath = `/v1/projects/${otherProject.projectId}`;
      for (const path of [otherPath, `${otherPath}/strings`]) {
        expect((await publicApiRequest(secret, path)).status, path).toBe(404);
      }

      // Through MCP. Signing in needs a signed-out browser.
      await page.context().clearCookies();
      const { tokens } = await signInMcpClient(page, member);
      expect(await listMcpProjects(tokens.accessToken)).toEqual([ownProject.projectId]);
    },
    TEST_TIMEOUT_MS,
  );
});
