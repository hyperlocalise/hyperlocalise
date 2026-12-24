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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { glossaryConceptStatusTableMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-concept-status-table.messages";
import { deleteGlossaryDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/delete-glossary-dialog.messages";
import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossariesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/glossaries-page-content.messages";
import { glossariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/glossaries-page-view.messages";
import { workspaceListHeaderMessages } from "@/components/workspace-list-header.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  loginWithRole,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { deleteDialog } from "../helpers/delete-dialog";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  addConceptInApp,
  conceptPath,
  countGlossaryTermRows,
  failNextRequest,
  glossaryIdsInWorkspace,
  glossaryPath,
  goSvcGlossaryPath,
  isGoSvcCall,
  liveConceptIds,
  readGlossaryRow,
  recordGoSvcCalls,
  waitForText,
} from "../helpers/glossary-concept-fixture";
import {
  chooseMenuItem,
  localIds,
  readGlossary,
  seedGlossary,
  waitForPathId,
  type GlossaryContent,
} from "../helpers/library-fixture";
import { languageOptionText, uiText } from "../helpers/ui-text";

const libraryMessages = glossariesPageViewMessages;
const detailMessages = glossaryDetailPageContentMessages;
const deleteMessages = deleteGlossaryDialogMessages;
const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const DB_WAIT = { timeout: 30_000, interval: 500 };

/** The glossary every HL-1388 workspace starts with, which no test may change. */
const UNRELATED: GlossaryContent = {
  invoice: { "en-US": "invoice", "fr-FR": "facture" },
};

/** The concept a test adds to the glossary it works on. */
const OWN_CONCEPT = { "en-US": "dashboard", "fr-FR": "tableau de bord" };

type Workspace = {
  identity: EmulatorIdentity;
  organizationId: string;
  unrelated: { id: string; name: string };
};

/** Signs in as a localization manager of a new workspace that has one unrelated glossary. */
async function startAsManager(page: Page): Promise<Workspace> {
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { organizationId } = await localIds(identity);
  const unrelated = await seedGlossary(organizationId, {
    name: `Unrelated glossary ${Date.now()}`,
    concepts: UNRELATED,
  });
  return { identity, organizationId, unrelated };
}

/** Fails unless the unrelated glossary and its concept are as they were seeded. */
async function expectUnrelatedUntouched(workspace: Workspace) {
  expect(await readGlossaryRow(workspace.unrelated.id)).toMatchObject({
    name: workspace.unrelated.name,
  });
  expect(await readGlossary(workspace.unrelated.id)).toEqual(UNRELATED);
}

function libraryPath(organizationSlug: string) {
  return organizationPath(organizationSlug, "/glossaries");
}

/** The library's link to a glossary, by its name. */
function libraryLink(page: Page, name: string) {
  return page.getByTestId("page-glossaries").getByRole("link", { name, exact: true });
}

/** The glossary page's name field, which renames the glossary when it loses focus. */
function nameField(page: Page) {
  return page.getByRole("textbox", { name: uiText(detailMessages.editName) });
}

/**
 * Searches the library for this text and waits for the workspace glossaries that match it. The
 * search button renders before the page hydrates, so it clicks until the search box opens.
 */
async function searchLibrary(page: Page, organizationSlug: string, query: string) {
  const box = page.getByRole("searchbox", { name: uiText(workspaceListHeaderMessages.search) });
  const open = page.getByTestId("page-glossaries").getByRole("button", {
    name: uiText(workspaceListHeaderMessages.search),
    exact: true,
  });
  for (let attempt = 0; attempt < 3 && !(await box.isVisible()); attempt += 1) {
    await dismissUpdateAnnouncer(page, 0);
    await open.click();
    try {
      await box.waitFor({ state: "visible", timeout: 5_000 });
    } catch {
      // Retry below.
    }
  }
  const listPath = `/v1/orgs/${organizationSlug}/glossaries`;
  await Promise.all([
    page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === "GET" &&
          url.pathname.endsWith(listPath) &&
          url.searchParams.get("search") === query
        );
      },
      { timeout: UI_TIMEOUT_MS },
    ),
    box.fill(query),
  ]);
}

/** Fails unless the library links this name to this glossary, and nothing else to it. */
async function expectLibraryFinds(page: Page, name: string, glossaryId: string) {
  const link = libraryLink(page, name);
  await link.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await link.count()).toBe(1);
  expect(await link.getAttribute("href")).toMatch(new RegExp(`/glossaries/${glossaryId}$`));
}

/** Fails if the library, once its queries settle, links to this glossary or shows this name. */
async function expectLibraryOmits(page: Page, name: string, glossaryId: string) {
  await waitForSettledPage(page);
  expect(await libraryLink(page, name).count()).toBe(0);
  const hrefs = await page
    .getByTestId("page-glossaries")
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  expect(hrefs.filter((href) => href.endsWith(`/glossaries/${glossaryId}`))).toEqual([]);
}

/** Opens the glossary page and waits for its name field to show the stored name. */
async function openGlossary(page: Page, organizationSlug: string, glossaryId: string) {
  await openPage(page, glossaryPath(organizationSlug, glossaryId), "page-glossary");
  const field = nameField(page);
  await field.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return field;
}

/** Opens a page that no longer exists and waits for its "not found" message. */
async function expectNotFound(page: Page, path: string) {
  await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
  // The page retries a failed request a few times before it gives up.
  await page
    .getByText(uiText(detailMessages.notFound), { exact: true })
    .waitFor({ state: "visible", timeout: 60_000 });
}

/** Opens the glossary's delete confirmation from its "more actions" menu. */
async function openDeleteConfirmation(page: Page, glossaryName: string) {
  await dismissUpdateAnnouncer(page, 1_000);
  await chooseMenuItem(
    page,
    page.getByRole("button", { name: uiText(detailMessages.moreActions) }),
    uiText(detailMessages.deleteGlossary),
  );
  const parts = deleteDialog(page, {
    title: uiText(deleteMessages.title, { glossaryName }),
    confirm: uiText(deleteMessages.confirm),
  });
  await parts.dialog.waitFor({ state: "visible" });
  return parts;
}

/** Opens the library's create dialog. */
async function openCreateDialog(page: Page, organizationSlug: string) {
  await openPage(page, libraryPath(organizationSlug), "page-glossaries");
  return openDialog(
    page,
    page.getByRole("button", { name: uiText(libraryMessages.createGlossary) }).first(),
    uiText(libraryMessages.createDialogTitle),
  );
}

describe("glossaries", () => {
  useE2eBrowser();

  // @journey term.create
  it("creates a glossary and opens it from the list", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const glossaryName = `E2E Glossary ${Date.now()}`;
    const glossariesPath = organizationPath(identity.organizationSlug, "/glossaries");

    await openPage(page, glossariesPath, "page-glossaries");
    const dialog = await openDialog(
      page,
      page.getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) }).first(),
      uiText(glossariesPageViewMessages.createDialogTitle),
    );
    await dialog
      .getByPlaceholder(uiText(glossariesPageViewMessages.namePlaceholder))
      .fill(glossaryName);
    await dialog
      .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
      .click();
    await dialog.waitFor({ state: "hidden", timeout: 30_000 });

    await openPage(page, glossariesPath, "page-glossaries");
    await page.getByText(glossaryName).first().click();
    await page.waitForURL((url) => /\/glossaries\/[^/]+$/.test(url.pathname), {
      timeout: 30_000,
    });
    await page
      .getByRole("heading", { name: glossaryName })
      .waitFor({ state: "visible", timeout: 30_000 });
  }, 180_000);
});

describe("glossary creation, rename and deletion", () => {
  useE2eBrowser();

  // @journey term.create
  it(
    "HL-1388: creates a glossary with a description and source locale, and reopens it empty from the library",
    async () => {
      const page = getE2ePage();
      const workspace = await startAsManager(page);
      const slug = workspace.identity.organizationSlug;
      const name = `Checkout terms ${Date.now()}`;
      const description = "Words used across the checkout flow";

      const dialog = await openCreateDialog(page, slug);
      await dialog.getByPlaceholder(uiText(libraryMessages.namePlaceholder)).fill(name);
      await dialog
        .getByRole("button", { name: `${uiText(libraryMessages.sourceLocaleLabel)}:` })
        .click();
      await page.getByRole("option", { name: languageOptionText("de-DE") }).click();
      await dialog
        .getByPlaceholder(uiText(libraryMessages.descriptionPlaceholder))
        .fill(description);
      await dialog.getByRole("button", { name: uiText(libraryMessages.createGlossary) }).click();

      const glossaryId = await waitForPathId(page, /\/glossaries\/[^/]+$/);
      await waitForText(page, uiText(glossariesPageContentMessages.glossaryCreated));
      expect(await readGlossaryRow(glossaryId)).toEqual({
        name,
        description,
        sourceLocale: "de-DE",
      });

      await openPage(page, libraryPath(slug), "page-glossaries");
      await expectLibraryFinds(page, name, glossaryId);
      await libraryLink(page, name).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/glossaries/${glossaryId}`), {
        timeout: UI_TIMEOUT_MS,
      });
      const glossary = page.getByTestId("page-glossary");
      await glossary.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await glossary
        .getByRole("heading", { name, exact: true })
        .waitFor({ state: "attached", timeout: UI_TIMEOUT_MS });
      expect(await nameField(page).inputValue()).toBe(name);
      await glossary.getByText(description, { exact: true }).waitFor({ state: "visible" });
      await glossary
        .getByText(
          uiText(glossaryConceptStatusTableMessages.subtitleSourceLocale, { language: "de-DE" }),
        )
        .waitFor({ state: "visible" });
      await glossary
        .getByText(uiText(detailMessages.targetLanguageCount, { count: 0 }))
        .waitFor({ state: "visible" });
      await glossary
        .getByText(uiText(detailMessages.noConcepts), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await liveConceptIds(glossaryId)).toEqual([]);
      await expectUnrelatedUntouched(workspace);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.create.change
  it(
    "HL-1388: renames a glossary, and after a reload only the new name finds the same glossary",
    async () => {
      const page = getE2ePage();
      const workspace = await startAsManager(page);
      const slug = workspace.identity.organizationSlug;
      const oldName = `Billing words ${Date.now()}`;
      const newName = `Payments glossary ${Date.now()}`;
      const glossary = await seedGlossary(workspace.organizationId, { name: oldName });

      const field = await openGlossary(page, slug, glossary.id);
      expect(await field.inputValue()).toBe(oldName);
      await field.fill(newName);
      await field.press("Enter");
      await waitForText(page, uiText(detailMessages.glossaryNameUpdated));
      await vi.waitFor(async () => {
        expect((await readGlossaryRow(glossary.id))?.name).toBe(newName);
      }, DB_WAIT);

      await page.reload({ waitUntil: "domcontentloaded" });
      await nameField(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await nameField(page).inputValue()).toBe(newName);

      await openPage(page, libraryPath(slug), "page-glossaries");
      await searchLibrary(page, slug, newName);
      // Filtered to the new name, the list shows the renamed glossary and no link under the old one.
      await expectLibraryFinds(page, newName, glossary.id);
      expect(await libraryLink(page, oldName).count()).toBe(0);

      await searchLibrary(page, slug, oldName);
      await expectLibraryOmits(page, oldName, glossary.id);
      await expectLibraryOmits(page, newName, glossary.id);

      expect(await glossaryIdsInWorkspace(workspace.organizationId, newName)).toEqual([
        glossary.id,
      ]);
      expect(await glossaryIdsInWorkspace(workspace.organizationId, oldName)).toEqual([]);
      await expectUnrelatedUntouched(workspace);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.create.change
  it(
    "HL-1388: deletes a glossary with a concept, and its old URL and terms are gone while the unrelated glossary stays",
    async () => {
      const page = getE2ePage();
      const workspace = await startAsManager(page);
      const slug = workspace.identity.organizationSlug;
      const name = `Doomed glossary ${Date.now()}`;
      const glossary = await seedGlossary(workspace.organizationId, {
        name,
        localeCoverage: ["fr-FR"],
      });

      const conceptId = await addConceptInApp(
        page,
        slug,
        glossary.id,
        "en-US",
        OWN_CONCEPT["en-US"],
      );
      expect(await liveConceptIds(glossary.id)).toEqual([conceptId]);
      expect(await countGlossaryTermRows(glossary.id)).toBe(1);

      await openGlossary(page, slug, glossary.id);
      const question = await openDeleteConfirmation(page, name);
      await question.dialog
        .getByText(uiText(deleteMessages.noProjects), { exact: true })
        .waitFor({ state: "visible" });
      expect(await question.confirm.isEnabled()).toBe(false);
      await question.name.fill(name);
      const deleteCall = page.waitForResponse(
        (response) =>
          isGoSvcCall(response.request(), "DELETE", goSvcGlossaryPath(slug, glossary.id)),
        { timeout: UI_TIMEOUT_MS },
      );
      await question.confirm.click({ timeout: UI_TIMEOUT_MS });
      expect((await deleteCall).status()).toBe(204);
      await waitForText(page, uiText(detailMessages.glossaryDeleted));
      await page.waitForURL((url) => url.pathname.endsWith("/glossaries"), {
        timeout: UI_TIMEOUT_MS,
      });

      expect(await readGlossaryRow(glossary.id)).toBeNull();
      expect(await liveConceptIds(glossary.id)).toEqual([]);
      expect(await countGlossaryTermRows(glossary.id)).toBe(0);
      expect(await glossaryIdsInWorkspace(workspace.organizationId)).toEqual([
        workspace.unrelated.id,
      ]);

      await openPage(page, libraryPath(slug), "page-glossaries");
      await expectLibraryFinds(page, workspace.unrelated.name, workspace.unrelated.id);
      await expectLibraryOmits(page, name, glossary.id);

      await expectNotFound(page, glossaryPath(slug, glossary.id));
      await expectNotFound(page, conceptPath(slug, glossary.id, conceptId));

      await expectUnrelatedUntouched(workspace);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.create.refused
  it(
    "HL-1388: refuses a whitespace-only name, then creates exactly one glossary",
    async () => {
      const page = getE2ePage();
      const workspace = await startAsManager(page);
      const slug = workspace.identity.organizationSlug;
      const name = `Support glossary ${Date.now()}`;
      const creates = recordGoSvcCalls(page, "POST", `/v1/orgs/${slug}/glossaries`);

      try {
        const dialog = await openCreateDialog(page, slug);
        const nameInput = dialog.getByPlaceholder(uiText(libraryMessages.namePlaceholder));
        const create = dialog.getByRole("button", {
          name: uiText(libraryMessages.createGlossary),
        });
        await nameInput.fill("    ");
        await create.click();
        await dialog
          .getByText(uiText(glossariesPageContentMessages.nameRequired), { exact: true })
          .waitFor({ state: "visible" });
        expect(await dialog.isVisible()).toBe(true);
        expect(creates.calls).toEqual([]);
        expect(await glossaryIdsInWorkspace(workspace.organizationId)).toEqual([
          workspace.unrelated.id,
        ]);

        await nameInput.fill(name);
        await create.click();
        const glossaryId = await waitForPathId(page, /\/glossaries\/[^/]+$/);
        await waitForText(page, uiText(glossariesPageContentMessages.glossaryCreated));

        expect(creates.calls).toHaveLength(1);
        expect(await glossaryIdsInWorkspace(workspace.organizationId, name)).toEqual([glossaryId]);
        expect((await glossaryIdsInWorkspace(workspace.organizationId)).sort()).toEqual(
          [glossaryId, workspace.unrelated.id].sort(),
        );
      } finally {
        creates.stop();
      }
      await expectUnrelatedUntouched(workspace);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.create.change
  it(
    "HL-1388: keeps the name and concept after a cancelled rename and a dismissed delete",
    async () => {
      const page = getE2ePage();
      const workspace = await startAsManager(page);
      const slug = workspace.identity.organizationSlug;
      const name = `Keep me ${Date.now()}`;
      const glossary = await seedGlossary(workspace.organizationId, {
        name,
        concepts: { dashboard: OWN_CONCEPT },
      });
      const renames = recordGoSvcCalls(page, "PATCH", goSvcGlossaryPath(slug, glossary.id));

      try {
        // Escape cancels the rename.
        const field = await openGlossary(page, slug, glossary.id);
        await field.fill(`Renamed ${name}`);
        await field.press("Escape");
        await vi.waitFor(async () => expect(await field.inputValue()).toBe(name), DB_WAIT);
        await page.reload({ waitUntil: "domcontentloaded" });
        await nameField(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await nameField(page).inputValue()).toBe(name);
        await page
          .getByTestId("page-glossary")
          .getByText(OWN_CONCEPT["en-US"], { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(renames.calls).toEqual([]);
        expect((await readGlossaryRow(glossary.id))?.name).toBe(name);
        expect(await readGlossary(glossary.id)).toEqual({ dashboard: OWN_CONCEPT });

        // Cancel dismisses the delete confirmation.
        const { dialog, cancel } = await openDeleteConfirmation(page, name);
        await cancel.click();
        await dialog.waitFor({ state: "hidden" });
        await page.reload({ waitUntil: "domcontentloaded" });
        await nameField(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await nameField(page).inputValue()).toBe(name);
        await page
          .getByTestId("page-glossary")
          .getByText(OWN_CONCEPT["en-US"], { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      } finally {
        renames.stop();
      }

      expect(await readGlossaryRow(glossary.id)).toMatchObject({ name });
      expect(await readGlossary(glossary.id)).toEqual({ dashboard: OWN_CONCEPT });
      await expectUnrelatedUntouched(workspace);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.create.change
  it(
    "HL-1388: shows an error when a rename fails, keeps the stored name, and a retry saves it",
    async () => {
      const page = getE2ePage();
      const workspace = await startAsManager(page);
      const slug = workspace.identity.organizationSlug;
      const name = `Marketing words ${Date.now()}`;
      const newName = `Campaign glossary ${Date.now()}`;
      const failure = "E2E: the rename failed on purpose";
      const glossary = await seedGlossary(workspace.organizationId, { name });
      const apiPath = goSvcGlossaryPath(slug, glossary.id);

      const field = await openGlossary(page, slug, glossary.id);
      const route = await failNextRequest(page, "PATCH", apiPath, failure);
      try {
        await field.fill(newName);
        const [refused] = await Promise.all([
          page.waitForResponse((response) => isGoSvcCall(response.request(), "PATCH", apiPath), {
            timeout: UI_TIMEOUT_MS,
          }),
          field.press("Enter"),
        ]);
        expect(refused.status()).toBe(500);
        await waitForText(page, failure);
        // The field goes back to the stored name.
        await vi.waitFor(async () => expect(await field.inputValue()).toBe(name), DB_WAIT);
        expect((await readGlossaryRow(glossary.id))?.name).toBe(name);

        await field.fill(newName);
        const [saved] = await Promise.all([
          page.waitForResponse((response) => isGoSvcCall(response.request(), "PATCH", apiPath), {
            timeout: UI_TIMEOUT_MS,
          }),
          field.press("Enter"),
        ]);
        expect(saved.status()).toBe(200);
      } finally {
        await route.remove();
      }
      await waitForText(page, uiText(detailMessages.glossaryNameUpdated));
      await vi.waitFor(async () => {
        expect((await readGlossaryRow(glossary.id))?.name).toBe(newName);
      }, DB_WAIT);

      await page.reload({ waitUntil: "domcontentloaded" });
      await nameField(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await nameField(page).inputValue()).toBe(newName);
      expect(await glossaryIdsInWorkspace(workspace.organizationId, newName)).toEqual([
        glossary.id,
      ]);
      await expectUnrelatedUntouched(workspace);
    },
    TEST_TIMEOUT_MS,
  );
});
