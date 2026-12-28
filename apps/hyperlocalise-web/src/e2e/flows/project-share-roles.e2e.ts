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

import { count, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { REFUSED_STATUSES, shareProjectWithPerson } from "../helpers/access-fixture";
import {
  approveButton,
  approveTranslation,
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readApprovals,
  readTranslations,
  SAVED,
  saveDraft,
  seedTaskForFile,
  seedTranslations,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { attachGlossary, readConceptTermIds } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  createTeam,
  localIds,
  moveToTeam,
  seedGlossary,
  seedMemory,
  seedMemoryEntries,
  setProjectTeam,
} from "../helpers/library-fixture";
import { callMcpTool, signInMcpClient } from "../helpers/mcp-client";
import { openMembersPage, orgRequest } from "../helpers/members";
import { downloadTranslations, openFilesPage } from "../helpers/project-files";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  publicApiRequest,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const TITLE = { key: "home.title", sourceText: "Welcome home" };
const BUTTON = { key: "home.button", sourceText: "Plan a trip" };
const FRENCH_TEXTS = {
  [TITLE.key]: { text: "Bienvenue", status: "needs_review" },
  [BUTTON.key]: { text: "Prévoir un voyage", status: "needs_review" },
} as const;
const GERMAN_TEXTS = {
  [TITLE.key]: { text: "Willkommen", status: "needs_review" },
  [BUTTON.key]: { text: "Reise planen", status: "needs_review" },
} as const;

type ShareRole = "viewer" | "translator" | "reviewer" | "manager";

/** A signed-in person's way to call go-svc for one project. */
type Caller = { authorization: string; project: NativeProjectFixture };
type Strings = { sourcePath: string; keyIds: Record<string, string> };

/** Puts a project in a new team that nobody is in, so that a share is the only way in. */
async function moveToOwnTeam(project: NativeProjectFixture) {
  const teamId = await createTeam(
    project.organizationId,
    `E2E Owner Team ${randomUUID().slice(0, 8)}`,
  );
  await setProjectTeam(project.projectId, teamId);
}

/**
 * An admin and a project in French and German that only a share opens. Its file has two strings,
 * each with a translation to review in both languages.
 */
async function provisionSharedProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const adminAuthorization = await openMembersPage(page, admin);
  const { project, file } = await provisionEditorFixture(
    admin,
    [TITLE, BUTTON].map((string) => ({ ...string, ...FRENCH_TEXTS[string.key]! })),
    { targetLocales: [FRENCH, GERMAN] },
  );
  await seedTranslations(project, GERMAN, GERMAN_TEXTS);
  await moveToOwnTeam(project);
  return { page, admin, adminAuthorization, project, file };
}

/** As `provisionSharedProject`, with a file that was really uploaded, so it can be downloaded. */
async function provisionUploadedProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const adminAuthorization = await openMembersPage(page, admin);
  const project = await provisionNativeProjectFixture(admin, "Share roles E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  const { secret: adminSecret } = await createApiKey(page, admin);
  const sourcePath = `locales/shared-${randomUUID().slice(0, 8)}.json`;
  await uploadSourceFile(
    adminSecret,
    project.projectId,
    sourcePath,
    JSON.stringify({ [TITLE.key]: TITLE.sourceText, [BUTTON.key]: BUTTON.sourceText }),
  );
  const strings = await waitForStrings(adminSecret, project.projectId, sourcePath, 2);
  await seedTranslations(project, FRENCH, FRENCH_TEXTS);
  await seedTranslations(project, GERMAN, GERMAN_TEXTS);
  await moveToOwnTeam(project);
  const file: Strings = {
    sourcePath,
    keyIds: Object.fromEntries(strings.map(({ key, id }) => [key, id])),
  };
  return { page, admin, adminAuthorization, adminSecret, project, file };
}

/** A member of the admin's workspace, in the default team only. */
async function provisionMember(
  admin: EmulatorIdentity,
  role: "translator" | "reviewer" | "developer",
) {
  const identity = await provisionWorkspaceMember(admin, role);
  const { organizationId, userId } = await localIds(identity);
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId });
  return { identity, userId };
}

/** Signs a person in on the page and returns their `Authorization` header for go-svc. */
async function signInAs(page: Page, identity: EmulatorIdentity) {
  await page.context().clearCookies();
  await loginAsIdentity(page, identity);
  return openMembersPage(page, identity);
}

/** Shares a project with everyone in a team, as its People settings do. */
async function shareProjectWithTeam(
  adminAuthorization: string,
  project: NativeProjectFixture,
  input: { teamId: string; role: ShareRole; locales: string[] },
) {
  const response = await orgRequest(
    adminAuthorization,
    project.organizationSlug,
    "POST",
    `/projects/${project.projectId}/access-grants`,
    input,
  );
  expect(response.status, JSON.stringify(response.body)).toBe(201);
}

/** Saves another level on a share, as the admin. */
async function changeShareRole(
  adminAuthorization: string,
  project: NativeProjectFixture,
  grantId: string,
  role: ShareRole,
) {
  const response = await orgRequest(
    adminAuthorization,
    project.organizationSlug,
    "PATCH",
    `/projects/${project.projectId}/access-grants/${grantId}`,
    { role },
  );
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.body.grant).toMatchObject({ role });
}

/** Calls a go-svc route of the project, and returns the status and the JSON answer. */
function projectRequest(
  { authorization, project }: Caller,
  method: "GET" | "POST" | "PATCH",
  path = "",
  body?: unknown,
) {
  return orgRequest(
    authorization,
    project.organizationSlug,
    method,
    `/projects/${project.projectId}${path}`,
    body,
  );
}

/** Saves a translation through go-svc, as the editor does, and approves it when asked. */
function saveTranslation(
  caller: Caller,
  file: Strings,
  input: { key: string; locale: string; text: string; approve?: boolean },
) {
  return projectRequest(caller, "POST", "/files/detail/cat/translations", {
    sourcePath: file.sourcePath,
    targetLocale: input.locale,
    externalStringId: file.keyIds[input.key],
    text: input.text,
    ...(input.approve ? { approve: true } : {}),
  });
}

/** The body of a translation import: this language's file, as JSON. */
function translationFile(file: Strings, locale: string, texts: Record<string, string>) {
  return {
    sourcePath: file.sourcePath,
    locale,
    filename: `${locale}.json`,
    contentBase64: Buffer.from(JSON.stringify(texts)).toString("base64"),
  };
}

/** Sends JSON to a route of the project in the public API, and returns the status and answer. */
async function apiCall(
  secret: string,
  project: NativeProjectFixture,
  method: "PUT" | "POST",
  path: string,
  body: unknown,
) {
  const response = await publicApiRequest(secret, `/v1/projects/${project.projectId}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const apiTranslationPath = (file: Strings, key: string, locale: string) =>
  `/strings/${file.keyIds[key]}/translations/${locale}`;

/** Everything a refused request must leave alone: both languages and the project's files. */
async function readProjectState(projectId: string) {
  const [files] = await db
    .select({ total: count() })
    .from(schema.storedFiles)
    .where(eq(schema.storedFiles.projectId, projectId));
  return {
    french: await readApprovals(projectId),
    german: await readTranslations(projectId, GERMAN),
    storedFiles: files!.total,
  };
}

function targetTextbox(page: Page) {
  return page.locator("[data-segment-row]").getByRole("textbox", {
    name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
  });
}

/**
 * Checks that the open editor lets the person read and no more: one row is open, which has the
 * text field and Approve for people who may use them.
 */
async function expectReadOnlyEditor(page: Page, text: string) {
  await editorRow(page, text).waitFor({ state: "visible", timeout: 30_000 });
  await page
    .locator("[data-segment-row][data-focused]")
    .waitFor({ state: "visible", timeout: 30_000 });
  expect(await targetTextbox(page).count()).toBe(0);
  expect(await approveButton(page.locator("[data-segment-row]")).count()).toBe(0);
}

describe("project sharing levels", () => {
  useE2eBrowser();

  // @journey people.share.level
  it(
    "lets a reviewer with a Reviewer share for French approve French, in the editor and the public API, and nothing in German",
    async () => {
      const { page, admin, adminAuthorization, project, file } = await provisionSharedProject();
      const reviewer = await provisionMember(admin, "reviewer");
      await shareProjectWithPerson(adminAuthorization, project.organizationSlug, {
        projectId: project.projectId,
        workosUserId: reviewer.identity.workosUserId,
        locales: [FRENCH],
        role: "reviewer",
      });
      const caller = { authorization: await signInAs(page, reviewer.identity), project };
      const { secret } = await createApiKey(page, reviewer.identity);
      const before = await readProjectState(project.projectId);

      // German is not theirs to approve or change, in the app or the API. A request that also
      // names French approves neither.
      expect(
        await saveTranslation(caller, file, {
          key: TITLE.key,
          locale: GERMAN,
          text: GERMAN_TEXTS[TITLE.key]!.text,
          approve: true,
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      for (const locales of [[GERMAN], [FRENCH, GERMAN]]) {
        expect(
          await apiCall(secret, project, "POST", "/translations/approve", {
            keys: [TITLE.key, BUTTON.key],
            locales,
          }),
          locales.join(", "),
        ).toMatchObject({ status: 403, body: { error: "locale_forbidden" } });
      }
      expect(
        await apiCall(secret, project, "PUT", apiTranslationPath(file, TITLE.key, GERMAN), {
          text: "Hallo",
          status: "approved",
        }),
      ).toMatchObject({ status: 403, body: { error: "locale_forbidden" } });
      expect(await readProjectState(project.projectId)).toEqual(before);

      // French is: one string in the editor, the other through the API.
      await openContentEditor(page, project, file.sourcePath);
      await approveTranslation(editorRow(page, TITLE.sourceText));
      await vi.waitFor(async () => {
        expect((await readApprovals(project.projectId))[TITLE.key]).toMatchObject({
          text: FRENCH_TEXTS[TITLE.key]!.text,
          status: "approved",
          reviewedByUserId: reviewer.userId,
        });
      }, SAVED);
      expect(
        await apiCall(secret, project, "POST", "/translations/approve", {
          keys: [BUTTON.key],
          locales: [FRENCH],
        }),
      ).toMatchObject({ status: 200, body: { updated: 1 } });
      expect((await readApprovals(project.projectId))[BUTTON.key]).toMatchObject({
        text: FRENCH_TEXTS[BUTTON.key]!.text,
        status: "approved",
        reviewedByUserId: reviewer.userId,
      });
      expect(await readTranslations(project.projectId, GERMAN)).toEqual(before.german);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.share
  it(
    "opens a project shared with a team to each person in it, and closes it for someone who leaves",
    async () => {
      const { page, admin, adminAuthorization, project, file } = await provisionSharedProject();
      const teamId = await createTeam(
        project.organizationId,
        `E2E Review Team ${randomUUID().slice(0, 8)}`,
      );
      const staying = await provisionMember(admin, "reviewer");
      const leaving = await provisionMember(admin, "reviewer");
      const callers = {
        staying: { authorization: await signInAs(page, staying.identity), project },
        leaving: { authorization: await signInAs(page, leaving.identity), project },
      };
      // Signing in can add a default team, so join the team afterwards.
      await moveToTeam(staying.userId, teamId);
      await moveToTeam(leaving.userId, teamId);
      for (const caller of [callers.staying, callers.leaving]) {
        expect(REFUSED_STATUSES).toContain((await projectRequest(caller, "GET")).status);
      }

      await shareProjectWithTeam(adminAuthorization, project, {
        teamId,
        role: "reviewer",
        locales: [FRENCH],
      });

      const approve = (caller: Caller, key: string, text: string) =>
        saveTranslation(caller, file, { key, locale: FRENCH, text, approve: true });
      for (const [caller, person, key, text] of [
        [callers.staying, staying, TITLE.key, "Bienvenue chez vous"],
        [callers.leaving, leaving, BUTTON.key, "Planifier un voyage"],
      ] as const) {
        expect((await projectRequest(caller, "GET")).status).toBe(200);
        const saved = await approve(caller, key, text);
        expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(300);
        expect((await readApprovals(project.projectId))[key]).toMatchObject({
          text,
          status: "approved",
          reviewedByUserId: person.userId,
        });
      }

      expect(
        (
          await orgRequest(
            adminAuthorization,
            project.organizationSlug,
            "DELETE",
            `/teams/${teamId}/members/${leaving.identity.workosUserId}`,
          )
        ).status,
      ).toBe(204);

      const before = await readProjectState(project.projectId);
      expect(REFUSED_STATUSES).toContain((await projectRequest(callers.leaving, "GET")).status);
      expect(REFUSED_STATUSES).toContain(
        (await approve(callers.leaving, BUTTON.key, "Plus maintenant")).status,
      );
      expect(await readProjectState(project.projectId)).toEqual(before);

      // The person who stayed keeps the project.
      expect((await projectRequest(callers.staying, "GET")).status).toBe(200);
      const saved = await approve(callers.staying, TITLE.key, "Bienvenue à la maison");
      expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(300);
      expect((await readApprovals(project.projectId))[TITLE.key]).toMatchObject({
        text: "Bienvenue à la maison",
        reviewedByUserId: staying.userId,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.share.level
  it(
    "lets a developer upload, import and change settings and branches with a Manager share, but not with a Reviewer share, and never approve",
    async () => {
      const { page, admin, adminAuthorization, adminSecret, project, file } =
        await provisionUploadedProject();
      const developer = await provisionMember(admin, "developer");
      const grantId = await shareProjectWithPerson(adminAuthorization, project.organizationSlug, {
        projectId: project.projectId,
        workosUserId: developer.identity.workosUserId,
        locales: [],
        role: "reviewer",
      });
      const caller = { authorization: await signInAs(page, developer.identity), project };
      const newSourcePath = `locales/added-${randomUUID().slice(0, 8)}.json`;
      const upload = () =>
        projectRequest(caller, "POST", "/files", {
          sourcePath: newSourcePath,
          filename: "added.json",
          contentBase64: Buffer.from(JSON.stringify({ "trip.new": "New trip" })).toString("base64"),
        });
      const imported = { [TITLE.key]: "Bon retour", [BUTTON.key]: "Organiser un voyage" };
      const importFrench = () =>
        projectRequest(caller, "POST", "/files/translations/import", {
          ...translationFile(file, FRENCH, imported),
          status: "approved",
        });

      const description = "Texts of the trip planner";
      const changeSettings = () => projectRequest(caller, "PATCH", "", { description });
      const createBranch = () =>
        projectRequest(caller, "POST", "/branches", { name: "spring", clone: false });
      const readSettings = async () => {
        const [saved] = await db
          .select({ description: schema.projects.description })
          .from(schema.projects)
          .where(eq(schema.projects.id, project.projectId));
        const branches = await db
          .select({ name: schema.projectBranches.name })
          .from(schema.projectBranches)
          .where(eq(schema.projectBranches.projectId, project.projectId));
        return { ...saved!, hasBranch: branches.some(({ name }) => name === "spring") };
      };

      const before = await readProjectState(project.projectId);
      const settingsBefore = await readSettings();
      for (const refused of [
        await upload(),
        await importFrench(),
        await changeSettings(),
        await createBranch(),
      ]) {
        expect(refused).toMatchObject({
          status: 403,
          body: { error: "project_grant_forbidden" },
        });
      }
      expect(await readProjectState(project.projectId)).toEqual(before);
      expect(await readSettings()).toEqual(settingsBefore);

      await changeShareRole(adminAuthorization, project, grantId, "manager");

      const changed = await changeSettings();
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
      const uploaded = await upload();
      expect(uploaded.status, JSON.stringify(uploaded.body)).toBe(201);
      expect(
        (await waitForStrings(adminSecret, project.projectId, newSourcePath, 1))[0],
      ).toMatchObject({ key: "trip.new", sourceText: "New trip" });

      // A developer may import, but not approve: the text they asked to approve goes to review.
      const started = await importFrench();
      expect(started, JSON.stringify(started.body)).toMatchObject({
        status: 201,
        body: { importStatus: "needs_review" },
      });
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          [TITLE.key]: { text: imported[TITLE.key], status: "needs_review" },
          [BUTTON.key]: { text: imported[BUTTON.key], status: "needs_review" },
        });
      }, BACKGROUND_WORK);
      const branched = await createBranch();
      expect(branched.status, JSON.stringify(branched.body)).toBe(201);
      expect(await readSettings()).toEqual({ description, hasBranch: true });

      const afterImport = await readProjectState(project.projectId);
      expect(
        await saveTranslation(caller, file, {
          key: TITLE.key,
          locale: FRENCH,
          text: imported[TITLE.key]!,
          approve: true,
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(await readProjectState(project.projectId)).toEqual(afterImport);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.share.level
  it(
    "lets a workspace reviewer with a Viewer share read and download, and refuses a save, an approval and an import in the app, the API and MCP",
    async () => {
      const { page, admin, adminAuthorization, project, file } = await provisionUploadedProject();
      const { projectId } = project;
      const viewer = await provisionMember(admin, "reviewer");
      await shareProjectWithPerson(adminAuthorization, project.organizationSlug, {
        projectId,
        workosUserId: viewer.identity.workosUserId,
        locales: [],
        role: "viewer",
      });
      const caller = { authorization: await signInAs(page, viewer.identity), project };
      const { secret } = await createApiKey(page, viewer.identity);
      const before = await readProjectState(projectId);

      // They read the strings in the editor and the API, and download the file.
      await openContentEditor(page, project, file.sourcePath);
      await expectReadOnlyEditor(page, TITLE.sourceText);
      const { strings } = await publicApiJson<{ strings: Array<{ key: string }> }>(
        secret,
        `/v1/projects/${projectId}/strings?filePath=${encodeURIComponent(file.sourcePath)}`,
      );
      expect(strings.map(({ key }) => key).sort()).toEqual([BUTTON.key, TITLE.key]);
      await openFilesPage(page, project, file.sourcePath);
      const download = await downloadTranslations(page, file.sourcePath, FRENCH);
      expect(JSON.parse(download.content.toString("utf8"))).toEqual({
        [TITLE.key]: FRENCH_TEXTS[TITLE.key]!.text,
        [BUTTON.key]: FRENCH_TEXTS[BUTTON.key]!.text,
      });

      // In the app.
      const text = "Bienvenue chez vous";
      for (const approve of [false, true]) {
        expect(
          await saveTranslation(caller, file, { key: TITLE.key, locale: FRENCH, text, approve }),
          approve ? "approval" : "save",
        ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      }
      const texts = { [TITLE.key]: text };
      const bilingual = {
        sourcePath: file.sourcePath,
        locale: FRENCH,
        filename: "bilingual.csv",
        contentBase64: Buffer.from(
          `key,source,target\n${TITLE.key},${TITLE.sourceText},${text}\n`,
        ).toString("base64"),
      };
      for (const [path, body] of [
        ["/files/translations/import", translationFile(file, FRENCH, texts)],
        ["/files/bilingual/import", bilingual],
      ] as const) {
        expect(await projectRequest(caller, "POST", path, body), path).toMatchObject({
          status: 403,
          body: { error: "project_grant_forbidden" },
        });
      }
      expect(await readProjectState(projectId)).toEqual(before);

      // In the public API, with their own key.
      for (const status of ["draft", "approved"]) {
        expect(
          await apiCall(secret, project, "PUT", apiTranslationPath(file, TITLE.key, FRENCH), {
            text,
            status,
          }),
          status,
        ).toMatchObject({ status: 403, body: { error: "locale_forbidden" } });
      }
      expect(
        await apiCall(secret, project, "POST", "/translations/approve", {
          keys: [TITLE.key],
          locales: [FRENCH],
        }),
      ).toMatchObject({ status: 403, body: { error: "locale_forbidden" } });
      const form = new FormData();
      form.set("sourcePath", file.sourcePath);
      form.set("locale", FRENCH);
      form.set(
        "file",
        new Blob([JSON.stringify(texts)], { type: "application/json" }),
        `${FRENCH}.json`,
      );
      expect(REFUSED_STATUSES).toContain(
        (
          await publicApiRequest(secret, `/v1/projects/${projectId}/translations/imports`, {
            method: "POST",
            body: form,
          })
        ).status,
      );
      expect(await readProjectState(projectId)).toEqual(before);

      // Through MCP, which has no tool to import translations: its one import is a source file.
      // Signing in needs a signed-out browser.
      await page.context().clearCookies();
      const { tokens } = await signInMcpClient(page, viewer.identity);
      const listed = await callMcpTool(tokens.accessToken, "list_projects");
      expect(listed.body.projects).toContainEqual(expect.objectContaining({ id: projectId }));
      const translation = {
        projectId,
        translationKeyId: file.keyIds[TITLE.key],
        targetLocale: FRENCH,
      };
      const read = await callMcpTool(tokens.accessToken, "get_translation", translation);
      expect(read.isError, JSON.stringify(read.body)).toBe(false);
      expect(JSON.stringify(read.body)).toContain(FRENCH_TEXTS[TITLE.key]!.text);
      for (const [tool, args] of [
        ["update_translation", { ...translation, targetText: text }],
        ["update_translation", { ...translation, targetText: text, approve: true }],
        ["set_translation_status", { ...translation, status: "approved" }],
        [
          "upload_sources",
          { projectId, sourcePath: file.sourcePath, content: JSON.stringify({ added: "Added" }) },
        ],
      ] as const) {
        const answer = await callMcpTool(tokens.accessToken, tool, args);
        const call = `${tool} ${JSON.stringify(args)}: ${JSON.stringify(answer.body)}`;
        expect(answer.isError, call).toBe(true);
        expect(answer.body.error, call).toBe(
          tool === "upload_sources" ? "forbidden" : "locale_forbidden",
        );
      }
      expect(await readProjectState(projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.share.level
  it(
    "does not let a translator approve with a Reviewer share",
    async () => {
      const { page, admin, adminAuthorization, project, file } = await provisionSharedProject();
      const translator = await provisionMember(admin, "translator");
      await shareProjectWithPerson(adminAuthorization, project.organizationSlug, {
        projectId: project.projectId,
        workosUserId: translator.identity.workosUserId,
        locales: [FRENCH],
        role: "reviewer",
      });
      // A translator changes only strings an open task of theirs covers.
      await seedTaskForFile(project, translator.userId, file, [FRENCH]);
      const caller = { authorization: await signInAs(page, translator.identity), project };
      const { secret } = await createApiKey(page, translator.identity);

      // They translate in the editor, which offers them no Approve.
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, TITLE.sourceText);
      const text = "Bienvenue chez vous";
      await saveDraft(page, row, text);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[TITLE.key]).toEqual({
          text,
          status: "draft",
        });
      }, SAVED);
      await openRow(row);
      // The row shows its other actions, so a button to approve would show too.
      await row
        .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
        .waitFor({ state: "visible" });
      expect(await approveButton(row).count()).toBe(0);

      const before = await readProjectState(project.projectId);
      expect(
        await saveTranslation(caller, file, {
          key: TITLE.key,
          locale: FRENCH,
          text,
          approve: true,
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(
        await apiCall(secret, project, "PUT", apiTranslationPath(file, TITLE.key, FRENCH), {
          text,
          status: "approved",
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(
        await apiCall(secret, project, "POST", "/translations/approve", {
          keys: [TITLE.key],
          locales: [FRENCH],
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(await readProjectState(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.share.level
  it(
    "adds up a Viewer share for every language and a team's Translator share for French: French is edited, German is only read",
    async () => {
      const { page, admin, adminAuthorization, project, file } = await provisionSharedProject();
      const teamId = await createTeam(
        project.organizationId,
        `E2E French Team ${randomUUID().slice(0, 8)}`,
      );
      // A reviewer in the workspace, so only the shares keep them from German and from approving.
      const person = await provisionMember(admin, "reviewer");
      const caller = { authorization: await signInAs(page, person.identity), project };
      const { secret } = await createApiKey(page, person.identity);
      await moveToTeam(person.userId, teamId);
      await shareProjectWithPerson(adminAuthorization, project.organizationSlug, {
        projectId: project.projectId,
        workosUserId: person.identity.workosUserId,
        locales: [],
        role: "viewer",
      });
      await shareProjectWithTeam(adminAuthorization, project, {
        teamId,
        role: "translator",
        locales: [FRENCH],
      });
      const before = await readProjectState(project.projectId);

      await openContentEditor(page, project, file.sourcePath, undefined, GERMAN);
      await expectReadOnlyEditor(page, GERMAN_TEXTS[TITLE.key]!.text);
      expect(
        await saveTranslation(caller, file, { key: TITLE.key, locale: GERMAN, text: "Hallo" }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(
        await apiCall(secret, project, "PUT", apiTranslationPath(file, TITLE.key, GERMAN), {
          text: "Hallo",
          status: "draft",
        }),
      ).toMatchObject({ status: 403, body: { error: "locale_forbidden" } });
      expect(
        await saveTranslation(caller, file, {
          key: TITLE.key,
          locale: FRENCH,
          text: FRENCH_TEXTS[TITLE.key]!.text,
          approve: true,
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(await readProjectState(project.projectId)).toEqual(before);

      await openContentEditor(page, project, file.sourcePath);
      const text = "Bienvenue chez vous";
      await saveDraft(page, editorRow(page, TITLE.sourceText), text);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          ...FRENCH_TEXTS,
          [TITLE.key]: { text, status: "draft" },
        });
      }, SAVED);
      expect(await readTranslations(project.projectId, GERMAN)).toEqual(before.german);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.share.live
  it(
    "applies a lower level to the next save of someone who has the editor open",
    async () => {
      const { page, admin, adminAuthorization, project, file } = await provisionSharedProject();
      const person = await provisionMember(admin, "reviewer");
      const grantId = await shareProjectWithPerson(adminAuthorization, project.organizationSlug, {
        projectId: project.projectId,
        workosUserId: person.identity.workosUserId,
        locales: [FRENCH],
        role: "translator",
      });
      await signInAs(page, person.identity);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, TITLE.sourceText);
      const saved = "Bienvenue chez vous";
      await saveDraft(page, row, saved);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[TITLE.key]).toEqual({
          text: saved,
          status: "draft",
        });
      }, SAVED);

      await typeTranslation(page, row, "Bienvenue à la maison");
      const before = await readProjectState(project.projectId);
      await changeShareRole(adminAuthorization, project, grantId, "viewer");
      const [refused] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname.endsWith("/files/detail/cat/translations"),
        ),
        chooseStringAction(page, row, translationActionsMessages.draftAction),
      ]);
      expect(refused.status()).toBe(403);
      expect(await refused.json()).toMatchObject({ error: "forbidden" });
      expect(await readProjectState(project.projectId)).toEqual(before);

      // Opened again, the editor offers no more than a Viewer share does.
      await openContentEditor(page, project, file.sourcePath);
      await expectReadOnlyEditor(page, TITLE.sourceText);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.share.language
  it.each(["share", "owning team"] as const)(
    "shows a person whose %s covers only French only French in the project's translation memory and glossary",
    async (access) => {
      const { page, admin, adminAuthorization, project } = await provisionSharedProject();
      const { organizationId, organizationSlug, projectId } = project;
      const source = "Checkout";
      const french = "Paiement";
      const german = "Kasse";
      const memory = await seedMemory(organizationId);
      await seedMemoryEntries(memory.id, { [source]: french });
      await seedMemoryEntries(memory.id, { [source]: german }, GERMAN);
      await attachMemory(project, memory.id);
      const glossary = await seedGlossary(organizationId, {
        localeCoverage: [FRENCH, GERMAN],
        // Another team's glossary, so that only the project opens it.
        teamId: await createTeam(organizationId, `E2E Terms Team ${randomUUID().slice(0, 8)}`),
        concepts: { [source]: { "en-US": source, [FRENCH]: french, [GERMAN]: german } },
      });
      await attachGlossary(project, glossary.id);
      const { conceptId } = await readConceptTermIds(glossary.id);

      const person = await provisionMember(admin, "translator");
      if (access === "share") {
        await shareProjectWithPerson(adminAuthorization, organizationSlug, {
          projectId,
          workosUserId: person.identity.workosUserId,
          locales: [FRENCH],
          role: "viewer",
        });
      }
      const authorization = await signInAs(page, person.identity);
      if (access === "owning team") {
        const owningTeamId = await createTeam(
          organizationId,
          `E2E French Team ${randomUUID().slice(0, 8)}`,
        );
        await setProjectTeam(projectId, owningTeamId);
        await moveToTeam((await localIds(person.identity)).userId, owningTeamId);
        expect(
          await orgRequest(
            adminAuthorization,
            organizationSlug,
            "PUT",
            `/projects/${projectId}/owning-team-locales`,
            { locales: [FRENCH] },
          ),
        ).toMatchObject({ status: 200, body: { owningTeamLocales: [FRENCH] } });
      }
      const read = async (caller: string, path: string) => {
        const response = await orgRequest(caller, organizationSlug, "GET", path);
        expect(response.status, `${path}: ${JSON.stringify(response.body)}`).toBe(200);
        return JSON.stringify(response.body);
      };

      for (const path of [
        `/translation-memories/${memory.id}/entries`,
        `/glossaries/${glossary.id}/concepts/page`,
        `/glossaries/${glossary.id}/concepts/${conceptId}`,
      ]) {
        // The admin reads every language first, so go-svc has their answer in its cache.
        expect(await read(adminAuthorization, path), path).toContain(german);
        const shared = await read(authorization, path);
        expect(shared, path).toContain(source);
        expect(shared, path).toContain(french);
        expect(shared, path).not.toContain(german);
      }
      for (const path of [
        `/translation-memories/${memory.id}/entries?search=${german}`,
        `/glossaries/${glossary.id}/concepts/page?search=${german}`,
      ]) {
        expect(JSON.parse(await read(authorization, path)), path).toMatchObject({ total: 0 });
      }

      for (const [path, testId] of [
        [`/translation-memories/${memory.id}`, "page-translation-memory"],
        [`/glossaries/${glossary.id}`, "page-glossary"],
      ] as const) {
        await openPage(page, organizationPath(organizationSlug, path), testId);
        await page.getByText(french).first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await page.locator("body").innerText(), path).not.toContain(german);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
