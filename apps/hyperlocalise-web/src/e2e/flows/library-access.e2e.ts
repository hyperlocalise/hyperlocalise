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
import { glossaryConceptEditorMessages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import { glossaryActivityFeedMessages } from "@/packages/glossaries/tracking-glossary-changes/glossary-activity-feed.messages";
import { exportGlossaryDialogMessages } from "@/packages/glossaries/exchanging-terms/export-glossary-dialog.messages";
import { lockedMessages } from "@/components/ui/locked.messages";
import { glossaryHeaderMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import { randomUUID } from "node:crypto";

import type { BrowserContext, Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { glossaryConceptListMessages } from "@/packages/glossaries/browsing-concepts/glossary-concept-list.messages";
import { glossaryProjectsDialogMessages as projectsMessages } from "@/packages/glossaries/editing-glossaries/glossary-projects-dialog.messages";
import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossaryHistoryPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-history-page.messages";
import { glossaryRunMessages } from "@/packages/glossaries/exchanging-terms/glossary-runs.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  attachGlossary,
  callGoSvc,
  captureGoSvcAuth,
  countGlossaryRuns,
  goSvcOrgUrl,
  readConceptTermIds,
  readGlossaryName,
  readGlossaryProjectIds,
  seedCompletedExport,
  seedCompletedImport,
  signInSeparately,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  chooseMenuItem,
  createTeam,
  IMPORT_WORK,
  localIds,
  moveToTeam,
  readGlossary,
  seedGlossary,
  seedMemory,
  seedMemoryEntries,
  setProjectTeam,
  waitForPathId,
} from "../helpers/library-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import { chooseExportFormat } from "../helpers/glossary-interchange-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const GLOSSARY_TERM = "tableau de bord confidentiel";
const MEMORY_TARGET = "Rapport trimestriel confidentiel";

type Library = {
  owner: EmulatorIdentity;
  glossary: { id: string; name: string };
  memory: { id: string; name: string };
};

/**
 * A workspace with two teams. Its team glossary belongs to the first team, and its memory is
 * attached to a project of the first team.
 */
async function provisionTeamLibrary(page: Page) {
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(page, owner);
  const { organizationId } = await localIds(owner);
  const ownTeamId = await createTeam(organizationId, "Marketing E2E");
  const otherTeamId = await createTeam(organizationId, "Support E2E");

  const glossary = await seedGlossary(organizationId, {
    name: `Team glossary ${Date.now()}`,
    teamId: ownTeamId,
    concepts: { dashboard: { "en-US": "dashboard", "fr-FR": GLOSSARY_TERM } },
  });
  const project = await provisionNativeProjectFixture(owner, "Team library E2E");
  await setProjectTeam(project.projectId, ownTeamId);
  const memory = await seedMemory(organizationId, `Team memory ${Date.now()}`);
  await seedMemoryEntries(memory.id, { "Quarterly report": MEMORY_TARGET });
  await attachMemory(project, memory.id);

  return { owner, glossary, memory, ownTeamId, otherTeamId };
}

/** Signs in as a new translator of the workspace who is only in this team. */
async function signInAsTeamTranslator(page: Page, owner: EmulatorIdentity, teamId: string) {
  await page.context().clearCookies();
  const member = await provisionWorkspaceMember(owner, "translator");
  await loginAsIdentity(page, member);
  // After the first sign-in, so their row exists. It also undoes any default team they got.
  await moveToTeam((await localIds(member)).userId, teamId);
  return member;
}

function glossaryPath(slug: string, glossaryId: string) {
  return organizationPath(slug, `/glossaries/${glossaryId}`);
}

function memoryPath(slug: string, memoryId: string) {
  return organizationPath(slug, `/translation-memories/${memoryId}`);
}

/** Opens a link and waits for the page's "not found" message. */
async function expectNotFound(page: Page, path: string, notFound: string) {
  await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
  // The page retries a failed request a few times before it gives up.
  await page.getByText(notFound, { exact: true }).waitFor({ state: "visible", timeout: 60_000 });
}

/** Fails when the page shows any of the library's names or content. */
async function expectNothingShown(page: Page, library: Library) {
  await waitForSettledPage(page);
  const body = await page.locator("body").innerText();
  for (const hidden of [library.glossary.name, GLOSSARY_TERM, library.memory.name, MEMORY_TARGET]) {
    expect(body).not.toContain(hidden);
  }
}

describe("glossary and translation memory access", () => {
  useE2eBrowser();

  let library: Awaited<ReturnType<typeof provisionTeamLibrary>>;

  beforeAll(async () => {
    library = await provisionTeamLibrary(getE2ePage());
  }, TEST_TIMEOUT_MS);

  // @journey term.access
  it(
    "opens the team's glossary and memory for a translator of that team",
    async () => {
      const page = getE2ePage();
      const member = await signInAsTeamTranslator(page, library.owner, library.ownTeamId);
      const slug = member.organizationSlug;

      await openPage(page, glossaryPath(slug, library.glossary.id), "page-glossary");
      await page
        .getByRole("heading", { name: library.glossary.name })
        .waitFor({ state: "visible", timeout: 30_000 });

      await openPage(page, memoryPath(slug, library.memory.id), "page-translation-memory");
      await page
        .getByRole("heading", { name: library.memory.name })
        .waitFor({ state: "visible", timeout: 30_000 });
      await page.getByText(MEMORY_TARGET).first().waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.access
  it(
    "hides the glossary and memory of another team, in lists and by direct link",
    async () => {
      const page = getE2ePage();
      const member = await signInAsTeamTranslator(page, library.owner, library.otherTeamId);
      const slug = member.organizationSlug;

      await openPage(page, organizationPath(slug, "/glossaries"), "page-glossaries");
      await expectNothingShown(page, library);
      await openPage(
        page,
        organizationPath(slug, "/translation-memories"),
        "page-translation-memories",
      );
      await expectNothingShown(page, library);

      await expectNotFound(
        page,
        glossaryPath(slug, library.glossary.id),
        uiText(glossaryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);
      await expectNotFound(
        page,
        memoryPath(slug, library.memory.id),
        uiText(translationMemoryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.access
  it(
    "hides them from an admin of another workspace, by link in either workspace",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const outsider = await provisionWorkspaceIdentity();
      await loginAsIdentity(page, outsider);
      const ownSlug = outsider.organizationSlug;

      // An admin sees every glossary and memory of their own workspace, but none of another's.
      await expectNotFound(
        page,
        glossaryPath(ownSlug, library.glossary.id),
        uiText(glossaryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);
      await expectNotFound(
        page,
        memoryPath(ownSlug, library.memory.id),
        uiText(translationMemoryDetailPageContentMessages.notFound),
      );
      await expectNothingShown(page, library);

      // A link into the other workspace sends them to choose one of their own.
      for (const path of [
        glossaryPath(library.owner.organizationSlug, library.glossary.id),
        memoryPath(library.owner.organizationSlug, library.memory.id),
      ]) {
        await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForURL((url) => url.pathname === "/auth/select-organization", {
          timeout: 30_000,
        });
        await expectNothingShown(page, library);
      }
    },
    TEST_TIMEOUT_MS,
  );
});

// ---------------------------------------------------------------------------------------------
// HL-1394: glossary write permissions and protected downloads
// ---------------------------------------------------------------------------------------------

const glossaryMessages = glossaryDetailPageContentMessages;
const tableMessages = glossaryConceptListMessages;
const runMessages = glossaryRunMessages;
const historyMessages = glossaryHistoryPageMessages;
/** go-svc caches glossary reads for a short while, so a change can take a moment to show. */
const STORED = { timeout: 60_000, interval: 1_000 };

type Session = { context: BrowserContext; page: Page };

/**
 * A workspace with a team glossary of one concept, attached to a project of that team, with a
 * completed Replace all import (backup and one diagnostic) and a completed export. A second team
 * has a glossary of its own with the same kind of runs. Its manager, a view-only member of the
 * first team and an admin of another workspace each sign in in a browser context of their own.
 */
async function provisionProtectedGlossary() {
  const suffix = randomUUID().slice(0, 8);
  const owner = await provisionWorkspaceIdentity();
  await loginAsIdentity(getE2ePage(), owner);
  const { organizationId } = await localIds(owner);
  const teamId = await createTeam(organizationId, "Glossary writers E2E");
  const otherTeamId = await createTeam(organizationId, "Glossary others E2E");

  const manager = await provisionWorkspaceMember(owner, "localization_manager");
  const reader = await provisionWorkspaceMember(owner, "member");
  const outsider = await provisionWorkspaceIdentity();
  const sessions = {
    manager: await signInSeparately(manager),
    reader: await signInSeparately(reader),
    outsider: await signInSeparately(outsider),
  };
  // After their first sign-in, so their rows exist.
  await moveToTeam((await localIds(manager)).userId, teamId);
  await moveToTeam((await localIds(reader)).userId, teamId);

  const secrets = {
    name: `Protected glossary ${suffix}`,
    source: `Velquarion${suffix}`,
    target: `Velquarion-cible-${suffix}`,
    updated: `Velquarion-modifie-${suffix}`,
    importFile: `private-terms-${suffix}.tbx`,
    diagnostic: `Private diagnostic for row 7 ${suffix}`,
    exportFile: `private-export-${suffix}.csv`,
  };
  const glossary = await seedGlossary(organizationId, {
    name: secrets.name,
    teamId,
    concepts: { [secrets.source]: { "en-US": secrets.source, "fr-FR": secrets.target } },
  });
  const { conceptId, termIds } = await readConceptTermIds(glossary.id);
  const project = await provisionNativeProjectFixture(owner, "Protected glossary E2E");
  await setProjectTeam(project.projectId, teamId);
  await attachGlossary(project, glossary.id);
  const spareProject = await provisionNativeProjectFixture(owner, "Spare glossary project E2E");
  await setProjectTeam(spareProject.projectId, teamId);
  const runs = {
    importId: await seedCompletedImport(
      { organizationId, glossaryId: glossary.id },
      { sourceFilename: secrets.importFile, diagnostic: secrets.diagnostic },
    ),
    exportId: await seedCompletedExport(
      { organizationId, glossaryId: glossary.id },
      secrets.exportFile,
    ),
  };

  const otherSecrets = {
    name: `Other team glossary ${suffix}`,
    importFile: `other-terms-${suffix}.tbx`,
    diagnostic: `Other diagnostic ${suffix}`,
    exportFile: `other-export-${suffix}.csv`,
  };
  const otherGlossary = await seedGlossary(organizationId, {
    name: otherSecrets.name,
    teamId: otherTeamId,
    concepts: { [`Other${suffix}`]: { "en-US": `Other${suffix}` } },
  });
  const otherRuns = {
    importId: await seedCompletedImport(
      { organizationId, glossaryId: otherGlossary.id },
      { sourceFilename: otherSecrets.importFile, diagnostic: otherSecrets.diagnostic },
    ),
    exportId: await seedCompletedExport(
      { organizationId, glossaryId: otherGlossary.id },
      otherSecrets.exportFile,
    ),
  };

  return {
    owner,
    outsider,
    slug: owner.organizationSlug,
    sessions,
    glossary,
    conceptId,
    termIds,
    project,
    spareProject,
    runs,
    secrets,
    otherGlossary,
    otherRuns,
    otherSecrets,
  };
}

type ProtectedGlossary = Awaited<ReturnType<typeof provisionProtectedGlossary>>;

function conceptPath(slug: string, world: ProtectedGlossary) {
  return organizationPath(slug, `/glossaries/${world.glossary.id}/concepts/${world.conceptId}`);
}

/** Opens the glossary's page and keeps the bearer token it loaded the glossary with. */
async function openGlossaryWithAuth(session: Session, world: ProtectedGlossary) {
  const auth = await captureGoSvcAuth(
    session.page,
    new RegExp(`/glossaries/${world.glossary.id}$`),
    () => openPage(session.page, glossaryPath(world.slug, world.glossary.id), "page-glossary"),
  );
  await dismissUpdateAnnouncer(session.page, 1_000);
  return auth;
}

/** The textarea that holds this value, once the page has loaded it. */
async function textareaWithValue(page: Page, value: string) {
  return vi.waitFor(
    async () => {
      for (const box of await page.locator("textarea").all()) {
        if ((await box.inputValue()) === value) {
          return box;
        }
      }
      throw new Error(`No textarea holds ${value}`);
    },
    { timeout: 30_000, interval: 500 },
  );
}

/** What the manager's glossary holds, to compare before and after refused requests. */
async function snapshot(world: ProtectedGlossary) {
  return {
    name: await readGlossaryName(world.glossary.id),
    content: await readGlossary(world.glossary.id),
    projects: await readGlossaryProjectIds(world.glossary.id),
    runs: await countGlossaryRuns(world.glossary.id),
    otherRuns: await countGlossaryRuns(world.otherGlossary.id),
  };
}

/** Fails when a response or page text holds any of these values, or a signed download link. */
function expectNoLeak(text: string, hidden: readonly string[]) {
  for (const value of hidden) {
    expect(text).not.toContain(value);
  }
  expect(text).not.toMatch(/"url"\s*:/);
}

function glossarySecrets(world: ProtectedGlossary) {
  return Object.values(world.secrets);
}

async function expectStatus(
  call: Promise<{ status: number; text: string }>,
  status: number,
  error: string,
  hidden: readonly string[],
) {
  const response = await call;
  expect(response.status, response.text).toBe(status);
  expect(JSON.parse(response.text)).toMatchObject({ error });
  expectNoLeak(response.text, hidden);
}

describe("glossary write permissions and protected downloads", () => {
  useE2eBrowser();

  let world: ProtectedGlossary;

  beforeAll(async () => {
    world = await provisionProtectedGlossary();
  }, TEST_TIMEOUT_MS);

  afterAll(async () => {
    if (!world) {
      return;
    }
    for (const session of Object.values(world.sessions)) {
      await session.context.close().catch(() => {});
    }
  });

  // @journey term.access
  it(
    "HL-1394: lets the manager edit a term and download the completed export, and the view-only member reads the change",
    async () => {
      const { manager, reader } = world.sessions;

      // The manager edits the French term.
      await manager.page.goto(e2eUrl(conceptPath(world.slug, world)), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      const term = await textareaWithValue(manager.page, world.secrets.target);
      await term.fill(world.secrets.updated);
      await manager.page
        .getByRole("button", {
          name: uiText(glossaryConceptEditorMessages.saveChanges),
          exact: true,
        })
        .click();
      await vi.waitFor(
        async () =>
          expect(await readGlossary(world.glossary.id)).toEqual({
            [world.secrets.source]: {
              "en-US": world.secrets.source,
              "fr-FR": world.secrets.updated,
            },
          }),
        STORED,
      );

      // And exports the glossary as CSV, then downloads it from the run's report.
      await openGlossaryWithAuth(manager, world);
      const runsBefore = await countGlossaryRuns(world.glossary.id);
      await chooseMenuItem(
        manager.page,
        manager.page.getByRole("button", { name: uiText(glossaryHeaderMessages.moreActions) }),
        uiText(glossaryHeaderMessages.exportGlossary),
      );
      const dialog = manager.page.getByRole("dialog", {
        name: uiText(exportGlossaryDialogMessages.exportGlossaryTitle),
      });
      await dialog.waitFor({ state: "visible" });
      await chooseExportFormat(dialog, "csv");
      await dialog
        .getByRole("button", {
          name: uiText(exportGlossaryDialogMessages.exportStart),
          exact: true,
        })
        .click();
      await waitForPathId(manager.page, /\/glossaries\/[^/]+\/imports\/[^/]+$/);
      expect(await countGlossaryRuns(world.glossary.id)).toBe(runsBefore + 1);
      // The report refreshes until the interchange worker has written the file.
      const downloadButton = manager.page
        .getByTestId("page-glossary-import")
        .getByRole("button", { name: uiText(runMessages.download) });
      await downloadButton.waitFor({ state: "visible", timeout: IMPORT_WORK.timeout });
      const [download] = await Promise.all([
        manager.page.waitForEvent("download", { timeout: 60_000 }),
        downloadButton.click(),
      ]);
      const file = await readPlaywrightDownload(download);
      expect(file.toString("utf8")).toContain(world.secrets.updated);

      // The view-only member of the same team reads the updated concept.
      await reader.page.goto(e2eUrl(conceptPath(world.slug, world)), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await reader.page
        .getByText(world.secrets.updated, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 60_000 });
      await openPage(reader.page, glossaryPath(world.slug, world.glossary.id), "page-glossary");
      await reader.page
        .getByTestId("page-glossary")
        .getByText(uiText(lockedMessages.viewOnlyTitle), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      // The description shares a line with the bold title, so match it as part of that line.
      await reader.page
        .getByTestId("page-glossary")
        .getByText(uiText(glossaryHeaderMessages.viewOnlyDescription))
        .waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.access
  it(
    "HL-1394: gives the view-only member no way to edit, bulk change, import, assign or delete, in the app or the API",
    async () => {
      const { reader } = world.sessions;
      const page = reader.page;
      const auth = await openGlossaryWithAuth(reader, world);
      const glossaryPage = page.getByTestId("page-glossary");

      await page
        .getByRole("heading", { name: world.secrets.name })
        .waitFor({ state: "visible", timeout: 30_000 });
      await glossaryPage
        .getByRole("link", { name: world.project.projectName, exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      await glossaryPage
        .getByText(uiText(lockedMessages.viewOnlyTitle), { exact: true })
        .waitFor({ state: "visible" });
      await waitForSettledPage(page);
      const absent = [
        // Rename
        page.getByRole("textbox", { name: uiText(glossaryHeaderMessages.editName) }),
        // Import, export and delete live in this menu.
        page.getByRole("button", { name: uiText(glossaryHeaderMessages.moreActions) }),
        page.getByRole("button", {
          name: uiText(glossaryHeaderMessages.addTermAction),
          exact: true,
        }),
        // Assignment
        page.getByRole("button", { name: uiText(projectsMessages.manage) }),
        // Bulk selection
        page.getByRole("checkbox", { name: uiText(tableMessages.selectAllShown) }),
        page.getByRole("checkbox", {
          name: uiText(tableMessages.selectConcept, { term: world.secrets.source }),
        }),
      ];
      for (const control of absent) {
        expect(await control.count()).toBe(0);
      }
      // A concept's menu only opens it.
      await page
        .getByRole("button", {
          name: uiText(tableMessages.rowActions, { term: world.secrets.source }),
        })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(tableMessages.openConcept) })
        .waitFor({ state: "visible" });
      expect(
        await page.getByRole("menuitem", { name: uiText(tableMessages.deleteConcept) }).count(),
      ).toBe(0);
      await page.keyboard.press("Escape");

      // The concept page shows the terms as text, with nothing to save or delete.
      await page.goto(e2eUrl(conceptPath(world.slug, world)), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByRole("heading", { name: world.secrets.source })
        .waitFor({ state: "visible", timeout: 60_000 });
      await waitForSettledPage(page);
      for (const name of [
        uiText(glossaryConceptEditorMessages.saveChanges),
        // Holds the item that deletes the concept.
        uiPattern(glossaryConceptEditorMessages.moreActions),
      ]) {
        expect(await page.getByRole("button", { name }).count()).toBe(0);
      }
      for (const box of await page.locator("textarea").all()) {
        expect(await box.isEditable()).toBe(false);
      }

      // The same writes sent straight to go-svc with valid payloads are refused.
      const before = await snapshot(world);
      const url = (...segments: string[]) =>
        goSvcOrgUrl(auth, world.slug, "glossaries", world.glossary.id, ...segments);
      const frenchTermId = world.termIds["fr-FR"]!;
      const writes: Array<[string, Promise<{ status: number; text: string }>]> = [
        ["rename", callGoSvc(auth, "PATCH", url(), { name: "Renamed by a reader" })],
        [
          "add concept",
          callGoSvc(auth, "POST", url("concepts"), {
            primaryTerm: "reader concept",
            terms: [{ locale: "en-US", term: "reader concept" }],
          }),
        ],
        [
          "edit concept",
          callGoSvc(auth, "PATCH", url("concepts", world.conceptId), { definition: "Reader edit" }),
        ],
        [
          "edit term",
          callGoSvc(auth, "PATCH", url("concepts", world.conceptId, "terms", frenchTermId), {
            term: "Changé par un lecteur",
          }),
        ],
        // What the bulk bar sends for each selected concept: a status change, then a delete.
        [
          "bulk status",
          callGoSvc(auth, "PATCH", url("concepts", world.conceptId, "terms", frenchTermId), {
            status: "deprecated",
          }),
        ],
        ["bulk delete", callGoSvc(auth, "DELETE", url("concepts", world.conceptId))],
        [
          "delete term",
          callGoSvc(auth, "DELETE", url("concepts", world.conceptId, "terms", frenchTermId)),
        ],
        [
          "start import",
          callGoSvc(auth, "POST", url("concepts", "import", "uploads"), {
            format: "csv",
            sourceFilename: "terms.csv",
            contentType: "text/csv",
            byteSize: 32,
          }),
        ],
        [
          "finish import",
          callGoSvc(auth, "POST", url("concepts", "import"), {
            reportId: world.runs.importId,
            mode: "merge",
          }),
        ],
        ["export", callGoSvc(auth, "POST", `${url("export")}?format=csv`)],
        [
          "assign",
          callGoSvc(auth, "POST", url("projects"), {
            projectId: world.spareProject.projectId,
            priority: 0,
          }),
        ],
        ["unassign", callGoSvc(auth, "DELETE", url("projects", world.project.projectId))],
        ["delete glossary", callGoSvc(auth, "DELETE", url())],
      ];
      for (const [name, call] of writes) {
        const response = await call;
        expect(response.status, `${name}: ${response.text}`).toBe(403);
        expect(JSON.parse(response.text), name).toMatchObject({ error: "forbidden" });
      }

      expect(await snapshot(world)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.access
  it(
    "HL-1394: shows an outsider nothing of the glossary's concept, activity, report, export or backup",
    async () => {
      const { outsider } = world.sessions;
      const page = outsider.page;
      const ownSlug = world.outsider.organizationSlug;
      const hidden = glossarySecrets(world);
      const before = await snapshot(world);

      const auth = await captureGoSvcAuth(
        page,
        new RegExp(`^/v1/orgs/${ownSlug}/glossaries$`),
        () => openPage(page, organizationPath(ownSlug, "/glossaries"), "page-glossaries"),
      );

      // Links opened in the outsider's own workspace.
      const glossaryBase = `/glossaries/${world.glossary.id}`;
      await page.goto(e2eUrl(conceptPath(ownSlug, world)), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByText(uiText(glossaryMessages.notFound), { exact: true })
        .waitFor({ state: "visible", timeout: 60_000 });
      await waitForSettledPage(page);
      expectNoLeak(await page.locator("body").innerText(), hidden);

      await page.goto(e2eUrl(organizationPath(ownSlug, `${glossaryBase}/history`)), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByText(uiText(glossaryActivityFeedMessages.errorTitle), { exact: true })
        .or(page.getByText(uiText(glossaryActivityFeedMessages.unavailableTitle), { exact: true }))
        .waitFor({ state: "visible", timeout: 60_000 });
      await waitForSettledPage(page);
      expectNoLeak(await page.locator("body").innerText(), hidden);

      for (const runId of [world.runs.importId, world.runs.exportId]) {
        await page.goto(e2eUrl(organizationPath(ownSlug, `${glossaryBase}/imports/${runId}`)), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page
          .getByText(uiText(runMessages.error), { exact: true })
          .waitFor({ state: "visible", timeout: 60_000 });
        await waitForSettledPage(page);
        expectNoLeak(await page.locator("body").innerText(), hidden);
        for (const button of [runMessages.download, runMessages.backup]) {
          expect(await page.getByRole("button", { name: uiText(button) }).count()).toBe(0);
        }
      }

      // Links into the glossary's workspace send them to choose one of their own.
      for (const path of [
        conceptPath(world.slug, world),
        organizationPath(world.slug, `${glossaryBase}/imports/${world.runs.importId}`),
      ]) {
        await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForURL((url) => url.pathname === "/auth/select-organization", {
          timeout: 30_000,
        });
        expectNoLeak(await page.locator("body").innerText(), hidden);
      }

      // The same reads by id, straight to go-svc. In their own workspace the glossary does not
      // exist; the glossary's workspace refuses them.
      for (const [slug, status, error] of [
        [ownSlug, 404, "glossary_not_found"],
        [world.slug, 403, "organization_access_denied"],
      ] as const) {
        const url = (...segments: string[]) =>
          goSvcOrgUrl(auth, slug, "glossaries", world.glossary.id, ...segments);
        const reads: Array<[string, Promise<{ status: number; text: string }>]> = [
          ["concept", callGoSvc(auth, "GET", url("concepts", world.conceptId))],
          ["activity", callGoSvc(auth, "GET", url("concepts", "history"))],
          ["import report", callGoSvc(auth, "GET", url("import-reports", world.runs.importId))],
          [
            "export link",
            callGoSvc(auth, "GET", url("import-reports", world.runs.exportId, "download")),
          ],
          [
            "replace backup",
            callGoSvc(auth, "GET", url("import-reports", world.runs.importId, "backup")),
          ],
          ["export file", callGoSvc(auth, "GET", `${url("export")}?format=csv`)],
          ["new export", callGoSvc(auth, "POST", `${url("export")}?format=csv`)],
        ];
        for (const [name, call] of reads) {
          const response = await call;
          expect(response.status, `${slug} ${name}: ${response.text}`).toBe(status);
          expect(JSON.parse(response.text), name).toMatchObject({ error });
          expectNoLeak(response.text, hidden);
        }
      }

      expect(await snapshot(world)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.access
  it(
    "HL-1394: refuses a run of another glossary under a glossary the person can open, even when both exist",
    async () => {
      const { manager, reader } = world.sessions;
      const before = await snapshot(world);
      const otherHidden = Object.values(world.otherSecrets);

      // The member can open the first glossary, but not the other team's.
      const readerAuth = await openGlossaryWithAuth(reader, world);
      await expectStatus(
        callGoSvc(
          readerAuth,
          "GET",
          goSvcOrgUrl(
            readerAuth,
            world.slug,
            "glossaries",
            world.otherGlossary.id,
            "import-reports",
            world.otherRuns.importId,
          ),
        ),
        404,
        "glossary_not_found",
        otherHidden,
      );

      // The manager can open both glossaries, and a mixed pair is still refused.
      const managerAuth = await openGlossaryWithAuth(manager, world);
      const pairs: Array<[GoSvcAuth, string, string]> = [
        [readerAuth, world.glossary.id, world.otherRuns.importId],
        [managerAuth, world.glossary.id, world.otherRuns.importId],
        [managerAuth, world.otherGlossary.id, world.runs.importId],
      ];
      for (const [auth, glossaryId, importId] of pairs) {
        const exportId =
          importId === world.otherRuns.importId ? world.otherRuns.exportId : world.runs.exportId;
        const hidden = importId === world.otherRuns.importId ? otherHidden : glossarySecrets(world);
        const url = (...segments: string[]) =>
          goSvcOrgUrl(auth, world.slug, "glossaries", glossaryId, ...segments);
        await expectStatus(
          callGoSvc(auth, "GET", url("import-reports", importId)),
          404,
          "glossary_not_found",
          hidden,
        );
        await expectStatus(
          callGoSvc(auth, "GET", url("import-reports", exportId)),
          404,
          "glossary_not_found",
          hidden,
        );
        await expectStatus(
          callGoSvc(auth, "GET", url("import-reports", importId, "backup")),
          404,
          "glossary_not_found",
          hidden,
        );
        await expectStatus(
          callGoSvc(auth, "GET", url("import-reports", exportId, "download")),
          404,
          "glossary_not_found",
          hidden,
        );
      }

      // The report page of the mixed pair shows the error, not the other glossary's run.
      await manager.page.goto(
        e2eUrl(
          organizationPath(
            world.slug,
            `/glossaries/${world.glossary.id}/imports/${world.otherRuns.exportId}`,
          ),
        ),
        { waitUntil: "domcontentloaded", timeout: 60_000 },
      );
      await manager.page
        .getByText(uiText(runMessages.error), { exact: true })
        .waitFor({ state: "visible", timeout: 60_000 });
      await waitForSettledPage(manager.page);
      expectNoLeak(await manager.page.locator("body").innerText(), otherHidden);

      expect(await snapshot(world)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
