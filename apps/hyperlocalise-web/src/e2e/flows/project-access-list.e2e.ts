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

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectAccessPathMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/project-access-path.messages";
import { projectPeoplePanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-people-panel.messages";
import { memberProjectAccessSheetMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/member-project-access-sheet.messages";
import { membersPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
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
  openSecondBrowser,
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
import { createTeam, localIds, moveToTeam, setProjectTeam } from "../helpers/library-fixture";
import { signInMcpClient } from "../helpers/mcp-client";
import { memberRow, openMembersPage, orgRequest } from "../helpers/members";
import { createApiKey, publicApiJson, publicApiRequest } from "../helpers/public-api";
import { languageNameText, languageOptionText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const SOURCE_TEXT = "Welcome home";
const STRING_KEY = "home.title";
const TARGET_LOCALES = ["de-DE", "fr-FR"];
const MCP_URL = e2eUrl("/mcp");

type AccessPath = {
  kind: "workspace_role" | "owning_team" | "direct_grant" | "team_grant";
  teamId?: string;
  teamName?: string;
  role?: string;
  locales: string[];
};

type AccessPerson = {
  workosUserId: string;
  email: string;
  workspaceRole: string;
  access: AccessPath[];
};

/**
 * A project of its own team, with French and German, and one person for each way in: the admin
 * by role, a translator in the owning team who also has German shared with them, a translator
 * with French shared with them, and a reviewer whose team has German shared with it. Someone in
 * the default team with no share is there too, and reaches nothing.
 */
async function provisionAccessProject(page: Page) {
  const admin = await loginAsAdmin(page);
  const adminAuthorization = await openMembersPage(page, admin);
  const { project, file } = await provisionEditorFixture(
    admin,
    [{ key: STRING_KEY, sourceText: SOURCE_TEXT }],
    { targetLocales: TARGET_LOCALES },
  );
  const suffix = randomUUID().slice(0, 8);
  const owningTeamName = `E2E Owning Team ${suffix}`;
  const owningTeamId = await createTeam(project.organizationId, owningTeamName);
  await setProjectTeam(project.projectId, owningTeamId);
  const reviewTeamName = `E2E Review Team ${suffix}`;
  const reviewTeamId = await createTeam(project.organizationId, reviewTeamName);

  const teamTranslator = await provisionWorkspaceMember(admin, "translator");
  await moveToTeam((await localIds(teamTranslator)).userId, owningTeamId);
  await shareProjectWithPerson(adminAuthorization, admin.organizationSlug, {
    projectId: project.projectId,
    workosUserId: teamTranslator.workosUserId,
    locales: ["de-DE"],
  });

  const sharedTranslator = await provisionWorkspaceMember(admin, "translator");
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: (await localIds(sharedTranslator)).userId,
  });
  await shareProjectWithPerson(adminAuthorization, admin.organizationSlug, {
    projectId: project.projectId,
    workosUserId: sharedTranslator.workosUserId,
    locales: ["fr-FR"],
  });

  const teamReviewer = await provisionWorkspaceMember(admin, "reviewer");
  await moveToTeam((await localIds(teamReviewer)).userId, reviewTeamId);
  const teamGrant = await orgRequest(
    adminAuthorization,
    admin.organizationSlug,
    "POST",
    `/projects/${project.projectId}/access-grants`,
    { teamId: reviewTeamId, role: "reviewer", locales: ["de-DE"] },
  );
  expect(teamGrant.status, JSON.stringify(teamGrant.body)).toBe(201);

  const outsider = await provisionWorkspaceMember(admin, "translator");
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: (await localIds(outsider)).userId,
  });

  return {
    admin,
    adminAuthorization,
    project,
    file,
    owningTeam: { id: owningTeamId, name: owningTeamName },
    reviewTeam: { id: reviewTeamId, name: reviewTeamName },
    teamTranslator,
    sharedTranslator,
    teamReviewer,
    outsider,
  };
}

/** The ways in, in a fixed order, so lists built by different queries compare equal. */
function sortedPaths(paths: readonly AccessPath[]) {
  return paths
    .map(({ kind, teamId, teamName, role, locales }) => ({
      kind,
      ...(teamId ? { teamId } : {}),
      ...(teamName ? { teamName } : {}),
      ...(role ? { role } : {}),
      locales: [...locales].sort(),
    }))
    .sort((a, b) => `${a.kind}${a.teamId ?? ""}`.localeCompare(`${b.kind}${b.teamId ?? ""}`));
}

async function readAccessPeople(
  authorization: string,
  organizationSlug: string,
  projectId: string,
) {
  const response = await orgRequest(
    authorization,
    organizationSlug,
    "GET",
    `/projects/${projectId}/access-people`,
  );
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body.people as AccessPerson[];
}

async function readOwningTeamLocales(projectId: string) {
  const [row] = await db
    .select({ locales: schema.projects.owningTeamLocales })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);
  return row?.locales ?? [];
}

function setOwningTeamLocales(
  authorization: string,
  organizationSlug: string,
  projectId: string,
  body: unknown,
) {
  return orgRequest(
    authorization,
    organizationSlug,
    "PUT",
    `/projects/${projectId}/owning-team-locales`,
    body,
  );
}

async function openProjectPeople(page: Page, organizationSlug: string, projectId: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, `/projects/${projectId}/settings?section=people`),
    "page-project-settings",
  );
  await page
    .getByText(uiText(projectPeoplePanelMessages.everyoneTitle))
    .waitFor({ state: "visible", timeout: 30_000 });
  await waitForSettledPage(page);
}

/** Picks the owning team's languages in its dialog, as an admin would, and waits for the save. */
async function chooseOwningTeamLocales(page: Page, projectId: string, locales: readonly string[]) {
  await page
    .getByRole("group", { name: uiText(projectPeoplePanelMessages.owningTeamLanguagesLabel) })
    .getByRole("button", { name: uiText(projectPeoplePanelMessages.changeLanguages) })
    .click();
  const dialog = page.getByRole("dialog", {
    name: uiText(projectPeoplePanelMessages.owningTeamLanguagesTitle),
  });
  await dialog.waitFor({ state: "visible" });
  for (const locale of TARGET_LOCALES) {
    const checkbox = dialog.getByRole("checkbox", { name: languageOptionText(locale) });
    if ((await checkbox.isChecked()) !== locales.includes(locale)) {
      await checkbox.click();
    }
  }
  const savePath = `/projects/${projectId}/owning-team-locales`;
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "PUT" &&
        new URL(candidate.url()).pathname.endsWith(savePath),
      { timeout: 30_000 },
    ),
    dialog.getByRole("button", { name: uiText(projectPeoplePanelMessages.save) }).click(),
  ]);
  expect(response.status()).toBe(200);
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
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
      externalStringId: file.keyIds[STRING_KEY],
      text,
    }),
  });
  const body = await response.text();
  return { status: response.status, body: body ? (JSON.parse(body) as { error?: string }) : {} };
}

/** Calls the MCP `update_translations` tool and returns its per-row results. */
async function mcpUpdateTranslations(
  accessToken: string,
  projectId: string,
  updates: Array<{ translationKeyId: string; targetLocale: string; targetText: string }>,
) {
  const client = new Client({ name: "hyperlocalise-e2e", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "update_translations",
      arguments: { projectId, updates },
    });
    const [content] = result.content as Array<{ type: string; text?: string }>;
    return {
      isError: Boolean(result.isError),
      body: content?.text ? (JSON.parse(content.text) as Record<string, unknown>) : {},
    };
  } finally {
    await client.close();
  }
}

/**
 * The access fixture with the owning team limited to French and the team translator's German
 * share removed, so the owning team is their only way in.
 */
async function limitTeamTranslatorToFrench(page: Page) {
  const fixture = await provisionAccessProject(page);
  const { admin, adminAuthorization, project, teamTranslator } = fixture;
  // Without the German share, the owning team is their only way in.
  const grants = await orgRequest(
    adminAuthorization,
    admin.organizationSlug,
    "GET",
    `/projects/${project.projectId}/access-grants`,
  );
  const germanShare = (
    grants.body.grants as Array<{ id: string; principal: { workosUserId?: string } }>
  ).find((grant) => grant.principal.workosUserId === teamTranslator.workosUserId);
  expect(germanShare).toBeDefined();
  expect(
    (
      await orgRequest(
        adminAuthorization,
        admin.organizationSlug,
        "DELETE",
        `/projects/${project.projectId}/access-grants/${germanShare!.id}`,
      )
    ).status,
  ).toBe(204);
  expect(
    await setOwningTeamLocales(adminAuthorization, admin.organizationSlug, project.projectId, {
      locales: ["fr-FR"],
    }),
  ).toMatchObject({ status: 200, body: { owningTeamLocales: ["fr-FR"] } });
  return fixture;
}

describe("a project's access list", () => {
  useE2eBrowser();

  // @journey people.share.list
  it(
    "lists each person once with every way in and its languages, the same on the project and the Members page",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const {
        admin,
        adminAuthorization,
        project,
        owningTeam,
        reviewTeam,
        teamTranslator,
        sharedTranslator,
        teamReviewer,
        outsider,
      } = await provisionAccessProject(page);

      const people = await readAccessPeople(
        adminAuthorization,
        admin.organizationSlug,
        project.projectId,
      );
      const byUser = new Map(people.map((person) => [person.workosUserId, person]));
      // Each person once, however many ways they have in.
      expect(byUser.size).toBe(people.length);
      expect(byUser.has(outsider.workosUserId)).toBe(false);

      expect(sortedPaths(byUser.get(admin.workosUserId)!.access)).toEqual([
        { kind: "workspace_role", locales: [] },
      ]);
      expect(sortedPaths(byUser.get(teamTranslator.workosUserId)!.access)).toEqual(
        sortedPaths([
          { kind: "owning_team", teamId: owningTeam.id, teamName: owningTeam.name, locales: [] },
          { kind: "direct_grant", role: "translator", locales: ["de-DE"] },
        ]),
      );
      expect(sortedPaths(byUser.get(sharedTranslator.workosUserId)!.access)).toEqual([
        { kind: "direct_grant", role: "translator", locales: ["fr-FR"] },
      ]);
      expect(sortedPaths(byUser.get(teamReviewer.workosUserId)!.access)).toEqual([
        {
          kind: "team_grant",
          teamId: reviewTeam.id,
          teamName: reviewTeam.name,
          role: "reviewer",
          locales: ["de-DE"],
        },
      ]);

      // The project's settings show the same people, ways in and languages.
      await openProjectPeople(page, admin.organizationSlug, project.projectId);
      const translatorLabel = uiText(projectPeoplePanelMessages.roleTranslator);
      const teamTranslatorRow = memberRow(page, teamTranslator.email);
      await teamTranslatorRow
        .getByText(uiText(projectAccessPathMessages.owningTeam, { team: owningTeam.name }))
        .waitFor({ state: "visible", timeout: 30_000 });
      await teamTranslatorRow
        .getByText(uiText(projectAccessPathMessages.directGrant, { role: translatorLabel }))
        .waitFor({ state: "visible" });
      // The owning team covers every language, so the person does too.
      await teamTranslatorRow
        .getByText(uiText(projectAccessPathMessages.allLanguages))
        .waitFor({ state: "visible" });

      const sharedRow = memberRow(page, sharedTranslator.email);
      await sharedRow
        .getByText(uiText(projectAccessPathMessages.directGrant, { role: translatorLabel }))
        .waitFor({ state: "visible" });
      await sharedRow.getByText(languageNameText("fr-FR")).waitFor({ state: "visible" });
      expect(await sharedRow.getByText(languageNameText("de-DE")).count()).toBe(0);

      const reviewerRow = memberRow(page, teamReviewer.email);
      await reviewerRow
        .getByText(
          uiText(projectAccessPathMessages.teamGrant, {
            team: reviewTeam.name,
            role: uiText(projectPeoplePanelMessages.roleReviewer),
          }),
        )
        .waitFor({ state: "visible" });
      await reviewerRow.getByText(languageNameText("de-DE")).waitFor({ state: "visible" });

      await memberRow(page, admin.email)
        .getByText(uiText(projectAccessPathMessages.workspaceRole))
        .waitFor({ state: "visible" });
      expect(await memberRow(page, outsider.email).count()).toBe(0);

      // The Members page agrees: its count and each person's list are the project's list.
      const summary = await orgRequest(
        adminAuthorization,
        admin.organizationSlug,
        "GET",
        "/members/project-access",
      );
      expect(summary.status).toBe(200);
      const counts = summary.body.projectAccess as Record<
        string,
        { allProjects: boolean; projectCount: number }
      >;
      expect(counts[admin.workosUserId]).toMatchObject({ allProjects: true });
      expect(counts[outsider.workosUserId]).toMatchObject({ allProjects: false });
      for (const person of [teamTranslator, sharedTranslator, teamReviewer]) {
        expect(counts[person.workosUserId]).toMatchObject({ allProjects: false, projectCount: 1 });
        const detail = await orgRequest(
          adminAuthorization,
          admin.organizationSlug,
          "GET",
          `/members/${person.workosUserId}/project-access`,
        );
        expect(detail.status).toBe(200);
        const projects = detail.body.projects as Array<{ projectId: string; access: AccessPath[] }>;
        expect(projects.map(({ projectId }) => projectId)).toEqual([project.projectId]);
        expect(sortedPaths(projects[0]!.access)).toEqual(
          sortedPaths(byUser.get(person.workosUserId)!.access),
        );
      }
      // The outsider reaches no project of this fixture's.
      const outsiderDetail = await orgRequest(
        adminAuthorization,
        admin.organizationSlug,
        "GET",
        `/members/${outsider.workosUserId}/project-access`,
      );
      expect(
        (outsiderDetail.body.projects as Array<{ projectId: string }>).map(
          ({ projectId }) => projectId,
        ),
      ).not.toContain(project.projectId);

      // And the Members page opens the same list for the team translator.
      await openMembersPage(page, admin);
      await memberRow(page, teamTranslator.email)
        .getByRole("button", { name: uiPattern(membersPageContentMessages.projectCountLabel) })
        .click();
      const sheet = page.getByRole("dialog");
      await sheet
        .getByText(uiText(memberProjectAccessSheetMessages.title))
        .waitFor({ state: "visible", timeout: 30_000 });
      await sheet.getByRole("link", { name: project.projectName }).waitFor({ state: "visible" });
      await sheet
        .getByText(uiText(projectAccessPathMessages.owningTeam, { team: owningTeam.name }))
        .waitFor({ state: "visible" });
      await sheet
        .getByText(uiText(projectAccessPathMessages.directGrant, { role: translatorLabel }))
        .waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teamonly.languages
  it(
    "keeps a limited owning team to its languages in the app, and widening the list opens the rest",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { admin, adminAuthorization, project, file, teamTranslator, owningTeam } =
        await provisionAccessProject(page);
      const { projectId } = project;

      // Drop the German share, so the owning team is the translator's only way in.
      const grants = await orgRequest(
        adminAuthorization,
        admin.organizationSlug,
        "GET",
        `/projects/${projectId}/access-grants`,
      );
      expect(grants.body).toMatchObject({
        owningTeam: { id: owningTeam.id },
        owningTeamLocales: [],
      });
      const germanShare = (
        grants.body.grants as Array<{ id: string; principal: { workosUserId?: string } }>
      ).find((grant) => grant.principal.workosUserId === teamTranslator.workosUserId);
      expect(
        (
          await orgRequest(
            adminAuthorization,
            admin.organizationSlug,
            "DELETE",
            `/projects/${projectId}/access-grants/${germanShare!.id}`,
          )
        ).status,
      ).toBe(204);

      // The admin limits the owning team to French from the project's settings.
      await openProjectPeople(page, admin.organizationSlug, projectId);
      await chooseOwningTeamLocales(page, projectId, ["fr-FR"]);
      expect(await readOwningTeamLocales(projectId)).toEqual(["fr-FR"]);
      const ownLanguages = page.getByRole("group", {
        name: uiText(projectPeoplePanelMessages.owningTeamLanguagesLabel),
      });
      await ownLanguages
        .getByText(languageNameText("fr-FR"))
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await ownLanguages.getByText(languageNameText("de-DE")).count()).toBe(0);
      const limited = await readAccessPeople(adminAuthorization, admin.organizationSlug, projectId);
      expect(
        sortedPaths(
          limited.find((person) => person.workosUserId === teamTranslator.workosUserId)!.access,
        ),
      ).toEqual([
        {
          kind: "owning_team",
          teamId: owningTeam.id,
          teamName: owningTeam.name,
          locales: ["fr-FR"],
        },
      ]);

      const translatorBrowser = await openSecondBrowser(page);
      try {
        const translatorPage = translatorBrowser.page;
        await loginAsIdentity(translatorPage, teamTranslator);
        const translatorAuthorization = await openMembersPage(translatorPage, teamTranslator);

        // The project still opens: the limit is on languages, not the project.
        expect(
          (
            await orgRequest(
              translatorAuthorization,
              admin.organizationSlug,
              "GET",
              `/projects/${projectId}`,
            )
          ).status,
        ).toBe(200);
        const editor = await openContentEditorWithAuth(translatorPage, project, file.sourcePath);
        await editorRow(translatorPage, SOURCE_TEXT).waitFor({ state: "visible", timeout: 30_000 });

        // A translator changes only strings an open task of theirs covers, in its languages.
        const { userId: translatorUserId } = await localIds(teamTranslator);
        await seedTaskForFile(project, translatorUserId, file, ["fr-FR"]);
        const french = await saveTranslation(editor, file, "fr-FR", "Bienvenue à la maison");
        expect(french.status, JSON.stringify(french.body)).toBeLessThan(300);
        await vi.waitFor(async () => {
          expect((await readTranslations(projectId, "fr-FR"))[STRING_KEY]).toMatchObject({
            text: "Bienvenue à la maison",
          });
        }, SAVED);
        expect(await saveTranslation(editor, file, "de-DE", "Willkommen zu Hause")).toMatchObject({
          status: 403,
          body: { error: "forbidden" },
        });
        expect(await readTranslations(projectId, "de-DE")).toEqual({});

        // Widened back to every language, German saves.
        await chooseOwningTeamLocales(page, projectId, []);
        expect(await readOwningTeamLocales(projectId)).toEqual([]);
        await ownLanguages
          .getByText(uiText(projectPeoplePanelMessages.allLanguages))
          .waitFor({ state: "visible", timeout: 30_000 });
        await seedTaskForFile(project, translatorUserId, file, ["de-DE"]);
        const german = await saveTranslation(editor, file, "de-DE", "Willkommen zu Hause");
        expect(german.status, JSON.stringify(german.body)).toBeLessThan(300);
        await vi.waitFor(async () => {
          expect((await readTranslations(projectId, "de-DE"))[STRING_KEY]).toMatchObject({
            text: "Willkommen zu Hause",
          });
        }, SAVED);
      } finally {
        await translatorBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teamonly.languages
  it(
    "keeps a limited owning team to its languages through the public API",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { project, file, teamTranslator } = await limitTeamTranslatorToFrench(page);
      await page.context().clearCookies();
      await loginAsIdentity(page, teamTranslator);
      const { secret } = await createApiKey(page, teamTranslator);

      const projectPath = `/v1/projects/${project.projectId}`;
      const { locales } = await publicApiJson<{ locales: Array<{ locale: string }> }>(
        secret,
        `${projectPath}/locales`,
      );
      expect(locales.map(({ locale }) => locale)).toEqual(["fr-FR"]);
      const translationPath = (locale: string) =>
        `${projectPath}/strings/${file.keyIds[STRING_KEY]}/translations/${locale}`;
      const putTranslation = (locale: string, text: string) =>
        publicApiRequest(secret, translationPath(locale), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, status: "draft" }),
        });
      const expectOutsideTask = async (response: Response) => {
        expect(response.status).toBe(403);
        expect(await response.json()).toMatchObject({ error: "outside_assigned_task" });
      };

      // A translator writes only through their tasks, so French needs an open one.
      const before = await readTranslations(project.projectId, "fr-FR");
      await expectOutsideTask(await putTranslation("fr-FR", "Bienvenue"));
      expect(await readTranslations(project.projectId, "fr-FR")).toEqual(before);
      const taskId = await seedTaskForFile(project, (await localIds(teamTranslator)).userId, file, [
        "fr-FR",
      ]);
      expect((await putTranslation("fr-FR", "Bienvenue")).status).toBe(200);
      const saved = await readTranslations(project.projectId, "fr-FR");
      expect(saved[STRING_KEY]).toEqual({ text: "Bienvenue", status: "draft" });
      const german = await putTranslation("de-DE", "Willkommen");
      expect(german.status).toBe(403);
      expect(await german.json()).toMatchObject({ error: "locale_forbidden" });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual({});

      // Once the task is done, the key can no longer change or delete the translation.
      await updateJobs(db, {
        set: { status: "succeeded" },
        where: eq(schema.jobs.id, taskId),
      });
      await expectOutsideTask(await putTranslation("fr-FR", "Bonjour"));
      await expectOutsideTask(
        await publicApiRequest(secret, translationPath("fr-FR"), { method: "DELETE" }),
      );
      expect(await readTranslations(project.projectId, "fr-FR")).toEqual(saved);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teamonly.languages
  it(
    "keeps a limited owning team to its languages through MCP",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { project, file, teamTranslator } = await limitTeamTranslatorToFrench(page);
      // A translator writes only through their tasks, so French needs one.
      await seedTaskForFile(project, (await localIds(teamTranslator)).userId, file, ["fr-FR"]);
      // Signing in needs a signed-out browser.
      await page.context().clearCookies();
      const { tokens } = await signInMcpClient(page, teamTranslator);
      const translationKeyId = file.keyIds[STRING_KEY]!;

      const result = await mcpUpdateTranslations(tokens.accessToken, project.projectId, [
        { translationKeyId, targetLocale: "fr-FR", targetText: "Bienvenue" },
        { translationKeyId, targetLocale: "de-DE", targetText: "Willkommen" },
      ]);
      expect(result.isError).toBe(false);
      expect(result.body).toMatchObject({
        saved: 1,
        failed: 1,
        results: [
          { targetLocale: "fr-FR", ok: true },
          { targetLocale: "de-DE", ok: false },
        ],
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.teamonly.languages
  it(
    "lets only admins, localization managers and the owning team's managers change its languages",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const { admin, adminAuthorization, project, owningTeam, teamTranslator, outsider } =
        await provisionAccessProject(page);
      const { projectId } = project;
      const localizationManager = await provisionWorkspaceMember(admin, "localization_manager");

      async function authorizationOf(person: EmulatorIdentity) {
        await page.context().clearCookies();
        await loginAsIdentity(page, person);
        return openMembersPage(page, person);
      }

      // A plain member of the owning team, and someone outside it, can neither see the list nor
      // change the languages. Nothing changes.
      for (const person of [teamTranslator, outsider]) {
        const authorization = await authorizationOf(person);
        expect(REFUSED_STATUSES, `${person.email} changing languages`).toContain(
          (
            await setOwningTeamLocales(authorization, admin.organizationSlug, projectId, {
              locales: ["fr-FR"],
            })
          ).status,
        );
        expect(REFUSED_STATUSES, `${person.email} reading the list`).toContain(
          (
            await orgRequest(
              authorization,
              admin.organizationSlug,
              "GET",
              `/projects/${projectId}/access-people`,
            )
          ).status,
        );
      }
      expect(await readOwningTeamLocales(projectId)).toEqual([]);

      // Made a manager of the owning team, the same translator may.
      const { userId: translatorUserId } = await localIds(teamTranslator);
      await db
        .update(schema.teamMemberships)
        .set({ role: "manager" })
        .where(eq(schema.teamMemberships.userId, translatorUserId));
      const teamManagerAuthorization = await authorizationOf(teamTranslator);
      expect(
        await setOwningTeamLocales(teamManagerAuthorization, admin.organizationSlug, projectId, {
          locales: ["fr-FR"],
        }),
      ).toMatchObject({ status: 200, body: { owningTeamLocales: ["fr-FR"] } });
      expect(await readOwningTeamLocales(projectId)).toEqual(["fr-FR"]);

      // A localization manager outside the team may too, and the admin.
      const managerAuthorization = await authorizationOf(localizationManager);
      expect(
        await setOwningTeamLocales(managerAuthorization, admin.organizationSlug, projectId, {
          locales: ["de-DE", "fr-FR"],
        }),
      ).toMatchObject({ status: 200, body: { owningTeamLocales: ["de-DE", "fr-FR"] } });
      expect(
        await setOwningTeamLocales(adminAuthorization, admin.organizationSlug, projectId, {
          locales: [],
        }),
      ).toMatchObject({ status: 200, body: { owningTeamLocales: [] } });

      // A language the project does not translate into, or no list at all, is refused.
      expect(
        await setOwningTeamLocales(adminAuthorization, admin.organizationSlug, projectId, {
          locales: ["es-ES"],
        }),
      ).toMatchObject({ status: 400, body: { error: "invalid_owning_team_locales" } });
      expect(
        await setOwningTeamLocales(adminAuthorization, admin.organizationSlug, projectId, {}),
      ).toMatchObject({ status: 400, body: { error: "invalid_owning_team_locales" } });
      expect(await readOwningTeamLocales(projectId)).toEqual([]);

      // The project still belongs to the same team throughout.
      const grants = await orgRequest(
        adminAuthorization,
        admin.organizationSlug,
        "GET",
        `/projects/${projectId}/access-grants`,
      );
      expect(grants.body).toMatchObject({ owningTeam: { id: owningTeam.id } });
    },
    TEST_TIMEOUT_MS,
  );
});
