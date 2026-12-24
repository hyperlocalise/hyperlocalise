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
 *
 * The two steps between choosing a translation memory file and saving it: where each language goes,
 * then what the import changes. The mapping runs in the interchange Lambda.
 */
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { translationMemoriesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-page-view.messages";
import { tmImportExportPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-export-panel.messages";
import { tmImportReviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-review.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import { callGoSvc, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { downloadWith } from "../helpers/glossary-interchange-fixture";
import { csvFile, localIds, seedMemory, waitForPathId } from "../helpers/library-fixture";
import {
  confirmMemoryImport,
  importEntriesButton,
  openMemoryPage,
  previewImportButton,
  previewMemoryImport,
  readAttempt,
  readMemoryContent,
  seedEntries,
  snapshotEntries,
  startMemoryImport,
} from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const messages = tmImportReviewMessages;

const FILE = csvFile("campaign.csv", [
  "source_locale,target_locale,source_text,target_text",
  "en-US,fr-FR,Save changes,Sauvegarder",
  "en-US,fr-FR,Cancel,Annuler",
  "en-US,fr-FR,Log out,Quitter",
  "en-US,de-DE,Log out,Abmelden",
  "en-US,ja-JP,Log out,ログアウト",
]);

async function signIn(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  return { slug: identity.organizationSlug, organizationId };
}

function button(page: Page, message: (typeof messages)[keyof typeof messages]) {
  return page.getByRole("button", { name: uiText(message), exact: true });
}

/** The field that says where a language of the file is saved. */
const saveAs = (language: string) => uiText(messages.saveLocaleAs, { language });

async function skipLanguage(page: Page, language: string) {
  await page.getByRole("combobox", { name: saveAs(language), exact: true }).click();
  const option = page.getByRole("option", { name: uiText(messages.skipLocale), exact: true });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Saves a language in a locale that the list does not have. */
async function typeLocale(page: Page, language: string, locale: string) {
  await page.getByRole("combobox", { name: saveAs(language), exact: true }).click();
  await page.getByRole("option", { name: uiText(messages.otherLocale), exact: true }).click();
  await page
    .getByRole("textbox", { name: uiText(messages.otherLocaleLabel), exact: true })
    .fill(locale);
  await button(page, messages.useLocale).click();
}

const memoryIds = async (organizationId: string) =>
  (
    await db
      .select({ id: schema.memories.id })
      .from(schema.memories)
      .where(eq(schema.memories.organizationId, organizationId))
  ).map(({ id }) => id);

describe("translation memory import steps", () => {
  useE2eBrowser();

  // @journey tm.import > tm.import.languages > tm.import.preview
  it(
    "HL-1632: maps and skips languages, previews the changes, and saves only the confirmed preview",
    async () => {
      const page = getE2ePage();
      const { slug, organizationId } = await signIn(page);
      const memory = await seedMemory(organizationId);
      await seedEntries(memory.id, [
        { sourceText: "Save changes", targetText: "Enregistrer" },
        { sourceText: "Cancel", targetText: "Annuler" },
      ]);
      const before = await snapshotEntries(memory.id);

      const attemptId = await startMemoryImport(page, slug, memory.id, FILE);
      await previewImportButton(page).waitFor({ state: "visible", timeout: 120_000 });
      await skipLanguage(page, "Japanese (Japan)");
      const first = await previewMemoryImport(page, attemptId);
      expect(first.counts).toMatchObject({
        // Keep existing leaves "Save changes" as it is.
        summary: { new: 2, updated: 0, unchanged: 1, skipped: 2 },
      });
      await page
        .getByText(uiText(messages.reasonLocaleSkipped, { language: "Japanese (Japan)" }), {
          exact: true,
        })
        .waitFor({ state: "visible" });
      await page
        .getByText(uiText(messages.reasonSourceExists), { exact: true })
        .waitFor({ state: "visible" });

      const report = await downloadWith(page, button(page, messages.downloadReport));
      expect(report.filename).toBe("campaign-changes.csv");
      const rows = report.body.toString("utf8");
      expect(rows).toContain("Abmelden");
      expect(rows).toContain("source_exists");
      expect(rows).toContain("locale_skipped");

      // Back to the languages: the earlier choice is still there. Now German goes to Austria.
      await button(page, messages.back).click();
      expect(
        await page
          .getByRole("combobox", { name: saveAs("Japanese (Japan)"), exact: true })
          .textContent(),
      ).toContain(uiText(messages.skipLocale));
      await typeLocale(page, "German (Germany)", "de-at");
      const second = await previewMemoryImport(page, attemptId, {
        approved: true,
        overwrite: true,
      });
      expect(second.counts).toMatchObject({
        summary: { new: 2, updated: 1, unchanged: 1, skipped: 1 },
      });

      const imported = await confirmMemoryImport(page, memory.id, attemptId, before);
      expect(imported).toMatchObject({ status: "completed", mode: "apply" });
      expect(
        (await readMemoryContent(memory.id)).map(
          (unit) =>
            `${unit.targetLocale} ${unit.sourceText} → ${unit.targetText} (${unit.reviewStatus})`,
        ),
      ).toEqual([
        "de-AT Log out → Abmelden (approved)",
        "fr-FR Cancel → Annuler (approved)",
        "fr-FR Log out → Quitter (approved)",
        "fr-FR Save changes → Sauvegarder (approved)",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.create > tm.import.cancel
  it(
    "HL-1632: cancelling the import of a new memory removes the empty memory",
    async () => {
      const page = getE2ePage();
      const { slug, organizationId } = await signIn(page);
      const kept = await seedMemory(organizationId);
      const name = `Cancelled ${randomUUID().slice(0, 8)}`;

      await openPage(
        page,
        organizationPath(slug, "/translation-memories?create=1"),
        "page-translation-memories",
      );
      await dismissUpdateAnnouncer(page, 1_000);
      const dialog = page.getByRole("dialog");
      await dialog.locator('input[type="file"]').setInputFiles({ ...FILE, name: `${name}.csv` });
      await dialog
        .getByRole("button", {
          name: uiText(translationMemoriesPageViewMessages.createMemory),
          exact: true,
        })
        .click();
      const attemptId = await waitForPathId(page, /\/translation-memories\/[^/]+\/imports\/[^/]+$/);
      const { memoryId } = await readAttempt(attemptId);
      expect((await memoryIds(organizationId)).toSorted()).toEqual([kept.id, memoryId].toSorted());

      await previewImportButton(page).waitFor({ state: "visible", timeout: 120_000 });
      // An empty memory has nothing to keep or overwrite.
      expect(
        await page
          .getByRole("group", { name: uiText(tmImportExportPanelMessages.importConflictModeLabel) })
          .count(),
      ).toBe(0);
      await previewMemoryImport(page, attemptId);
      await button(page, messages.cancel).click();
      await page.waitForURL(/\/translation-memories$/, { timeout: UI_TIMEOUT_MS });
      expect(await memoryIds(organizationId)).toEqual([kept.id]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.cancel
  it(
    "HL-1632: cancelling an import into a memory with entries keeps the memory as it was",
    async () => {
      const page = getE2ePage();
      const { slug, organizationId } = await signIn(page);
      const memory = await seedMemory(organizationId);
      await seedEntries(memory.id, [{ sourceText: "Cancel", targetText: "Annuler" }]);
      const before = await snapshotEntries(memory.id);

      const attemptId = await startMemoryImport(page, slug, memory.id, FILE);
      await previewMemoryImport(page, attemptId);
      await button(page, messages.cancel).click();
      await page.waitForURL(new RegExp(`/translation-memories/${memory.id}$`), {
        timeout: UI_TIMEOUT_MS,
      });
      expect((await readAttempt(attemptId)).status).toBe("failed");
      expect(await snapshotEntries(memory.id)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.preview
  it(
    "HL-1632: refuses to save a preview that ran again with other choices in the meantime",
    async () => {
      const page = getE2ePage();
      const { slug, organizationId } = await signIn(page);
      const memory = await seedMemory(organizationId);
      const auth = await openMemoryPage(page, slug, memory.id);
      const attemptId = await startMemoryImport(page, slug, memory.id, FILE);
      const shown = await previewMemoryImport(page, attemptId);

      // Another tab previews the same import with every entry approved.
      const url = goSvcOrgUrl(auth, slug, "translation-memories", memory.id, "entries", "import");
      const again = await callGoSvc(auth, "POST", url, {
        attemptId,
        mode: "preview",
        reviewStatus: "approved",
      });
      expect(again.status, again.text).toBeLessThan(300);
      await vi.waitFor(
        async () => {
          const attempt = await readAttempt(attemptId);
          expect(attempt.status).toBe("preview_completed");
          expect(attempt.completedAt).not.toEqual(shown.completedAt);
        },
        { timeout: 120_000, interval: 1_000 },
      );

      const [refused] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === "POST" && response.url().endsWith("/entries/import"),
        ),
        importEntriesButton(page).click(),
      ]);
      expect(refused.status()).toBe(409);
      expect(await readMemoryContent(memory.id)).toEqual([]);
      expect((await readAttempt(attemptId)).status).toBe("preview_completed");
    },
    TEST_TIMEOUT_MS,
  );
});
