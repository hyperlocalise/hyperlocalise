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
import { glossaryHeaderMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { randomUUID } from "node:crypto";

import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossaryProjectsDialogMessages as projectsMessages } from "@/packages/glossaries/editing-glossaries/glossary-projects-dialog.messages";
import { glossariesPageViewMessages } from "@/packages/glossaries/browsing-glossaries/glossaries-page-view.messages";
import { glossariesTableMessages } from "@/packages/glossaries/browsing-glossaries/listing-glossaries/glossaries-table.messages";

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
  addConcept,
  attachGlossary,
  callGoSvc,
  captureGoSvcAuth,
  failNextGoSvcRequest,
  findGlossaryByName,
  goSvcOrgUrl,
  readGlossaryGuidance,
  readGlossaryName,
  readGlossaryProjectIds,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { localIds, readGlossary, seedGlossary } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const messages = glossaryDetailPageContentMessages;
const TEST_TIMEOUT_MS = 240_000;
const SOURCE_LOCALE = "en-US";
const TARGET_LOCALE = "fr-FR";
/** Long enough for go-svc's glossary list cache to catch up with a change. */
const STORED = { timeout: 60_000, interval: 2_000 };

/**
 * Two projects with the same languages, A and B, and C with another source language, in a new
 * workspace. The glossary has one approved term that nothing else in the workspace holds.
 */
async function provisionWorld(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const suffix = randomUUID().slice(0, 8);
  const locales = { sourceLocale: SOURCE_LOCALE, targetLocales: [TARGET_LOCALE] };
  const projectA = await provisionNativeProjectFixture(identity, "Glossary target A", locales);
  const projectB = await provisionNativeProjectFixture(identity, "Glossary target B", locales);
  const projectC = await provisionNativeProjectFixture(identity, "Glossary other source C", {
    sourceLocale: "de-DE",
    targetLocales: [TARGET_LOCALE],
  });
  const term = {
    source: `Quillonfex${suffix}`,
    target: `Quillonfex-fr-${suffix}`,
  };
  return {
    identity,
    organizationId,
    slug: identity.organizationSlug,
    projectA,
    projectB,
    projectC,
    term,
    glossaryName: `Assignment glossary ${suffix}`,
    /** A string that holds the term, as a translator would open it in either project. */
    sourceText: `Open the ${term.source} settings to continue.`,
    expectedGuidance: [`${term.source} → ${term.target}`],
  };
}

type World = Awaited<ReturnType<typeof provisionWorld>>;

/** A glossary with the term, already attached to these projects, as seeded data. */
async function seedAttachedGlossary(world: World, projects: NativeProjectFixture[]) {
  const glossary = await seedGlossary(world.organizationId, {
    name: world.glossaryName,
    sourceLocale: SOURCE_LOCALE,
    localeCoverage: [TARGET_LOCALE],
    concepts: {
      [world.term.source]: {
        [SOURCE_LOCALE]: world.term.source,
        [TARGET_LOCALE]: world.term.target,
      },
    },
  });
  for (const project of projects) {
    await attachGlossary(project, glossary.id);
  }
  return glossary;
}

function glossaryPath(world: World, glossaryId: string) {
  return organizationPath(world.slug, `/glossaries/${glossaryId}`);
}

/** Opens the glossary's page and keeps the bearer token it loaded the glossary with. */
async function openGlossary(page: Page, world: World, glossaryId: string): Promise<GoSvcAuth> {
  const auth = await captureGoSvcAuth(page, new RegExp(`/glossaries/${glossaryId}$`), () =>
    openPage(page, glossaryPath(world, glossaryId), "page-glossary"),
  );
  await dismissUpdateAnnouncer(page, 1_000);
  return auth;
}

/** The glossary terms the editor's guidance finds in the same string of a project. */
function guidanceFor(auth: GoSvcAuth, world: World, project: NativeProjectFixture) {
  return readGlossaryGuidance(auth, project, {
    sourceLocale: project === world.projectC ? "de-DE" : SOURCE_LOCALE,
    targetLocale: TARGET_LOCALE,
    sourceText: world.sourceText,
  });
}

/** Runs the same string through every project and checks which ones get the glossary's term. */
async function expectTermOnlyIn(auth: GoSvcAuth, world: World, receiving: NativeProjectFixture[]) {
  for (const project of [world.projectA, world.projectB]) {
    const guidance = await guidanceFor(auth, world, project);
    if (receiving.includes(project)) {
      expect(guidance, project.projectName).toEqual(world.expectedGuidance);
    } else {
      expect(guidance, project.projectName).toEqual([]);
    }
  }
}

function usedInChip(page: Page, project: NativeProjectFixture) {
  return page
    .getByTestId("page-glossary")
    .getByRole("link", { name: project.projectName, exact: true });
}

/** Reloads the glossary's page and checks its Used in row lists exactly these projects. */
async function expectUsedIn(
  page: Page,
  world: World,
  glossaryId: string,
  used: NativeProjectFixture[],
) {
  await openPage(page, glossaryPath(world, glossaryId), "page-glossary");
  if (used.length === 0) {
    await page
      .getByTestId("page-glossary")
      .getByText(uiText(glossaryHeaderMessages.noProjectsAssigned), { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
  }
  for (const project of used) {
    await usedInChip(page, project).waitFor({ state: "visible", timeout: 30_000 });
  }
  for (const project of [world.projectA, world.projectB, world.projectC]) {
    if (!used.includes(project)) {
      expect(await usedInChip(page, project).count(), project.projectName).toBe(0);
    }
  }
}

/** Checks the glossary's usage count on the glossaries page, reloading until it shows. */
async function expectUsageCount(page: Page, world: World, count: number) {
  const usage = uiText(glossariesTableMessages.usedInProjects, { count });
  await vi.waitFor(async () => {
    await openPage(page, organizationPath(world.slug, "/glossaries"), "page-glossaries");
    await page
      .getByRole("row")
      .filter({ hasText: world.glossaryName })
      .getByText(usage, { exact: true })
      .waitFor({ state: "visible", timeout: 10_000 });
  }, STORED);
}

async function expectStoredLinks(glossaryId: string, projects: NativeProjectFixture[]) {
  await vi.waitFor(
    async () =>
      expect(await readGlossaryProjectIds(glossaryId)).toEqual(
        projects.map((project) => project.projectId).sort(),
      ),
    STORED,
  );
}

/** Opens the Manage projects dialog from the glossary's page. */
function openProjectsDialog(page: Page) {
  return openDialog(
    page,
    page
      .getByTestId("page-glossary")
      .getByRole("button", { name: uiText(projectsMessages.manage) })
      .first(),
    uiText(projectsMessages.manage),
  );
}

function addProjectButton(dialog: Locator, project: NativeProjectFixture) {
  return dialog.getByRole("button", {
    name: uiText(projectsMessages.add, { name: project.projectName }),
    exact: true,
  });
}

function saveProjects(dialog: Locator) {
  return dialog.getByRole("button", { name: uiText(projectsMessages.save) }).click();
}

async function assignInApp(page: Page, project: NativeProjectFixture) {
  const dialog = await openProjectsDialog(page);
  await addProjectButton(dialog, project).click();
  await saveProjects(dialog);
}

async function removeInApp(page: Page, project: NativeProjectFixture) {
  const dialog = await openProjectsDialog(page);
  await dialog
    .getByRole("button", {
      name: uiText(projectsMessages.removeLabel, { name: project.projectName }),
      exact: true,
    })
    .click();
  await saveProjects(dialog);
}

async function expectToast(page: Page, text: string) {
  await page
    .getByText(text, { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: 30_000 });
}

describe("glossary assignment to projects", () => {
  useE2eBrowser();

  // @journey term.assign
  it(
    "HL-1393: assigns a glossary to a project at creation, and only that project receives its term",
    async () => {
      const page = getE2ePage();
      const world = await provisionWorld(page);

      await openPage(page, organizationPath(world.slug, "/glossaries"), "page-glossaries");
      const dialog = await openDialog(
        page,
        page
          .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
          .first(),
        uiText(glossariesPageViewMessages.createDialogTitle),
      );
      await dialog
        .getByPlaceholder(uiText(glossariesPageViewMessages.namePlaceholder))
        .fill(world.glossaryName);
      const projectPicker = dialog.getByRole("button", {
        name: uiText(glossariesPageViewMessages.projectLabel),
      });
      await projectPicker.click();
      const optionA = page.getByRole("option", { name: world.projectA.projectName, exact: true });
      await optionA.waitFor({ state: "visible", timeout: 30_000 });
      // The picker offers projects with the glossary's source language only.
      await page
        .getByRole("option", { name: world.projectB.projectName, exact: true })
        .waitFor({ state: "visible" });
      expect(
        await page.getByRole("option", { name: world.projectC.projectName, exact: true }).count(),
      ).toBe(0);
      await optionA.click();
      await expect(optionA.getAttribute("aria-checked")).resolves.toBe("true");
      await projectPicker.click();
      await optionA.waitFor({ state: "hidden" });
      await dialog
        .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: 30_000 });

      const glossary = await vi.waitFor(async () => {
        const found = await findGlossaryByName(world.organizationId, world.glossaryName);
        expect(found).toBeDefined();
        return found!;
      }, STORED);
      await expectStoredLinks(glossary.id, [world.projectA]);
      await addConcept(glossary.id, {
        [SOURCE_LOCALE]: world.term.source,
        [TARGET_LOCALE]: world.term.target,
      });

      const auth = await openGlossary(page, world, glossary.id);
      await expectUsedIn(page, world, glossary.id, [world.projectA]);
      await expectUsageCount(page, world, 1);

      // The same string, run through A and B: only A gets the glossary's term.
      await expectTermOnlyIn(auth, world, [world.projectA]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.assign
  it(
    "HL-1393: attaches a second project from the glossary, then removes the first, and keeps the glossary",
    async () => {
      const page = getE2ePage();
      const world = await provisionWorld(page);
      const glossary = await seedAttachedGlossary(world, [world.projectA]);
      const content = await readGlossary(glossary.id);

      const auth = await openGlossary(page, world, glossary.id);
      await usedInChip(page, world.projectA).waitFor({ state: "visible", timeout: 30_000 });
      await expectTermOnlyIn(auth, world, [world.projectA]);

      await assignInApp(page, world.projectB);
      await waitForDone(page, doneMarkMessages.saved);
      await expectStoredLinks(glossary.id, [world.projectA, world.projectB]);
      await expectUsedIn(page, world, glossary.id, [world.projectA, world.projectB]);
      await expectUsageCount(page, world, 2);
      // Fresh runs in both projects get the term.
      await expectTermOnlyIn(auth, world, [world.projectA, world.projectB]);

      await openPage(page, glossaryPath(world, glossary.id), "page-glossary");
      await removeInApp(page, world.projectA);
      await waitForDone(page, doneMarkMessages.saved);
      await expectStoredLinks(glossary.id, [world.projectB]);
      await expectUsedIn(page, world, glossary.id, [world.projectB]);
      await expectUsageCount(page, world, 1);
      await expectTermOnlyIn(auth, world, [world.projectB]);

      // Removing a project leaves the glossary and its terms as they were.
      expect(await readGlossaryName(glossary.id)).toBe(world.glossaryName);
      expect(await readGlossary(glossary.id)).toEqual(content);
      await openPage(page, glossaryPath(world, glossary.id), "page-glossary");
      await page
        .getByRole("heading", { name: world.glossaryName })
        .waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.assign.offered
  it(
    "HL-1393: offers only projects with the glossary's source language, and never one already attached",
    async () => {
      const page = getE2ePage();
      const world = await provisionWorld(page);
      const glossary = await seedAttachedGlossary(world, [world.projectA]);

      const auth = await openGlossary(page, world, glossary.id);
      await usedInChip(page, world.projectA).waitFor({ state: "visible", timeout: 30_000 });
      const dialog = await openProjectsDialog(page);
      await addProjectButton(dialog, world.projectB).waitFor({ state: "visible" });
      for (const project of [world.projectA, world.projectC]) {
        expect(await addProjectButton(dialog, project).count(), project.projectName).toBe(0);
      }
      await addProjectButton(dialog, world.projectB).click();
      await saveProjects(dialog);
      await waitForDone(page, doneMarkMessages.saved);
      await expectStoredLinks(glossary.id, [world.projectA, world.projectB]);

      // With A and B attached, only C is left, and it has another source language.
      await openPage(page, glossaryPath(world, glossary.id), "page-glossary");
      await usedInChip(page, world.projectB).waitFor({ state: "visible", timeout: 30_000 });
      const fullDialog = await openProjectsDialog(page);
      await fullDialog
        .getByText(uiText(projectsMessages.noAvailable))
        .waitFor({ state: "visible" });
      for (const project of [world.projectA, world.projectB, world.projectC]) {
        expect(await addProjectButton(fullDialog, project).count(), project.projectName).toBe(0);
      }
      await page.keyboard.press("Escape");

      // The same requests sent directly: attaching A again keeps one link, and C is refused.
      const projectsUrl = goSvcOrgUrl(auth, world.slug, "glossaries", glossary.id, "projects");
      const again = await callGoSvc(auth, "POST", projectsUrl, {
        projectId: world.projectA.projectId,
        priority: 0,
      });
      expect(again.status).toBe(200);
      const refused = await callGoSvc(auth, "POST", projectsUrl, {
        projectId: world.projectC.projectId,
        priority: 0,
      });
      expect(refused.status).toBe(400);
      expect(JSON.parse(refused.text)).toMatchObject({ error: "glossary_source_locale_mismatch" });
      expect(await readGlossaryProjectIds(glossary.id)).toEqual(
        [world.projectA.projectId, world.projectB.projectId].sort(),
      );
      expect(await guidanceFor(auth, world, world.projectC)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.assign.failed
  it(
    "HL-1393: shows an error when attaching or removing a project fails, and changes nothing until retried",
    async () => {
      const page = getE2ePage();
      const world = await provisionWorld(page);
      const glossary = await seedAttachedGlossary(world, [world.projectA]);
      const projectsPath = `/v1/orgs/${world.slug}/glossaries/${glossary.id}/projects`;

      const auth = await openGlossary(page, world, glossary.id);
      await usedInChip(page, world.projectA).waitFor({ state: "visible", timeout: 30_000 });

      // Attach B fails once.
      const attachFailure = `E2E attach failure ${randomUUID().slice(0, 8)}`;
      const failAttach = await failNextGoSvcRequest(page, "PUT", projectsPath, attachFailure);
      try {
        await assignInApp(page, world.projectB);
        await expectToast(page, attachFailure);
        expect(failAttach.wasFailed()).toBe(true);
      } finally {
        await failAttach.stop();
      }
      expect(await readGlossaryProjectIds(glossary.id)).toEqual([world.projectA.projectId]);
      await expectUsedIn(page, world, glossary.id, [world.projectA]);
      await expectUsageCount(page, world, 1);
      await expectTermOnlyIn(auth, world, [world.projectA]);

      // The retry attaches it.
      await openPage(page, glossaryPath(world, glossary.id), "page-glossary");
      await assignInApp(page, world.projectB);
      await waitForDone(page, doneMarkMessages.saved);
      await expectStoredLinks(glossary.id, [world.projectA, world.projectB]);

      // Detach A fails once.
      await openPage(page, glossaryPath(world, glossary.id), "page-glossary");
      await usedInChip(page, world.projectA).waitFor({ state: "visible", timeout: 30_000 });
      const detachFailure = `E2E detach failure ${randomUUID().slice(0, 8)}`;
      const failDetach = await failNextGoSvcRequest(page, "PUT", projectsPath, detachFailure);
      try {
        await removeInApp(page, world.projectA);
        await expectToast(page, detachFailure);
        expect(failDetach.wasFailed()).toBe(true);
      } finally {
        await failDetach.stop();
      }
      expect(await readGlossaryProjectIds(glossary.id)).toEqual(
        [world.projectA.projectId, world.projectB.projectId].sort(),
      );
      await expectUsedIn(page, world, glossary.id, [world.projectA, world.projectB]);
      await expectUsageCount(page, world, 2);
      await expectTermOnlyIn(auth, world, [world.projectA, world.projectB]);

      // The retry removes it.
      await openPage(page, glossaryPath(world, glossary.id), "page-glossary");
      await removeInApp(page, world.projectA);
      await waitForDone(page, doneMarkMessages.saved);
      await expectStoredLinks(glossary.id, [world.projectB]);
      await expectUsageCount(page, world, 1);
      await expectTermOnlyIn(auth, world, [world.projectB]);
    },
    TEST_TIMEOUT_MS,
  );
});
