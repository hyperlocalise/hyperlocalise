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

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { memoryDetailsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/memory-details-dialog.messages";
import { memoryRowActionsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/memory-row-actions.messages";
import { tmImportExportPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-export-panel.messages";
import { tmImportHistoryMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-history.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";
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
  callGoSvc,
  failNextGoSvcRequest,
  goSvcOrgUrl,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import { chooseMenuItem, localIds, seedMemory } from "../helpers/library-fixture";
import { SAVED, seedRoleMemory } from "../helpers/memory-role-fixture";
import {
  memoryMenuButton,
  openMemoryPage,
  seedEntries,
  textField,
} from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const rowMessages = memoryRowActionsMessages;
const detailsMessages = memoryDetailsDialogMessages;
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
});
