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
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectTranslationMemoriesMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-translation-memories-panel.messages";
import { projectTemplateDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/project-template-dialog.messages";
import { projectTemplatesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/project-templates-page-content.messages";
import { tmProjectsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-projects-dialog.messages";
import { translationMemoryDetailPageContentMessages as memoryPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";
import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  seedSourceFile,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  matchPercent,
  openEditorTool,
  seedEditorMemory,
  tmMatchTexts,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import type { GoSvcAuth } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { chooseMenuItem } from "../helpers/library-fixture";
import { toggleProperties } from "../helpers/property-menu";
import {
  attachMemoryWithRole,
  attachThroughApi,
  autoPromoteSwitch,
  choosePenalty,
  chooseRole,
  expectNoWritableMaster,
  goSvcJson,
  goSvcPath,
  isRoleOptionDisabled,
  listAttachments,
  memoryRow,
  type MemoryRole,
  openProjectMemories,
  penaltySelect,
  readAttachment,
  roleLabel,
  roleSelect,
  SAVED,
  seedRoleMemory,
  storedRole,
} from "../helpers/memory-role-fixture";
import { memoryProjectRow, saveMemoryProjects } from "../helpers/memory-projects-dialog";
import { uiText, uiPattern } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;

type Memory = { id: string; name: string };

/** A native project from English to French with three native memories, an archived one and a Connected TMS one, all Reference. */
async function seedProjectMemories(project: NativeProjectFixture) {
  const stamp = Date.now();
  const seed = (name: string, input: Parameters<typeof seedRoleMemory>[1] = {}) =>
    seedRoleMemory(project.organizationId, { name: `${name} ${stamp}`, ...input });
  const memories = {
    first: await seed("Product TM"),
    second: await seed("Brand TM"),
    third: await seed("Legal TM"),
    archived: await seed("Old TM", { status: "archived" }),
    external: await seed("Crowdin TM", { source: "external_tms" }),
  };
  for (const [index, memory] of Object.values(memories).entries()) {
    await attachMemoryWithRole(project, memory.id, "reference", { priority: index });
  }
  return memories;
}

/** Shows the role a row's select holds. */
async function expectRowRole(row: Locator, role: MemoryRole) {
  await vi.waitFor(async () => {
    expect(await roleSelect(row).innerText()).toContain(roleLabel(role));
  }, SAVED);
}

/** Waits until a project stores a role for a memory. */
async function expectStoredRole(
  project: NativeProjectFixture,
  memory: Memory,
  role: MemoryRole,
  autoPromote = true,
) {
  await vi.waitFor(async () => {
    expect(await readAttachment(project.projectId, memory.id)).toEqual(
      storedRole(role, autoPromote),
    );
  }, SAVED);
  await expectNoWritableMaster(project.projectId);
}

function noWorkingWarning(page: Page) {
  return page.getByText(uiText(panelMessages.noWorkingWarning), { exact: true });
}

/** Opens a memory's projects dialog, from its page's menu, and returns it with the project's row. */
async function openMemoryProjectRow(page: Page, project: NativeProjectFixture, memory: Memory) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/translation-memories/${memory.id}`),
    "page-translation-memory",
  );
  await dismissUpdateAnnouncer(page, 1_000);
  await chooseMenuItem(
    page,
    page.getByRole("button", { name: uiText(memoryPageMessages.moreActions) }),
    uiText(memoryPageMessages.manageProjects),
  );
  const dialog = page.getByRole("dialog", {
    name: uiText(tmProjectsDialogMessages.title, { memoryName: memory.name }),
  });
  return { dialog, row: memoryProjectRow(dialog, project) };
}

/** The memories of a project as `name: state`, in priority order. */
async function readProjectMemoryStates(projectId: string) {
  const rows = await db
    .select({
      memoryId: schema.projectMemories.memoryId,
      writable: schema.projectMemories.writable,
      masterPromotion: schema.projectMemories.masterPromotion,
    })
    .from(schema.projectMemories)
    .where(eq(schema.projectMemories.projectId, projectId))
    .orderBy(asc(schema.projectMemories.priority));
  return Object.fromEntries(
    rows.map((row) => [
      row.memoryId,
      row.writable ? "working" : row.masterPromotion === "none" ? "reference" : row.masterPromotion,
    ]),
  );
}

/** The roles a template stores, by memory ID: null for a template saved before roles. */
async function readTemplateRoles(templateId: string) {
  const rows = await db
    .select({
      memoryId: schema.projectTemplateMemories.memoryId,
      role: schema.projectTemplateMemories.role,
      autoPromote: schema.projectTemplateMemories.autoPromote,
    })
    .from(schema.projectTemplateMemories)
    .where(eq(schema.projectTemplateMemories.templateId, templateId));
  return Object.fromEntries(
    rows.map((row) => [
      row.memoryId,
      row.role === "master" ? { role: row.role, autoPromote: row.autoPromote } : row.role,
    ]),
  );
}

async function createTemplateThroughApi(
  auth: GoSvcAuth,
  organizationSlug: string,
  body: Record<string, unknown>,
) {
  const response = await goSvcJson(
    auth,
    "POST",
    goSvcPath(auth, organizationSlug, "/project-templates"),
    body,
  );
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body.projectTemplate as { id: string }).id;
}

async function createProjectFromTemplate(
  auth: GoSvcAuth,
  organizationSlug: string,
  templateId: string,
) {
  const response = await goSvcJson(auth, "POST", goSvcPath(auth, organizationSlug, "/projects"), {
    name: `From template ${Date.now()}`,
    templateId,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body.project as { id: string }).id;
}

describe("translation memory roles", () => {
  useE2eBrowser();

  // @journey tm.approve.roles
  it(
    "sets each memory's role in project settings and on the memory's page",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "TM roles E2E");
      const memories = await seedProjectMemories(project);
      await signInMember(page, owner, "localization_manager");

      const auth = await openProjectMemories(page, project);

      // Every attached memory is listed with a link to its page; the Connected TMS one is marked.
      for (const memory of Object.values(memories)) {
        const row = memoryRow(page, memory.name);
        await row.waitFor({ state: "visible", timeout: 30_000 });
        expect(
          await row.getByRole("link", { name: memory.name, exact: true }).getAttribute("href"),
        ).toContain(`/translation-memories/${memory.id}`);
        await expectRowRole(row, "reference");
      }
      const externalRow = memoryRow(page, memories.external.name);
      await externalRow
        .getByText(uiText(panelMessages.external), { exact: true })
        .waitFor({ state: "visible" });
      expect(
        await memoryRow(page, memories.first.name)
          .getByText(uiText(panelMessages.external), { exact: true })
          .count(),
      ).toBe(0);

      // The Connected TMS memory and the archived memory cannot be made Master.
      expect(await isRoleOptionDisabled(page, externalRow, "master")).toBe(true);
      expect(
        await isRoleOptionDisabled(page, memoryRow(page, memories.archived.name), "master"),
      ).toBe(true);
      expect(
        await isRoleOptionDisabled(page, memoryRow(page, memories.second.name), "master"),
      ).toBe(false);

      // A Master with no Working memory: approvals have nowhere to stage.
      expect(await noWorkingWarning(page).count()).toBe(0);
      const masterRow = memoryRow(page, memories.second.name);
      await chooseRole(page, masterRow, "master");
      await expectStoredRole(project, memories.second, "master");
      const autoPromote = autoPromoteSwitch(masterRow);
      await autoPromote.waitFor({ state: "visible" });
      expect(await autoPromote.isChecked()).toBe(true);
      await noWorkingWarning(page).waitFor({ state: "visible", timeout: 15_000 });

      // A Working memory removes the warning, and is the only writable one.
      await chooseRole(page, memoryRow(page, memories.first.name), "working");
      await expectStoredRole(project, memories.first, "working");
      await noWorkingWarning(page).waitFor({ state: "hidden", timeout: 15_000 });

      // The third memory goes through Working and back to Reference.
      const thirdRow = memoryRow(page, memories.third.name);
      await chooseRole(page, thirdRow, "working");
      await expectStoredRole(project, memories.third, "working");
      await chooseRole(page, thirdRow, "reference");
      await expectStoredRole(project, memories.third, "reference");

      // Turning promotion off keeps the memory a Master, promoted by hand only.
      await autoPromote.click();
      await expectStoredRole(project, memories.second, "master", false);
      // Only the Master row has the switch.
      expect(await autoPromoteSwitch(memoryRow(page, memories.first.name)).count()).toBe(0);

      // After a reload, each row shows the role it was given.
      await openProjectMemories(page, project);
      await expectRowRole(memoryRow(page, memories.first.name), "working");
      await expectRowRole(memoryRow(page, memories.second.name), "master");
      await expectRowRole(memoryRow(page, memories.third.name), "reference");
      await expectRowRole(memoryRow(page, memories.archived.name), "reference");
      await expectRowRole(memoryRow(page, memories.external.name), "reference");
      expect(await autoPromoteSwitch(memoryRow(page, memories.second.name)).isChecked()).toBe(
        false,
      );
      expect(await listAttachments(auth, project)).toMatchObject({
        [memories.first.id]: { role: "working", writable: true },
        [memories.second.id]: { role: "master", writable: false, autoPromote: false },
        [memories.third.id]: { role: "reference", writable: false },
      });

      // The memory's own page changes the same attachment, and project settings follows.
      const memoryPage = await openMemoryProjectRow(page, project, memories.second);
      await expectRowRole(memoryPage.row, "master");
      await chooseRole(page, memoryPage.row, "reference");
      await saveMemoryProjects(memoryPage.dialog);
      await expectStoredRole(project, memories.second, "reference");
      await openProjectMemories(page, project);
      await expectRowRole(memoryRow(page, memories.second.name), "reference");

      // And the reverse.
      await chooseRole(page, memoryRow(page, memories.second.name), "master");
      await expectStoredRole(project, memories.second, "master");
      const reopened = await openMemoryProjectRow(page, project, memories.second);
      await expectRowRole(reopened.row, "master");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.approve.penalty
  it(
    "lowers the match scores of a memory with a penalty, in the editor too",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "TM penalty E2E");
      const SOURCE = "Go to checkout";
      const OLD_FRENCH = "Aller à la caisse";
      const TRUSTED_FRENCH = "Passer la commande";
      const stamp = Date.now();
      const old = await seedEditorMemory(
        project,
        { [SOURCE]: OLD_FRENCH },
        { name: `Old agency TM ${stamp}` },
      );
      await seedEditorMemory(
        project,
        { [`${SOURCE}!`]: TRUSTED_FRENCH },
        { name: `Trusted TM ${stamp}` },
      );
      const external = await seedRoleMemory(project.organizationId, {
        name: `Crowdin TM ${stamp}`,
        source: "external_tms",
      });
      await attachMemoryWithRole(project, external.id, "reference", { priority: 5 });
      const file = await seedSourceFile(project, `locales/penalty-${stamp}.json`, [
        { key: "cart.checkout", sourceText: SOURCE },
      ]);
      await signInMember(page, owner, "localization_manager");

      const auth = await openProjectMemories(page, project);
      const oldRow = memoryRow(page, `Old agency TM ${stamp}`);
      await choosePenalty(page, oldRow, 20);
      await vi.waitFor(async () => {
        expect((await listAttachments(auth, project))[old.id]).toMatchObject({
          matchPenalty: 20,
          role: "reference",
        });
      }, SAVED);
      // A memory in a connected TMS has no penalty to choose.
      expect(await penaltySelect(memoryRow(page, external.name)).count()).toBe(0);

      // A client that sends only a role keeps the penalty, and a penalty over 50 is refused.
      expect((await attachThroughApi(auth, project, old.id, { role: "master" })).status).toBe(200);
      expect((await listAttachments(auth, project))[old.id]).toMatchObject({
        matchPenalty: 20,
        role: "master",
      });
      expect(await attachThroughApi(auth, project, old.id, { matchPenalty: 51 })).toMatchObject({
        status: 400,
        body: { error: "invalid_match_penalty" },
      });

      // The exact match counts as 80%, under the close match of the trusted memory.
      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, SOURCE));
      await openEditorTool(page, "tm");
      const lowered = await waitForTmMatch(page, OLD_FRENCH);
      await matchPercent(lowered, 80).waitFor({ state: "visible" });
      await lowered
        .getByText(uiText(contentEditorIntelligencePanelMessages.matchPenalty, { penalty: 20 }), {
          exact: true,
        })
        .waitFor({ state: "visible" });
      const [first] = await tmMatchTexts(page);
      expect(first).toContain(TRUSTED_FRENCH);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.approve.roles
  it(
    "refuses roles the API cannot store, keeps roles for old clients, and lets a translator only look",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "TM roles API E2E");
      const memories = await seedProjectMemories(project);
      await signInMember(page, owner, "localization_manager");
      const auth = await openProjectMemories(page, project);

      // Neither the Connected TMS memory nor the archived one can be a Master through the API.
      // Both are refused before the role is read: neither can be edited at all.
      const external = await attachThroughApi(auth, project, memories.external.id, {
        role: "master",
      });
      expect(external).toMatchObject({
        status: 403,
        body: { error: "external_tms_memory_immutable" },
      });
      const archived = await attachThroughApi(auth, project, memories.archived.id, {
        role: "master",
      });
      expect(archived).toMatchObject({ status: 403, body: { error: "memory_action_archived" } });
      expect(await readAttachment(project.projectId, memories.external.id)).toEqual(
        storedRole("reference"),
      );
      expect(await readAttachment(project.projectId, memories.archived.id)).toEqual(
        storedRole("reference"),
      );

      // A writable Master and an unknown role are refused.
      expect(
        await attachThroughApi(auth, project, memories.first.id, {
          role: "master",
          writable: true,
        }),
      ).toMatchObject({ status: 400, body: { error: "invalid_memory_role" } });
      expect(
        await attachThroughApi(auth, project, memories.first.id, { role: "primary" }),
      ).toMatchObject({ status: 400, body: { error: "invalid_memory_role" } });
      expect(await readAttachment(project.projectId, memories.first.id)).toEqual(
        storedRole("reference"),
      );

      // An old client (Iris) sends only a priority: the Master stays a Master.
      expect(
        (await attachThroughApi(auth, project, memories.first.id, { role: "master" })).status,
      ).toBe(200);
      const priorityOnly = await attachThroughApi(auth, project, memories.first.id, {
        priority: 5,
      });
      expect(priorityOnly.status).toBe(200);
      expect(await readAttachment(project.projectId, memories.first.id)).toEqual(
        storedRole("master"),
      );
      // Responses still say whether the project writes to the memory.
      const listed = priorityOnly.body.projects as { projectId: string; writable: boolean }[];
      expect(listed.find((row) => row.projectId === project.projectId)).toMatchObject({
        writable: false,
        role: "master",
      });

      // `writable: true` from an old client makes even a Master the Working memory.
      const writable = await attachThroughApi(auth, project, memories.first.id, {
        writable: true,
      });
      expect(writable.status).toBe(200);
      expect(await readAttachment(project.projectId, memories.first.id)).toEqual(
        storedRole("working"),
      );
      expect(
        (writable.body.projects as { projectId: string; writable: boolean }[]).find(
          (row) => row.projectId === project.projectId,
        ),
      ).toMatchObject({ writable: true, role: "working" });
      await expectNoWritableMaster(project.projectId);

      // Make the second memory a Master for the translator to see.
      expect(
        (await attachThroughApi(auth, project, memories.second.id, { role: "master" })).status,
      ).toBe(200);

      // A translator sees each role but cannot change it, here or through the API.
      await signInMember(page, owner, "translator");
      const translatorAuth = await openProjectMemories(page, project);
      const workingRow = memoryRow(page, memories.first.name);
      await expectRowRole(workingRow, "working");
      expect(await roleSelect(workingRow).isDisabled()).toBe(true);
      const masterRow = memoryRow(page, memories.second.name);
      await expectRowRole(masterRow, "master");
      expect(await roleSelect(masterRow).isDisabled()).toBe(true);
      expect(await autoPromoteSwitch(masterRow).isDisabled()).toBe(true);
      expect(
        await attachThroughApi(translatorAuth, project, memories.second.id, { role: "reference" }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(await readAttachment(project.projectId, memories.second.id)).toEqual(
        storedRole("master"),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.approve.roles
  it(
    "gives new projects the roles their template picked, and keeps them when a project is saved as a template",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "TM roles template E2E");
      const stamp = Date.now();
      const working = await seedRoleMemory(project.organizationId, {
        name: `Tpl working ${stamp}`,
      });
      const master = await seedRoleMemory(project.organizationId, { name: `Tpl master ${stamp}` });
      const reference = await seedRoleMemory(project.organizationId, {
        name: `Tpl reference ${stamp}`,
      });
      await signInMember(page, owner, "localization_manager");
      const auth = await openProjectMemories(page, project);
      const { organizationSlug } = project;

      // A template with its locales, to which the settings page adds the memories and roles.
      const templateName = `Roles template ${stamp}`;
      const templateId = await createTemplateThroughApi(auth, organizationSlug, {
        name: templateName,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      });
      await openPage(
        page,
        organizationPath(organizationSlug, "/settings/project-templates"),
        "page-project-templates",
      );
      await waitForSettledPage(page);
      const templateRow = page
        .getByTestId("page-project-templates")
        .getByRole("listitem")
        .filter({ hasText: templateName });
      const dialog = await openDialog(
        page,
        templateRow.getByRole("button", {
          name: uiText(projectTemplatesPageContentMessages.edit),
          exact: true,
        }),
        uiText(projectTemplateDialogMessages.editTitle),
      );
      const memoryRole = (memory: Memory) =>
        dialog.getByRole("combobox", {
          name: uiText(memoryRoleSelectMessages.roleOf, { name: memory.name }),
          exact: true,
        });
      // The first memory that can take writes is Working; the next ones are Reference.
      await toggleProperties(
        dialog,
        uiText(projectTemplateDialogMessages.memoriesLabel),
        [working, master, reference].map(({ name }) => name),
      );
      const shownRole = (memory: Memory) => memoryRole(memory).innerText();
      expect(await shownRole(working)).toContain(uiText(memoryRoleSelectMessages.working));
      expect(await shownRole(reference)).toContain(uiText(memoryRoleSelectMessages.reference));
      await memoryRole(master).click();
      await page
        .getByRole("option", { name: uiPattern(memoryRoleSelectMessages.masterDescription) })
        .click();
      const autoPromote = dialog.getByRole("checkbox", {
        name: uiText(memoryRoleSelectMessages.autoPromote),
      });
      expect(await autoPromote.isChecked()).toBe(true);
      await autoPromote.click();
      await dialog
        .getByRole("button", { name: uiText(projectTemplateDialogMessages.save), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: 30_000 });
      await vi.waitFor(async () => {
        expect(await readTemplateRoles(templateId)).toEqual({
          [working.id]: "working",
          [master.id]: { role: "master", autoPromote: false },
          [reference.id]: "reference",
        });
      }, SAVED);

      // A project made from the template gets those roles.
      const fromTemplate = await createProjectFromTemplate(auth, organizationSlug, templateId);
      expect(await readProjectMemoryStates(fromTemplate)).toEqual({
        [working.id]: "working",
        [master.id]: "manual",
        [reference.id]: "reference",
      });
      await expectNoWritableMaster(fromTemplate);

      // Saving that project as a template keeps them.
      const copiedId = await createTemplateThroughApi(auth, organizationSlug, {
        name: `Copied roles ${stamp}`,
        fromProjectId: fromTemplate,
      });
      expect(await readTemplateRoles(copiedId)).toEqual({
        [working.id]: "working",
        [master.id]: { role: "master", autoPromote: false },
        [reference.id]: "reference",
      });

      // A template saved before roles makes its first memory Working and the others Reference.
      const legacyId = await createTemplateThroughApi(auth, organizationSlug, {
        name: `Before roles ${stamp}`,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        memoryIds: [master.id, reference.id],
      });
      expect(await readTemplateRoles(legacyId)).toEqual({
        [master.id]: null,
        [reference.id]: null,
      });
      const fromLegacy = await createProjectFromTemplate(auth, organizationSlug, legacyId);
      expect(await readProjectMemoryStates(fromLegacy)).toEqual({
        [master.id]: "working",
        [reference.id]: "reference",
      });

      // A Master archived after the template was saved: the project is still created, and the
      // memory is only a Reference.
      const archivedMaster = await seedRoleMemory(project.organizationId, {
        name: `Tpl archived ${stamp}`,
      });
      const archivingId = await createTemplateThroughApi(auth, organizationSlug, {
        name: `Archived master ${stamp}`,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        memoryIds: [working.id, archivedMaster.id],
        memoryRoles: {
          [working.id]: { role: "working" },
          [archivedMaster.id]: { role: "master", autoPromote: true },
        },
      });
      await db
        .update(schema.memories)
        .set({ status: "archived" })
        .where(eq(schema.memories.id, archivedMaster.id));
      const fromArchiving = await createProjectFromTemplate(auth, organizationSlug, archivingId);
      expect(await readProjectMemoryStates(fromArchiving)).toEqual({
        [working.id]: "working",
        [archivedMaster.id]: "reference",
      });
    },
    TEST_TIMEOUT_MS,
  );
});
