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
/**
/**
 * Where a guideline applies: all projects or chosen ones, all languages or chosen ones, and
 * whether it is always sent or only when the search finds it. Each test checks the stored scope
 * and the guidelines a string job recorded in `jobs.generation_provenance`.
 *
 * With Always apply off, go-svc sends the eight passages closest to the text, however far they
 * are. A guideline that shares no words with the text is therefore only left out when eight
 * better passages exist (HL-1781), so that test adds a second guideline with eight of them.
 *
 * `guideline-assignment.e2e.ts` covers a guideline with no project, assigning from the
 * guideline's own page, and deletion.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { guidelineProjectDocumentPickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-project-document-picker.messages";
import { guidelineUploadMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/upload/_components/guideline-upload.messages";

import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, getE2ePage, openPage, useE2eBrowser } from "../fixtures/browser";
import { callGoSvc, goSvcOrgUrl, type GoSvcAuth } from "../helpers/glossary-access-fixture";
import {
  assignedProjectIds,
  findGuideline,
  guidelineRow,
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  seedGuideline,
  translationUses,
  uploadGuideline,
  waitUntilIndexed,
  type GuidelineWorld,
} from "../helpers/guideline-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const listMessages = guidelineDocumentsSectionMessages;
const TEST_TIMEOUT_MS = 300_000;
const VISIBLE = { state: "visible", timeout: 30_000 } as const;
/** `UPLOADED_GUIDELINES_PASSAGE_LIMIT`: the most passages one translation gets. */
const PASSAGE_LIMIT = 8;

/** Opens the upload page and chooses the world's file, ready to set its scope. */
async function openUploadWithFile(page: Page, world: GuidelineWorld) {
  await openPage(page, organizationPath(world.slug, "/knowledge/upload"), "page-guideline-upload");
  await dismissUpdateAnnouncer(page, 1_000);
  const upload = page.getByTestId("page-guideline-upload");
  const submit = upload.getByRole("button", { name: uiText(guidelineUploadMessages.uploadFile) });
  // The page renders before it hydrates, and a file chosen before that is ignored.
  await vi.waitFor(
    async () => {
      if (!(await submit.isEnabled())) {
        await upload.locator('input[type="file"]').setInputFiles({
          name: world.title,
          mimeType: "text/plain",
          buffer: Buffer.from(world.content),
        });
      }
      expect(await submit.isEnabled()).toBe(true);
    },
    { timeout: 30_000, interval: 500 },
  );
  return { upload, submit };
}

/** Opens the Projects or Locales choice, which stays open until Escape. */
async function openScope(page: Page, label: "projectScopeLabel" | "localesLabel") {
  await page
    .getByTestId("page-guideline-upload")
    .getByRole("button", { name: uiPattern(guidelineUploadMessages[label]) })
    .click();
}

async function chooseProjectScope(page: Page, scope: "projectScopeAll" | "projectScopeSelected") {
  const option = page.getByRole("radio", { name: uiPattern(guidelineUploadMessages[scope]) });
  await option.click();
  expect(await option.getAttribute("aria-checked")).toBe("true");
}

/** Waits for the list the upload page returns to, then until the guideline can be used. */
async function waitForUploaded(page: Page, world: GuidelineWorld) {
  await page.getByTestId("page-guidelines").waitFor(VISIBLE);
  const document = await findGuideline(world);
  expect(document).not.toBeNull();
  await waitUntilIndexed(document!.id, world.content);
  return document!;
}

/** Creates a project as the app does, so it gets whatever a new project gets. */
async function createProject(
  auth: GoSvcAuth,
  world: GuidelineWorld,
  name: string,
): Promise<NativeProjectFixture> {
  const response = await callGoSvc(auth, "POST", goSvcOrgUrl(auth, world.slug, "projects"), {
    name,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  });
  expect(response.status, response.text).toBe(201);
  const { project } = JSON.parse(response.text) as { project: { id: string; name: string } };
  return { ...world.projectA, projectId: project.id, projectName: project.name };
}

/** Opens a project's own guideline page. */
async function openProjectGuidelines(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/knowledge`),
    "page-guidelines",
  );
  await dismissUpdateAnnouncer(page, 1_000);
}

describe("Guideline scope", () => {
  useE2eBrowser();

  it(
    "uses a guideline for all projects in every project, also one created afterwards",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);

      const { submit } = await openUploadWithFile(page, world);
      await openScope(page, "projectScopeLabel");
      await chooseProjectScope(page, "projectScopeAll");
      await page.keyboard.press("Escape");
      await submit.click();
      const { id } = await waitForUploaded(page, world);

      expect(await findGuideline(world)).toMatchObject({ isGlobal: true, locales: [] });
      expect(await assignedProjectIds(id)).toEqual([]);
      await guidelineRow(page, world.title)
        .getByText(uiText(listMessages.allProjects), { exact: true })
        .waitFor(VISIBLE);

      const later = await createProject(auth, world, "Guideline created later");
      expect(await translationUses(world, world.projectA, id)).toBe(true);
      expect(await translationUses(world, world.projectB, id)).toBe(true);
      expect(await translationUses(world, later, id)).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "asks for a project with Specific projects, then uses the guideline only in the chosen one",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);

      const { upload, submit } = await openUploadWithFile(page, world);
      await openScope(page, "projectScopeLabel");
      await chooseProjectScope(page, "projectScopeSelected");
      await page.keyboard.press("Escape");
      await submit.click();
      await upload
        .getByRole("alert")
        .filter({ hasText: uiText(guidelineUploadMessages.projectRequired) })
        .waitFor(VISIBLE);
      expect(await findGuideline(world)).toBeNull();

      await openScope(page, "projectScopeLabel");
      await page.getByRole("checkbox", { name: world.projectA.projectName }).click();
      await page.keyboard.press("Escape");
      await submit.click();
      const { id } = await waitForUploaded(page, world);

      expect(await findGuideline(world)).toMatchObject({ isGlobal: false, locales: [] });
      expect(await assignedProjectIds(id)).toEqual([world.projectA.projectId]);
      expect(await translationUses(world, world.projectA, id)).toBe(true);
      expect(await translationUses(world, world.projectB, id)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "uses a guideline for French in a French translation and not in a German one",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const project = await provisionNativeProjectFixture(world.identity, "Guideline languages", {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
      });

      const { submit } = await openUploadWithFile(page, world);
      await openScope(page, "localesLabel");
      await page
        .getByPlaceholder(uiText(guidelineUploadMessages.localesSearchPlaceholder))
        .fill("fr-FR");
      await page.getByRole("checkbox", { name: "fr-FR" }).click();
      await page.keyboard.press("Escape");
      await openScope(page, "projectScopeLabel");
      await chooseProjectScope(page, "projectScopeAll");
      await page.keyboard.press("Escape");
      await submit.click();
      const { id } = await waitForUploaded(page, world);

      expect(await findGuideline(world)).toMatchObject({ isGlobal: true, locales: ["fr-FR"] });
      expect(await translationUses(world, project, id, "fr-FR")).toBe(true);
      expect(await translationUses(world, project, id, "de-DE")).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "always sends a guideline with Always apply on, and stops once it is off",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      // Shares no words with the source text, unlike every passage of the closer guideline.
      const unrelated = {
        ...world,
        title: `unrelated-${world.title}`,
        content: "Never translate legal disclaimers.",
      };
      const closer = {
        ...world,
        title: `closer-${world.title}`,
        content: Array.from(
          { length: PASSAGE_LIMIT },
          (_, index) => `${world.sourceText}, rule ${index + 1}.`,
        ).join("\n\n"),
      };
      const unrelatedId = await seedGuideline(auth, unrelated);
      const closerId = await seedGuideline(auth, closer);
      await seedAssignment(auth, world, unrelatedId, world.projectA);
      await seedAssignment(auth, world, closerId, world.projectA);

      await openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines");
      await dismissUpdateAnnouncer(page, 1_000);
      const alwaysApply = guidelineRow(page, unrelated.title).getByRole("switch", {
        name: uiText(listMessages.alwaysApply),
      });
      const setAlwaysApply = async (mandatory: boolean) => {
        await alwaysApply.click();
        await vi.waitFor(
          async () => expect(await findGuideline(unrelated)).toMatchObject({ mandatory }),
          { timeout: 30_000, interval: 250 },
        );
        // The switch shows the old value again until the list reloads.
        await vi.waitFor(
          async () => expect(await alwaysApply.getAttribute("aria-checked")).toBe(`${mandatory}`),
          { timeout: 30_000, interval: 250 },
        );
      };

      await alwaysApply.waitFor(VISIBLE);
      await setAlwaysApply(true);
      expect(await translationUses(world, world.projectA, unrelatedId)).toBe(true);
      // Always apply does not widen the projects the guideline covers.
      expect(await translationUses(world, world.projectB, unrelatedId)).toBe(false);

      await setAlwaysApply(false);
      expect(await translationUses(world, world.projectA, unrelatedId)).toBe(false);
      // The search still ran: it found the closer guideline.
      expect(await translationUses(world, world.projectA, closerId)).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "assigns a guideline from the project's page and stops using it once unassigned there",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await seedGuideline(auth, world);

      await openProjectGuidelines(page, world.projectA);
      const guidelines = page.getByTestId("page-guidelines");
      await guidelines.getByRole("combobox").click();
      await page.getByRole("option", { name: world.title, exact: true }).click();
      await guidelines
        .getByRole("button", {
          name: uiText(guidelineProjectDocumentPickerMessages.assign),
          exact: true,
        })
        .click();
      const unassign = guidelineRow(page, world.title).getByRole("button", {
        name: uiText(listMessages.unassignFromProject),
        exact: true,
      });
      await unassign.waitFor(VISIBLE);
      expect(await assignedProjectIds(documentId)).toEqual([world.projectA.projectId]);
      expect(await translationUses(world, world.projectA, documentId)).toBe(true);

      await unassign.click();
      await guidelineRow(page, world.title).waitFor({ state: "detached", timeout: 30_000 });
      expect(await assignedProjectIds(documentId)).toEqual([]);
      // Unassigning keeps the guideline itself.
      expect(await findGuideline(world)).toMatchObject({ id: documentId, isGlobal: false });
      expect(await translationUses(world, world.projectA, documentId)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "does not offer a guideline for all projects on a project's page",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const other = { ...world, title: `other-${world.title}` };
      const everywhere = { ...world, title: `everywhere-${world.title}` };
      const documentId = await uploadGuideline(auth, everywhere, { isGlobal: true });
      await uploadGuideline(auth, other);

      await openProjectGuidelines(page, world.projectA);
      const row = guidelineRow(page, everywhere.title);
      await row.getByText(uiText(listMessages.allProjects), { exact: true }).waitFor(VISIBLE);
      expect(
        await row
          .getByRole("button", { name: uiText(listMessages.unassignFromProject), exact: true })
          .count(),
      ).toBe(0);

      await page.getByTestId("page-guidelines").getByRole("combobox").click();
      await page.getByRole("option", { name: other.title, exact: true }).waitFor(VISIBLE);
      expect(await page.getByRole("option").allTextContents()).toEqual([other.title]);
      expect(await findGuideline(everywhere)).toMatchObject({ isGlobal: true });
      expect(await assignedProjectIds(documentId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
