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

import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { tmImportAttemptDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-attempt-detail.messages";
import { tmEntryExplorerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-entry-explorer.messages";
import { tmProjectsDialogMessages as projectsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-projects-dialog.messages";
import { translationMemoryDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";
import { translationMemoriesPageContentMessages as createMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-page-content.messages";
import { translationMemoriesPageViewMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-page-view.messages";
import { translationMemoriesTableMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-table.messages";
import {
  contentEditorEditorPanelMessages,
  contentEditorSideBySidePanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { fileDropAreaMessages } from "@/components/ui/file-drop-area.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openDialog,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  readTranslations,
  SAVED,
  seedSourceFile,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  openEditorTool,
  SHOWN,
  targetBox,
  targetText,
  tmMatch,
  toolPanel,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import {
  callGoSvc,
  captureGoSvcAuth,
  failNextGoSvcRequest,
  goSvcOrgUrl,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  csvFile,
  readMemoryEntries,
  seedMemory,
  seedMemoryEntries,
  waitForMemoryImport,
  waitForPathId,
} from "../helpers/library-fixture";
import {
  entryRow,
  importEntriesButton,
  openMemoryPage,
  readAttempt,
  snapshotEntries,
} from "../helpers/translation-memory-fixture";
import {
  addMemoryProject,
  addProjectButton,
  memoryProjectRow,
  openMemoryProjects,
  priorityButton,
  removeMemoryProject,
  saveMemoryProjects,
  saveProjectsButton,
} from "../helpers/memory-projects-dialog";
import { attachMemoryWithRole, readAttachment, storedRole } from "../helpers/memory-role-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const STRING_KEY = "setup.greeting";

/**
 * Three projects from English to French, A and B with the same string in a file each, in a new
 * workspace. Signs in as a localization manager of it.
 */
async function provisionWorld() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const suffix = randomUUID().slice(0, 8);
  const projectA = await provisionNativeProjectFixture(owner, "Memory target A");
  const projectB = await provisionNativeProjectFixture(owner, "Memory target B");
  const projectC = await provisionNativeProjectFixture(owner, "Memory target C");
  const sourceText = `Welcome aboard the ${suffix} ferry`;
  const strings = [{ key: STRING_KEY, sourceText }];
  const fileA = await seedSourceFile(projectA, `locales/setup-a-${suffix}.json`, strings);
  const fileB = await seedSourceFile(projectB, `locales/setup-b-${suffix}.json`, strings);
  const { userId: managerUserId } = await signInMember(page, owner, "localization_manager");
  return {
    page,
    slug: projectA.organizationSlug,
    organizationId: projectA.organizationId,
    managerUserId,
    suffix,
    projectA,
    projectB,
    projectC,
    fileA,
    fileB,
    sourceText,
    targetText: `Bienvenue à bord du ferry ${suffix}`,
  };
}

type World = Awaited<ReturnType<typeof provisionWorld>>;

/** A memory holding the approved translation of the string that projects A and B share. */
async function seedFilledMemory(world: World) {
  const memory = await seedMemory(world.organizationId, `Setup memory ${world.suffix}`);
  await seedMemoryEntries(memory.id, { [world.sourceText]: world.targetText });
  return memory;
}

/** Every translation memory of a workspace, by name. */
async function readMemories(organizationId: string) {
  const rows = await db
    .select({
      name: schema.memories.name,
      description: schema.memories.description,
      source: schema.memories.source,
      status: schema.memories.status,
      createdByUserId: schema.memories.createdByUserId,
    })
    .from(schema.memories)
    .where(eq(schema.memories.organizationId, organizationId));
  return rows.toSorted((left, right) => left.name.localeCompare(right.name));
}

/** The projects a memory is attached to, one entry per stored link, sorted. */
async function readMemoryProjectIds(memoryId: string) {
  const rows = await db
    .select({ projectId: schema.projectMemories.projectId })
    .from(schema.projectMemories)
    .where(eq(schema.projectMemories.memoryId, memoryId));
  return rows.map((row) => row.projectId).sort();
}

/** The memories of a project, first the one that wins. */
async function readMemoryOrder(project: NativeProjectFixture) {
  const rows = await db
    .select({ memoryId: schema.projectMemories.memoryId })
    .from(schema.projectMemories)
    .where(eq(schema.projectMemories.projectId, project.projectId))
    .orderBy(asc(schema.projectMemories.priority));
  return rows.map((row) => row.memoryId);
}

/**
 * The translations the editor's lookup offers for the shared string in a project. It holds exactly
 * the matches of the memories attached to that project.
 */
async function readMatches(auth: GoSvcAuth, world: World, project: NativeProjectFixture) {
  const response = await callGoSvc(
    auth,
    "POST",
    goSvcOrgUrl(
      auth,
      world.slug,
      "projects",
      project.projectId,
      "files",
      "detail",
      "cat",
      "concordance",
    ),
    { sourceLocale: "en-US", targetLocale: "fr-FR", sourceText: world.sourceText },
  );
  expect(response.status, response.text).toBe(200);
  const body = JSON.parse(response.text) as {
    concordance: { translationMemoryMatches: { targetText: string }[] };
  };
  return body.concordance.translationMemoryMatches.map((match) => match.targetText);
}

/** Checks that, of the three projects, only these are offered the memory's translation. */
async function expectMatchesOnlyIn(
  auth: GoSvcAuth,
  world: World,
  receiving: NativeProjectFixture[],
) {
  for (const project of [world.projectA, world.projectB, world.projectC]) {
    expect(await readMatches(auth, world, project), project.projectName).toEqual(
      receiving.includes(project) ? [world.targetText] : [],
    );
  }
}

/** Opens the shared string of a project in the editor, with the TM tab showing. */
async function openStringWithTm(world: World, project: NativeProjectFixture, sourcePath: string) {
  await openContentEditor(world.page, project, sourcePath);
  const row = editorRow(world.page, world.sourceText);
  await openRow(row);
  await openEditorTool(world.page, "tm");
  return row;
}

/** Waits until the TM tab says the open string has no match. */
async function expectNoTmMatch(world: World) {
  await toolPanel(world.page, "tm")
    .getByText(uiText(contentEditorSideBySidePanelMessages.noTmMatches), { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await tmMatch(world.page, world.targetText).count()).toBe(0);
}

async function expectToast(page: Page, text: string) {
  await page
    .getByText(text, { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// Creating a memory
// ---------------------------------------------------------------------------------------------

function memoriesPath(world: World) {
  return organizationPath(world.slug, "/translation-memories");
}

/** Opens the translation memories page and its create dialog. */
async function openCreateDialog(world: World) {
  const { page } = world;
  await openPage(page, memoriesPath(world), "page-translation-memories");
  await dismissUpdateAnnouncer(page, 1_000);
  return openDialog(
    page,
    page
      .getByTestId("page-translation-memories")
      .getByRole("button", { name: uiText(listMessages.createMemory), exact: true })
      .first(),
    uiText(listMessages.createDialogTitle),
  );
}

function nameBox(dialog: Locator) {
  return dialog.getByPlaceholder(uiText(listMessages.namePlaceholder), { exact: true });
}

function chooseFile(dialog: Locator, file: ReturnType<typeof csvFile>) {
  return dialog.locator('input[type="file"]').setInputFiles(file);
}

function submitCreate(dialog: Locator) {
  return dialog
    .getByRole("button", { name: uiText(listMessages.createMemory), exact: true })
    .click();
}

function setupCsv(world: World, name: string) {
  return csvFile(name, [
    "source_locale,target_locale,source_text,target_text",
    `en-US,fr-FR,${world.sourceText},${world.targetText}`,
  ]);
}

/** Waits for the report of the import a new memory starts with, and returns that import. */
async function waitForImportReport(page: Page) {
  const attemptId = await waitForPathId(page, /\/translation-memories\/[^/]+\/imports\/[^/]+$/);
  await page
    .getByTestId("page-translation-memory-import")
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await waitForMemoryImport(attemptId, ["preview_completed", "failed"])).toEqual({
    status: "preview_completed",
    failureCode: null,
  });
  return readAttempt(attemptId);
}

// ---------------------------------------------------------------------------------------------
// Attaching projects
// ---------------------------------------------------------------------------------------------

function noProjectsText(dialog: Locator) {
  return dialog.getByText(uiText(projectsMessages.empty), { exact: true });
}

/** Checks which of the three projects the dialog offers to add. */
async function expectOffered(world: World, dialog: Locator, offered: NativeProjectFixture[]) {
  await vi.waitFor(async () => {
    for (const project of [world.projectA, world.projectB, world.projectC]) {
      expect(await addProjectButton(dialog, project).count(), project.projectName).toBe(
        offered.includes(project) ? 1 : 0,
      );
    }
  }, SHOWN);
}

describe("setting up a translation memory", () => {
  useE2eBrowser();

  // @journey tm.create
  it(
    "HL-1756: creates an empty memory with a name and description, and lists it after a reload",
    async () => {
      const world = await provisionWorld();
      const { page } = world;
      const name = `Ferry memory ${world.suffix}`;
      const description = `Use for ferry strings ${world.suffix}`;

      const dialog = await openCreateDialog(world);
      await nameBox(dialog).fill(name);
      await dialog
        .getByPlaceholder(uiText(listMessages.descriptionPlaceholder), { exact: true })
        .fill(description);
      await submitCreate(dialog);
      await expectToast(page, uiText(createMessages.memoryCreated));

      // It opens the new memory, with no entries and no projects.
      const memoryId = await waitForPathId(page, /\/translation-memories\/[^/]+$/);
      const memoryPage = page.getByTestId("page-translation-memory");
      await memoryPage.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await memoryPage.getByRole("heading", { name, exact: true }).waitFor({ state: "visible" });
      await memoryPage.getByText(description, { exact: true }).waitFor({ state: "visible" });
      await memoryPage
        .getByText(uiText(tmEntryExplorerMessages.emptyNoFilters), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await memoryPage
        .getByRole("button", { name: uiText(detailMessages.projectUsageCount, { count: 0 }) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      expect(await readMemories(world.organizationId)).toEqual([
        {
          name,
          description,
          source: "native",
          status: "active",
          createdByUserId: world.managerUserId,
        },
      ]);
      expect(await readMemoryEntries(memoryId)).toEqual([]);
      expect(await readMemoryProjectIds(memoryId)).toEqual([]);

      await openPage(page, memoriesPath(world), "page-translation-memories");
      const row = page
        .getByRole("row")
        .filter({ has: page.getByRole("link", { name, exact: true }) });
      await row.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await row.getByText(description, { exact: true }).waitFor({ state: "visible" });
      await row
        .getByText(uiText(translationMemoriesTableMessages.noProjectsAssigned), { exact: true })
        .waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.create
  it(
    "HL-1756: creates a memory from a file, names it after the file, and opens the import report",
    async () => {
      const world = await provisionWorld();
      const { page } = world;
      const name = `Ferry strings ${world.suffix}`;

      const dialog = await openCreateDialog(world);
      await chooseFile(dialog, setupCsv(world, `${name}.csv`));
      await vi.waitFor(async () => expect(await nameBox(dialog).inputValue()).toBe(name), SHOWN);
      await submitCreate(dialog);
      await expectToast(page, uiText(createMessages.memoryCreatedAndImported));

      const attempt = await waitForImportReport(page);
      expect(await readMemories(world.organizationId)).toMatchObject([
        { name, description: "", source: "native", status: "active" },
      ]);
      expect(new URL(page.url()).pathname).toContain(`/translation-memories/${attempt.memoryId}/`);
      // The report is a preview: the memory is empty until the import is confirmed.
      expect(await readMemoryEntries(attempt.memoryId)).toEqual([]);

      await importEntriesButton(page).click({ timeout: 60_000 });
      expect(
        await waitForMemoryImport(attempt.id, ["completed", "partially_successful", "failed"]),
      ).toEqual({ status: "completed", failureCode: null });
      expect(await readMemoryEntries(attempt.memoryId)).toEqual([
        `en-US>fr-FR: ${world.sourceText} → ${world.targetText} (pending)`,
      ]);
      expect(await readMemoryProjectIds(attempt.memoryId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.create.refused
  it(
    "HL-1756: creates nothing for a blank name or a file of the wrong type, until both are right",
    async () => {
      const world = await provisionWorld();
      const { page } = world;
      const createPath = `/v1/orgs/${world.slug}/translation-memories`;
      const createRequests: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname === createPath) {
          createRequests.push(request.url());
        }
      });

      let dialog!: Locator;
      const auth = await captureGoSvcAuth(page, /\/translation-memories$/, async () => {
        dialog = await openCreateDialog(world);
      });

      // A name of only spaces, without a file.
      await nameBox(dialog).fill("   ");
      await submitCreate(dialog);
      await dialog
        .getByText(uiText(createMessages.nameRequired), { exact: true })
        .waitFor({ state: "visible" });
      const blank = await callGoSvc(
        auth,
        "POST",
        goSvcOrgUrl(auth, world.slug, "translation-memories"),
        { name: "   " },
      );
      expect(blank.status, blank.text).toBe(400);

      // A good name with a file that is not a memory.
      const name = `Ferry memory ${world.suffix}`;
      await nameBox(dialog).fill(name);
      await chooseFile(dialog, {
        name: "ferry-notes.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 not a translation memory"),
      });
      await submitCreate(dialog);
      await dialog
        .getByText(uiText(createMessages.importFileInvalid), { exact: true })
        .waitFor({ state: "visible" });
      await dialog.waitFor({ state: "visible" });
      expect(createRequests, "the dialog asked for no memory").toEqual([]);
      expect(await readMemories(world.organizationId)).toEqual([]);

      // The right file goes through, and the memory keeps the name that was typed.
      await dialog
        .getByRole("button", {
          name: uiText(fileDropAreaMessages.removeFile, { name: "ferry-notes.pdf" }),
          exact: true,
        })
        .click();
      await chooseFile(dialog, setupCsv(world, "ferry-strings.csv"));
      await submitCreate(dialog);
      await waitForImportReport(page);
      await page
        .getByRole("button", { name: uiText(tmImportAttemptDetailMessages.importEntries) })
        .waitFor({ state: "visible", timeout: 60_000 });
      expect(createRequests).toHaveLength(1);
      expect(await readMemories(world.organizationId)).toMatchObject([{ name }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.assign
  it(
    "HL-1756: gives matches to an attached project only, and keeps its translations when detached",
    async () => {
      const world = await provisionWorld();
      const { page, projectA, projectB, fileA, fileB } = world;
      const memory = await seedFilledMemory(world);
      const entries = await snapshotEntries(memory.id);

      const auth = await openMemoryPage(page, world.slug, memory.id);
      await expectMatchesOnlyIn(auth, world, []);
      const attachDialog = await openMemoryProjects(page, memory.name, 0);
      await noProjectsText(attachDialog).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await addMemoryProject(attachDialog, projectA);
      await saveMemoryProjects(attachDialog);
      expect(await readMemoryProjectIds(memory.id)).toEqual([projectA.projectId]);
      await expectMatchesOnlyIn(auth, world, [projectA]);

      // A translator of project A gets the match, and saves it as the translation.
      const row = await openStringWithTm(world, projectA, fileA.sourcePath);
      await waitForTmMatch(page, world.targetText);
      await targetBox(row).click();
      await page.keyboard.press("Alt+Digit1");
      await vi.waitFor(async () => expect(await targetText(row)).toBe(world.targetText), SHOWN);
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
      const translated = { [STRING_KEY]: { text: world.targetText, status: "draft" } };
      await vi.waitFor(
        async () => expect(await readTranslations(projectA.projectId)).toEqual(translated),
        SAVED,
      );

      // The same string in project B has none.
      await openStringWithTm(world, projectB, fileB.sourcePath);
      await expectNoTmMatch(world);

      await openMemoryPage(page, world.slug, memory.id);
      const detachDialog = await openMemoryProjects(page, memory.name, 1);
      await removeMemoryProject(detachDialog, projectA);
      await saveMemoryProjects(detachDialog);
      expect(await readMemoryProjectIds(memory.id)).toEqual([]);
      await expectMatchesOnlyIn(auth, world, []);

      // The memory keeps its entry, and project A keeps the translation it took from it.
      expect(await snapshotEntries(memory.id)).toEqual(entries);
      expect(await readTranslations(projectA.projectId)).toEqual(translated);
      await openMemoryPage(page, world.slug, memory.id);
      await entryRow(page, world.sourceText).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const detachedRow = await openStringWithTm(world, projectA, fileA.sourcePath);
      await expectNoTmMatch(world);
      expect(await targetText(detachedRow)).toBe(world.targetText);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.assign
  it(
    "HL-1756: never offers a project that is already attached, and offers it again once removed",
    async () => {
      const world = await provisionWorld();
      const { page, projectA, projectB, projectC } = world;
      const memory = await seedFilledMemory(world);
      await attachMemory(projectA, memory.id);

      await openMemoryPage(page, world.slug, memory.id);
      const dialog = await openMemoryProjects(page, memory.name, 1);
      await memoryProjectRow(dialog, projectA).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await expectOffered(world, dialog, [projectB, projectC]);

      // The offer follows the changes that are not saved yet.
      await removeMemoryProject(dialog, projectA);
      await expectOffered(world, dialog, [projectA, projectB, projectC]);
      await addMemoryProject(dialog, projectB);
      await expectOffered(world, dialog, [projectA, projectC]);
      expect(await readMemoryProjectIds(memory.id)).toEqual([projectA.projectId]);
      await saveMemoryProjects(dialog);
      expect(await readMemoryProjectIds(memory.id)).toEqual([projectB.projectId]);

      // A search finds projects by name.
      const searched = await openMemoryProjects(page, memory.name, 1);
      await searched
        .getByLabel(uiText(projectsMessages.search), { exact: true })
        .fill(projectC.projectName);
      await expectOffered(world, searched, [projectC]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.assign.order
  it(
    "HL-1629: puts a memory first in one project, keeps it after a reload, and drops it on Cancel",
    async () => {
      const world = await provisionWorld();
      const { page, projectA, projectB } = world;
      const memory = await seedFilledMemory(world);
      const brand = await seedMemory(world.organizationId, `Brand memory ${world.suffix}`);
      const brandTarget = `Bienvenue sur le ferry ${world.suffix}`;
      await seedMemoryEntries(brand.id, { [world.sourceText]: brandTarget });
      for (const project of [projectA, projectB]) {
        await attachMemoryWithRole(project, brand.id, "reference", { priority: 0 });
        await attachMemoryWithRole(project, memory.id, "working", { priority: 1 });
      }

      const auth = await openMemoryPage(page, world.slug, memory.id);
      expect(await readMatches(auth, world, projectA)).toEqual([brandTarget, world.targetText]);

      /** Opens project A's order in the dialog and moves the memory to the top. */
      const moveToTop = async (dialog: Locator) => {
        const row = memoryProjectRow(dialog, projectA);
        await priorityButton(row, 2, 2).click({ timeout: UI_TIMEOUT_MS });
        await row
          .getByRole("button", {
            name: uiText(projectsMessages.moveUp, { name: memory.name }),
            exact: true,
          })
          .click();
        await priorityButton(row, 1, 2).waitFor({ state: "visible" });
      };

      // Cancel drops the new order.
      const cancelled = await openMemoryProjects(page, memory.name, 2);
      await moveToTop(cancelled);
      await cancelled
        .getByRole("button", { name: uiText(projectsMessages.cancel), exact: true })
        .click();
      await cancelled.waitFor({ state: "hidden" });
      expect(await readMemoryOrder(projectA)).toEqual([brand.id, memory.id]);

      const dialog = await openMemoryProjects(page, memory.name, 2);
      await moveToTop(dialog);
      await saveMemoryProjects(dialog);
      expect(await readMemoryOrder(projectA)).toEqual([memory.id, brand.id]);
      expect(await readMemoryOrder(projectB)).toEqual([brand.id, memory.id]);

      // The new order decides which equal match comes first, in that project only.
      expect(await readMatches(auth, world, projectA)).toEqual([world.targetText, brandTarget]);
      expect(await readMatches(auth, world, projectB)).toEqual([brandTarget, world.targetText]);

      await openMemoryPage(page, world.slug, memory.id);
      const reopened = await openMemoryProjects(page, memory.name, 2);
      await priorityButton(memoryProjectRow(reopened, projectA), 1, 2).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await priorityButton(memoryProjectRow(reopened, projectB), 2, 2).waitFor({
        state: "visible",
      });
      expect(await readAttachment(projectA.projectId, memory.id)).toEqual(storedRole("working"));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.assign.failed
  it(
    "HL-1629: saves nothing when someone else changed the projects, and loads them again",
    async () => {
      const world = await provisionWorld();
      const { page, projectA, projectB } = world;
      const memory = await seedFilledMemory(world);
      const other = await seedMemory(world.organizationId, `Other memory ${world.suffix}`);
      const late = await seedMemory(world.organizationId, `Late memory ${world.suffix}`);
      await attachMemoryWithRole(projectA, other.id, "reference", { priority: 0 });
      await attachMemoryWithRole(projectA, memory.id, "reference", { priority: 1 });

      await openMemoryPage(page, world.slug, memory.id);
      const dialog = await openMemoryProjects(page, memory.name, 1);
      await addMemoryProject(dialog, projectB);
      const row = memoryProjectRow(dialog, projectA);
      await priorityButton(row, 2, 2).click();
      await row
        .getByRole("button", {
          name: uiText(projectsMessages.moveUp, { name: memory.name }),
          exact: true,
        })
        .click();
      // Someone attaches a third memory to project A while the dialog is open.
      await attachMemoryWithRole(projectA, late.id, "reference", { priority: 2 });

      await saveProjectsButton(dialog).click();
      await expectToast(page, uiText(projectsMessages.stale));
      await priorityButton(row, 2, 3).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await memoryProjectRow(dialog, projectB).count()).toBe(0);
      expect(await readMemoryProjectIds(memory.id)).toEqual([projectA.projectId]);
      expect(await readMemoryOrder(projectA)).toEqual([other.id, memory.id, late.id]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.assign.failed
  it(
    "HL-1756: shows an error when saving fails, changes nothing, keeps the changes, and can be retried",
    async () => {
      const world = await provisionWorld();
      const { page, projectA, projectB } = world;
      const memory = await seedFilledMemory(world);
      await attachMemory(projectB, memory.id);
      const projectsPath = `/v1/orgs/${world.slug}/translation-memories/${memory.id}/projects`;

      const auth = await openMemoryPage(page, world.slug, memory.id);
      const dialog = await openMemoryProjects(page, memory.name, 1);
      await addMemoryProject(dialog, projectA);
      await removeMemoryProject(dialog, projectB);

      const failure = `E2E projects failure ${world.suffix}`;
      const failSave = await failNextGoSvcRequest(page, "PUT", projectsPath, failure);
      try {
        await saveProjectsButton(dialog).click();
        await expectToast(page, failure);
        expect(failSave.wasFailed()).toBe(true);
      } finally {
        await failSave.stop();
      }
      expect(await readMemoryProjectIds(memory.id)).toEqual([projectB.projectId]);
      await expectMatchesOnlyIn(auth, world, [projectB]);

      // The dialog keeps both changes, so pressing Save again is the retry.
      expect(await memoryProjectRow(dialog, projectA).isVisible()).toBe(true);
      expect(await memoryProjectRow(dialog, projectB).count()).toBe(0);
      await saveMemoryProjects(dialog);
      expect(await readMemoryProjectIds(memory.id)).toEqual([projectA.projectId]);
      await expectMatchesOnlyIn(auth, world, [projectA]);
    },
    TEST_TIMEOUT_MS,
  );
});
