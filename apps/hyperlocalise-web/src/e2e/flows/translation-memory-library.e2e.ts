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

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { createMemoryDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/create-memory-dialog.messages";
import { deleteMemoryDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/delete-memory-dialog.messages";
import { memoryDetailsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/memory-details-dialog.messages";
import { memoryRowActionsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/memory-row-actions.messages";
import { translationMemoriesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-page-view.messages";
import { projectLocalePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-locale-picker.messages";
import { tmImportExportPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-export-panel.messages";
import { tmImportHistoryMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-history.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";
import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  chooseMemoryLocales,
  chooseMemoryProjects,
  createMemoryNameField,
  openCreateMemoryDialog,
  submitCreateMemory,
} from "../helpers/create-memory-fixture";
import {
  callGoSvc,
  failNextGoSvcRequest,
  goSvcOrgUrl,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  chooseMenuItem,
  localIds,
  seedMemory,
  waitForPathId,
} from "../helpers/library-fixture";
import { SAVED, seedRoleMemory } from "../helpers/memory-role-fixture";
import {
  chooseLocale,
  memoryMenuButton,
  openMemoryPage,
  seedEntries,
  snapshotEntries,
  textField,
} from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const createMessages = createMemoryDialogMessages;
const rowMessages = memoryRowActionsMessages;
const detailsMessages = memoryDetailsDialogMessages;
const deleteMessages = deleteMemoryDialogMessages;
const pageMessages = translationMemoryDetailPageContentMessages;

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const DESCRIPTION_LIMIT = 280;

/** Signs in as a new admin, in a workspace with two memories that have one entry each. */
async function signInWithMemories(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const suffix = randomUUID().slice(0, 8);
  const memory = await seedMemory(organizationId, `Product UI ${suffix}`);
  const other = await seedMemory(organizationId, `Marketing ${suffix}`);
  for (const { id } of [memory, other]) {
    await seedEntries(id, [{ sourceText: "Save changes", targetText: "Enregistrer" }]);
  }
  return { identity, slug: identity.organizationSlug, organizationId, suffix, memory, other };
}

async function openLibrary(page: Page, slug: string) {
  await openPage(
    page,
    organizationPath(slug, "/translation-memories"),
    "page-translation-memories",
  );
  await dismissUpdateAnnouncer(page, 1_000);
}

/** The button that opens the actions of a memory in the library. */
function rowMenuButton(page: Page, memoryName: string) {
  return page.getByRole("button", {
    name: uiText(rowMessages.trigger, { memoryName }),
    exact: true,
  });
}

/** The actions a memory offers in the library, in order. */
async function readRowActions(page: Page, memoryName: string) {
  await rowMenuButton(page, memoryName).click({ timeout: UI_TIMEOUT_MS });
  const items = page.getByRole("menuitem");
  await items.first().waitFor({ state: "visible" });
  const labels = await items.allInnerTexts();
  await page.keyboard.press("Escape");
  await items.first().waitFor({ state: "hidden" });
  return labels;
}

function detailsDialog(page: Page) {
  return page.getByRole("dialog", { name: uiText(detailsMessages.title), exact: true });
}

async function saveDetails(page: Page) {
  await detailsDialog(page)
    .getByRole("button", { name: uiText(detailsMessages.save), exact: true })
    .click();
}

async function readMemory(memoryId: string) {
  const [memory] = await db
    .select({ name: schema.memories.name, description: schema.memories.description })
    .from(schema.memories)
    .where(eq(schema.memories.id, memoryId));
  return memory;
}

/** The memories of a workspace that have this name, with their languages and project links. */
async function readCreated(organizationId: string, name: string) {
  const memories = await db
    .select({
      id: schema.memories.id,
      sourceLocale: schema.memories.sourceLocale,
      targetLocales: schema.memories.targetLocales,
    })
    .from(schema.memories)
    .where(and(eq(schema.memories.organizationId, organizationId), eq(schema.memories.name, name)));
  return Promise.all(
    memories.map(async (memory) => ({
      ...memory,
      targetLocales: memory.targetLocales?.toSorted(),
      links: await db
        .select({
          projectId: schema.projectMemories.projectId,
          priority: schema.projectMemories.priority,
          writable: schema.projectMemories.writable,
        })
        .from(schema.projectMemories)
        .where(eq(schema.projectMemories.memoryId, memory.id))
        .orderBy(schema.projectMemories.priority),
    })),
  );
}

/** The dialog that confirms deleting a memory, and the parts of it a test uses. */
function deleteDialog(page: Page, memoryName: string) {
  const dialog = page.getByRole("alertdialog", {
    name: uiText(deleteMessages.title, { memoryName }),
    exact: true,
  });
  return {
    dialog,
    name: textField(dialog, uiText(deleteMessages.confirmNameLabel, { memoryName })),
    confirm: dialog.getByRole("button", { name: uiText(deleteMessages.confirm), exact: true }),
  };
}

async function countProjectLinks(memoryId: string) {
  return db.$count(schema.projectMemories, eq(schema.projectMemories.memoryId, memoryId));
}

function memoryUrl(auth: GoSvcAuth, slug: string, memoryId: string) {
  return goSvcOrgUrl(auth, slug, "translation-memories", memoryId);
}

describe("the translation memory library", () => {
  useE2eBrowser();

  // @journey tm.library.actions > tm.details
  it(
    "HL-1627: renames the chosen memory from its row, then edits it from its own page",
    async () => {
      const page = getE2ePage();
      const { slug, suffix, memory, other } = await signInWithMemories(page);
      const renamed = `Product strings ${suffix}`;
      const description = `Strings of the web app ${suffix}`;

      await openLibrary(page, slug);
      await chooseMenuItem(page, rowMenuButton(page, memory.name), uiText(rowMessages.rename));
      const dialog = detailsDialog(page);
      await dialog.waitFor({ state: "visible" });
      const name = textField(dialog, uiText(detailsMessages.nameLabel));
      expect(await name.inputValue()).toBe(memory.name);
      // An entry has fixed the source language, and the dialog says so.
      const sourceLocale = textField(dialog, uiText(detailsMessages.sourceLocaleLabel));
      expect(await sourceLocale.inputValue()).toContain("en-US");
      expect(await sourceLocale.isEditable()).toBe(false);
      await dialog
        .getByText(uiText(detailsMessages.sourceLocaleFixed), { exact: true })
        .waitFor({ state: "visible" });

      await name.fill(renamed);
      await textField(dialog, uiText(detailsMessages.descriptionLabel)).fill(description);
      await dialog
        .getByText(
          uiText(detailsMessages.characterCount, {
            current: description.length,
            max: DESCRIPTION_LIMIT,
          }),
          { exact: true },
        )
        .waitFor({ state: "visible" });
      await saveDetails(page);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      // The library shows it without a reload.
      const row = page
        .getByRole("row")
        .filter({ has: page.getByRole("link", { name: renamed, exact: true }) });
      await row.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await row.getByText(description, { exact: true }).waitFor({ state: "visible" });
      expect(await readMemory(memory.id)).toEqual({ name: renamed, description });
      expect(await readMemory(other.id)).toEqual({ name: other.name, description: "" });

      await openMemoryPage(page, slug, memory.id);
      await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.editDetails));
      await dialog.waitFor({ state: "visible" });
      const pageDescription = textField(dialog, uiText(detailsMessages.descriptionLabel));
      expect(await pageDescription.inputValue()).toBe(description);
      await textField(dialog, uiText(detailsMessages.nameLabel)).fill(memory.name);
      await pageDescription.fill("");
      await saveDetails(page);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("heading", { name: memory.name, exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readMemory(memory.id)).toEqual({ name: memory.name, description: "" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.library.actions
  it(
    "HL-1627: opens the export and the import history of the chosen memory from its row",
    async () => {
      const page = getE2ePage();
      const { slug, memory, other } = await signInWithMemories(page);

      for (const [target, action, title] of [
        [memory, rowMessages.export, tmImportExportPanelMessages.exportTitle],
        [other, rowMessages.importHistory, tmImportHistoryMessages.title],
      ] as const) {
        await openLibrary(page, slug);
        await chooseMenuItem(page, rowMenuButton(page, target.name), uiText(action));
        await page
          .getByRole("dialog", { name: uiText(title) })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // The address no longer asks for the dialog, so a reload does not open it again.
        await vi.waitFor(() => {
          const url = new URL(page.url());
          expect(url.pathname).toMatch(new RegExp(`/translation-memories/${target.id}$`));
          expect(url.search).toBe("");
        }, SAVED);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.details.failed
  it(
    "HL-1627: keeps what was typed when the details cannot be saved, and refuses an empty name",
    async () => {
      const page = getE2ePage();
      const { slug, suffix, memory } = await signInWithMemories(page);
      const renamed = `Product strings ${suffix}`;
      const auth = await openMemoryPage(page, slug, memory.id);

      await openLibrary(page, slug);
      await chooseMenuItem(page, rowMenuButton(page, memory.name), uiText(rowMessages.rename));
      const dialog = detailsDialog(page);
      const name = textField(dialog, uiText(detailsMessages.nameLabel));
      await name.fill("  ");
      await saveDetails(page);
      await dialog
        .getByText(uiText(detailsMessages.nameRequired), { exact: true })
        .waitFor({ state: "visible" });

      const message = `The details were not saved ${suffix}`;
      const failSave = await failNextGoSvcRequest(
        page,
        "PATCH",
        new URL(memoryUrl(auth, slug, memory.id)).pathname,
        message,
      );
      await name.fill(renamed);
      await saveDetails(page);
      await dialog
        .getByRole("alert")
        .filter({ hasText: message })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(failSave.wasFailed()).toBe(true);
      expect(await name.inputValue()).toBe(renamed);
      expect(await readMemory(memory.id)).toEqual({ name: memory.name, description: "" });
      await failSave.stop();

      await saveDetails(page);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readMemory(memory.id)).toEqual({ name: renamed, description: "" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.library.readonly
  it(
    "HL-1627: offers no change to a synced memory or to a reviewer, and go-svc refuses both",
    async () => {
      const page = getE2ePage();
      const { identity, slug, organizationId, suffix, memory } = await signInWithMemories(page);
      const synced = await seedRoleMemory(organizationId, {
        name: `Crowdin memory ${suffix}`,
        source: "external_tms",
      });
      const readOnly = [rowMessages.open, rowMessages.export, rowMessages.importHistory].map(
        (message) => uiText(message),
      );
      const expectRefused = async (auth: GoSvcAuth, target: { id: string; name: string }) => {
        const url = memoryUrl(auth, slug, target.id);
        const refusals = [
          await callGoSvc(auth, "PATCH", url, { name: "Renamed" }),
          await callGoSvc(auth, "DELETE", url),
        ];
        expect(refusals.map(({ status }) => status)).toEqual([403, 403]);
        expect(await readMemory(target.id)).toEqual({ name: target.name, description: "" });
      };

      const adminAuth = await openMemoryPage(page, slug, synced.id);
      await openLibrary(page, slug);
      expect(await readRowActions(page, synced.name)).toEqual(readOnly);
      expect(await readRowActions(page, memory.name)).toEqual(
        [
          rowMessages.open,
          rowMessages.rename,
          rowMessages.export,
          rowMessages.importHistory,
          rowMessages.delete,
        ].map((message) => uiText(message)),
      );
      await expectRefused(adminAuth, synced);

      const reviewer = await provisionWorkspaceMember(identity, "reviewer");
      await page.context().clearCookies();
      await loginAsIdentity(page, reviewer);
      const reviewerAuth = await openMemoryPage(page, slug, memory.id);
      await openLibrary(page, slug);
      expect(await readRowActions(page, memory.name)).toEqual(readOnly);
      await expectRefused(reviewerAuth, memory);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.library.actions > tm.delete.stopped > tm.delete
  it(
    "HL-1628: shows the projects a deletion affects, and deletes only once the name is typed",
    async () => {
      const page = getE2ePage();
      const { identity, slug, memory, other } = await signInWithMemories(page);
      const website = await provisionNativeProjectFixture(identity, "Website");
      const helpCenter = await provisionNativeProjectFixture(identity, "Help center");
      await attachMemory(website, memory.id);
      await attachMemory(helpCenter, memory.id);
      await attachMemory(website, other.id);
      const entries = await snapshotEntries(memory.id);
      const otherEntries = await snapshotEntries(other.id);

      await openLibrary(page, slug);
      const openDelete = () =>
        chooseMenuItem(page, rowMenuButton(page, memory.name), uiText(rowMessages.delete));
      const { dialog, name, confirm } = deleteDialog(page, memory.name);
      await openDelete();
      for (const text of [
        uiText(deleteMessages.description, { count: 1 }),
        uiText(deleteMessages.affectedProjects, { count: 2 }),
        website.projectName,
        helpCenter.projectName,
        uiText(deleteMessages.translationsStay),
      ]) {
        await dialog
          .getByText(text, { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      expect(await confirm.isEnabled()).toBe(false);
      await name.fill(other.name);
      expect(await confirm.isEnabled()).toBe(false);
      await name.fill(memory.name);
      await vi.waitFor(async () => expect(await confirm.isEnabled()).toBe(true), SAVED);

      // Cancel, then Export first: neither deletes.
      await dialog
        .getByRole("button", { name: uiText(deleteMessages.cancel), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      await openDelete();
      await dialog.getByText(uiText(deleteMessages.exportFirst), { exact: true }).click();
      await page
        .getByRole("dialog", { name: uiText(tmImportExportPanelMessages.exportTitle) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(new URL(page.url()).pathname).toMatch(new RegExp(`/${memory.id}$`));
      expect(await snapshotEntries(memory.id)).toEqual(entries);
      expect(await countProjectLinks(memory.id)).toBe(2);

      await openLibrary(page, slug);
      await openDelete();
      expect(await name.inputValue()).toBe("");
      await name.fill(memory.name);
      await confirm.click({ timeout: UI_TIMEOUT_MS });
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await rowMenuButton(page, memory.name).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await rowMenuButton(page, other.name).waitFor({ state: "visible" });

      expect(await readMemory(memory.id)).toBeUndefined();
      expect(await snapshotEntries(memory.id)).toEqual({});
      expect(await countProjectLinks(memory.id)).toBe(0);
      expect(await snapshotEntries(other.id)).toEqual(otherEntries);
      expect(await countProjectLinks(other.id)).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.delete.failed > tm.delete
  it(
    "HL-1628: keeps the memory when deleting it from its page fails, and deletes it on the next try",
    async () => {
      const page = getE2ePage();
      const { slug, suffix, memory } = await signInWithMemories(page);
      const entries = await snapshotEntries(memory.id);
      const auth = await openMemoryPage(page, slug, memory.id);
      const message = `The memory was not deleted ${suffix}`;
      const failDelete = await failNextGoSvcRequest(
        page,
        "DELETE",
        new URL(memoryUrl(auth, slug, memory.id)).pathname,
        message,
      );

      await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.deleteMemory));
      const { dialog, name, confirm } = deleteDialog(page, memory.name);
      await dialog
        .getByText(uiText(deleteMessages.noProjects), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await name.fill(memory.name);
      await confirm.click({ timeout: UI_TIMEOUT_MS });
      await dialog
        .getByRole("alert")
        .filter({ hasText: message })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(failDelete.wasFailed()).toBe(true);
      expect(await snapshotEntries(memory.id)).toEqual(entries);
      await failDelete.stop();

      await confirm.click({ timeout: UI_TIMEOUT_MS });
      await page.waitForURL((url) => url.pathname.endsWith("/translation-memories"), {
        timeout: UI_TIMEOUT_MS,
      });
      expect(await readMemory(memory.id)).toBeUndefined();
      expect(await snapshotEntries(memory.id)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.create.locales > tm.details
  it(
    "HL-1626: creates an empty memory with its languages and projects, whose source is then fixed",
    async () => {
      const page = getE2ePage();
      const { identity, slug, organizationId, suffix, memory } = await signInWithMemories(page);
      const website = await provisionNativeProjectFixture(identity, "Website");
      const helpCenter = await provisionNativeProjectFixture(identity, "Help center");
      const unused = await provisionNativeProjectFixture(identity, "Docs");
      await attachMemory(helpCenter, memory.id);
      const name = `Onboarding emails ${suffix}`;

      const dialog = await openCreateMemoryDialog(page, slug);
      await createMemoryNameField(dialog).fill(name);
      await chooseMemoryLocales(dialog, {
        sourceLocale: "en-US",
        targetLocales: ["de-DE", "fr-FR"],
      });
      const says = (text: string) =>
        dialog.getByText(text, { exact: true }).waitFor({ state: "visible" });
      await says(uiText(createMessages.sourceLocaleHint));
      await chooseMemoryProjects(dialog, [website.projectName, helpCenter.projectName]);
      await says(
        uiText(createMessages.projectsHint, { role: uiText(memoryRoleSelectMessages.reference) }),
      );
      await submitCreateMemory(dialog);

      const memoryId = await waitForPathId(page, /\/translation-memories\/[^/]+$/);
      await page
        .getByRole("heading", { name, exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Read-only in both, and after the memory that the help center already had.
      expect(await readCreated(organizationId, name)).toEqual([
        {
          id: memoryId,
          sourceLocale: "en-US",
          targetLocales: ["de-DE", "fr-FR"],
          links: [
            { projectId: website.projectId, priority: 0, writable: false },
            { projectId: helpCenter.projectId, priority: 1, writable: false },
          ],
        },
      ]);
      expect(
        await db.$count(
          schema.projectMemories,
          eq(schema.projectMemories.projectId, unused.projectId),
        ),
      ).toBe(0);

      // Without entries the source can still change.
      const auth = await openMemoryPage(page, slug, memoryId);
      const details = detailsDialog(page);
      const sourceLabel = uiText(projectLocalePickerMessages.sourceLocaleLabel);
      await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.editDetails));
      await chooseLocale(details, sourceLabel, "ja-JP");
      await saveDetails(page);
      await details.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readCreated(organizationId, name)).toMatchObject([
        { sourceLocale: "ja-JP", targetLocales: ["de-DE", "fr-FR"] },
      ]);

      // With an entry the dialog only shows it, and go-svc refuses another.
      await seedEntries(memoryId, [
        {
          sourceText: "保存",
          targetText: "Speichern",
          sourceLocale: "ja-JP",
          targetLocale: "de-DE",
        },
      ]);
      await openMemoryPage(page, slug, memoryId);
      await chooseMenuItem(page, memoryMenuButton(page), uiText(pageMessages.editDetails));
      const fixed = textField(details, uiText(detailsMessages.sourceLocaleLabel));
      expect(await fixed.inputValue()).toContain("ja-JP");
      expect(await fixed.isEditable()).toBe(false);
      const refused = await callGoSvc(auth, "PATCH", memoryUrl(auth, slug, memoryId), {
        sourceLocale: "en-US",
      });
      expect(refused.status, refused.text).toBe(409);
      expect(refused.text).toContain("memory_source_locale_fixed");
      expect(await readCreated(organizationId, name)).toMatchObject([{ sourceLocale: "ja-JP" }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.create.failed > tm.create.locales
  it(
    "HL-1626: creates nothing until the form is complete and go-svc accepts all of it",
    async () => {
      const page = getE2ePage();
      const { identity, slug, organizationId, suffix, memory } = await signInWithMemories(page);
      const website = await provisionNativeProjectFixture(identity, "Website");
      const name = `Onboarding emails ${suffix}`;
      const auth = await openMemoryPage(page, slug, memory.id);
      const createUrl = goSvcOrgUrl(auth, slug, "translation-memories");

      // A project that is not there undoes the whole request.
      const refused = await callGoSvc(auth, "POST", createUrl, {
        name,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        projectIds: [website.projectId, `project_missing_${suffix}`],
      });
      expect(refused.status, refused.text).toBe(404);
      expect(await readCreated(organizationId, name)).toEqual([]);

      const dialog = await openCreateMemoryDialog(page, slug);
      await submitCreateMemory(dialog);
      for (const message of [
        createMessages.nameRequired,
        createMessages.sourceLocaleRequired,
        createMessages.targetLocalesRequired,
      ]) {
        await dialog.getByText(uiText(message), { exact: true }).waitFor({ state: "visible" });
      }

      const message = `The memory was not created ${suffix}`;
      const failCreate = await failNextGoSvcRequest(
        page,
        "POST",
        new URL(createUrl).pathname,
        message,
      );
      await createMemoryNameField(dialog).fill(name);
      await chooseMemoryLocales(dialog, { sourceLocale: "en-US", targetLocales: ["fr-FR"] });
      await chooseMemoryProjects(dialog, [website.projectName]);
      await submitCreateMemory(dialog);
      await dialog
        .getByRole("alert")
        .filter({ hasText: message })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(failCreate.wasFailed()).toBe(true);
      expect(await createMemoryNameField(dialog).inputValue()).toBe(name);
      expect(await readCreated(organizationId, name)).toEqual([]);
      await failCreate.stop();

      await submitCreateMemory(dialog);
      await waitForPathId(page, /\/translation-memories\/[^/]+$/);
      expect(await readCreated(organizationId, name)).toMatchObject([
        { sourceLocale: "en-US", links: [{ projectId: website.projectId }] },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.create
  it(
    "HL-1626: switches from an empty memory to a file import, without creating anything",
    async () => {
      const page = getE2ePage();
      const { slug, organizationId } = await signInWithMemories(page);
      const count = () =>
        db.$count(schema.memories, eq(schema.memories.organizationId, organizationId));
      const before = await count();

      const dialog = await openCreateMemoryDialog(page, slug);
      await dialog
        .getByRole("button", { name: uiText(createMessages.importFile), exact: true })
        .click();
      const fileDialog = page.getByRole("dialog", {
        name: uiText(translationMemoriesPageViewMessages.importDialogTitle),
        exact: true,
      });
      await fileDialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await dialog.waitFor({ state: "hidden" });
      expect(await fileDialog.locator('input[type="file"]').count()).toBe(1);
      expect(await count()).toBe(before);
    },
    TEST_TIMEOUT_MS,
  );
});
