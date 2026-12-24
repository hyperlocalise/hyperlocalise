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
 * How a translation memory import ends: partly imported, nothing imported, or a file that could not
 * be read, and importing the corrected file from there.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { tmImportHistoryMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-history.messages";
import { tmImportAttemptDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-attempt-detail.messages";
import { tmImportOutcomeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-outcome.messages";
import { tmImportReviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-review.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { downloadWith } from "../helpers/glossary-interchange-fixture";
import { csvFile, localIds, seedMemory, waitForMemoryImport } from "../helpers/library-fixture";
import {
  confirmMemoryImport,
  importMemoryFile,
  previewMemoryImport,
  readAttempt,
  readMemoryContent,
  seedEntries,
  snapshotEntries,
  startMemoryImport,
} from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_WAIT = { timeout: 30_000 };
const HEADER = "source_locale,target_locale,source_text,target_text";
const messages = tmImportOutcomeMessages;

async function signInWithMemory(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  return { slug: identity.organizationSlug, memory: await seedMemory(organizationId) };
}

const report = (page: Page) => page.getByTestId("page-translation-memory-import");

/** The heading of the notice that says how the import ended. */
const outcome = (page: Page, message: (typeof messages)[keyof typeof messages]) =>
  report(page).getByRole("status").getByText(uiText(message), { exact: true });

/** The line of **What to fix** for one problem. */
const problem = (page: Page, text: string) =>
  report(page)
    .getByRole("table", { name: uiText(messages.issuesTitle), exact: true })
    .getByRole("row")
    .filter({ hasText: text });

/** Imports a corrected file from the page of an earlier import. */
async function importCorrectedFile(
  page: Page,
  earlierAttemptId: string,
  file: ReturnType<typeof csvFile>,
) {
  await report(page)
    .getByRole("button", { name: uiText(messages.importCorrected), exact: true })
    .waitFor({ state: "visible", ...UI_WAIT });
  await report(page).locator('input[type="file"]').setInputFiles(file);
  await page.waitForURL(
    ({ pathname }) => /\/imports\/[^/]+$/.test(pathname) && !pathname.endsWith(earlierAttemptId),
    { timeout: 60_000 },
  );
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

const contentOf = async (memoryId: string) =>
  (await readMemoryContent(memoryId)).map(
    (unit) => `${unit.sourceText} → ${unit.targetText} (${unit.reviewStatus})`,
  );

describe("translation memory import outcomes", () => {
  useE2eBrowser();

  // @journey tm.import > tm.import.partial
  it(
    "HL-1636: groups skipped rows with their numbers, and imports the corrected file into the same memory",
    async () => {
      const page = getE2ePage();
      const { slug, memory } = await signInWithMemory(page);

      const attempt = await importMemoryFile(
        page,
        slug,
        memory.id,
        csvFile("campaign.csv", [
          HEADER,
          "en-US,fr-FR,Save changes,Enregistrer",
          "en-US,fr-FR,Log out,",
          "en-US,fr-FR,Cancel,Annuler",
          "en-US,fr-FR,Open,",
        ]),
      );
      expect(attempt.counts).toMatchObject({
        summary: {
          new: 2,
          skipped: 2,
          skippedReasons: [{ reason: "missing_text", units: 2, rows: [3, 5] }],
        },
        saved: { pending: 2 },
        skippedReportReady: true,
      });
      await outcome(page, messages.partialTitle).waitFor({ state: "visible", ...UI_WAIT });
      const missingText = problem(page, uiText(tmImportReviewMessages.reasonMissingText));
      await missingText.getByText("3, 5", { exact: true }).waitFor({ state: "visible" });
      await missingText
        .getByText(uiText(messages.fixMissingText), { exact: true })
        .waitFor({ state: "visible" });

      const skipped = await downloadWith(
        page,
        report(page).getByRole("button", { name: uiText(messages.downloadSkipped), exact: true }),
      );
      expect(skipped.filename).toBe("campaign-skipped.csv");
      const lines = skipped.body.toString("utf8").trim().split("\r\n").slice(1);
      expect(lines.map((line) => line.split(",").slice(0, 2).join(" "))).toEqual([
        "3 skipped",
        "5 skipped",
      ]);

      const before = await snapshotEntries(memory.id);
      const corrected = await importCorrectedFile(
        page,
        attempt.id,
        csvFile("campaign-fixed.csv", [
          HEADER,
          "en-US,fr-FR,Log out,Se déconnecter",
          "en-US,fr-FR,Open,Ouvrir",
        ]),
      );
      await previewMemoryImport(page, corrected, { approved: true });
      expect(await confirmMemoryImport(page, memory.id, corrected, before)).toMatchObject({
        memoryId: memory.id,
        status: "completed",
      });
      await outcome(page, messages.completeTitle).waitFor({ state: "visible", ...UI_WAIT });
      expect((await contentOf(memory.id)).toSorted()).toEqual([
        "Cancel → Annuler (pending)",
        "Log out → Se déconnecter (approved)",
        "Open → Ouvrir (approved)",
        "Save changes → Enregistrer (pending)",
      ]);

      // Both imports are in the history, which the page leads back to.
      await report(page)
        .getByRole("link", { name: uiText(messages.history) })
        .or(report(page).getByRole("button", { name: uiText(messages.history) }))
        .first()
        .click();
      const history = page.getByRole("dialog", { name: uiText(tmImportHistoryMessages.title) });
      await history
        .getByText("campaign-fixed.csv", { exact: true })
        .first()
        .waitFor({ state: "visible", ...UI_WAIT });
      await history
        .getByText("campaign.csv", { exact: true })
        .first()
        .waitFor({ state: "visible" });
      expect(new URL(page.url()).searchParams.has("history")).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import > tm.import.nothing
  it(
    "HL-1636: says that nothing was imported when every row is skipped",
    async () => {
      const page = getE2ePage();
      const { slug, memory } = await signInWithMemory(page);
      await seedEntries(memory.id, [{ sourceText: "Save changes", targetText: "Enregistrer" }]);
      const before = await snapshotEntries(memory.id);

      const attempt = await importMemoryFile(
        page,
        slug,
        memory.id,
        csvFile("other-words.csv", [HEADER, "en-US,fr-FR,Save changes,Sauvegarder"]),
      );
      expect(attempt.counts).toMatchObject({ summary: { new: 0, updated: 0, skipped: 1 } });
      await outcome(page, messages.nothingTitle).waitFor({ state: "visible", ...UI_WAIT });
      await problem(page, uiText(tmImportReviewMessages.reasonSourceExists))
        .getByText(uiText(messages.fixSourceExists), { exact: true })
        .waitFor({ state: "visible" });
      const affected = uiText(tmImportAttemptDetailMessages.affectedEntries);
      expect(await report(page).getByText(affected, { exact: true }).count()).toBe(0);
      expect(await snapshotEntries(memory.id)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import > tm.import.refused
  it(
    "HL-1636: explains a file that could not be read, and imports the corrected file",
    async () => {
      const page = getE2ePage();
      const { slug, memory } = await signInWithMemory(page);
      const name = `campaign-${randomUUID().slice(0, 8)}.csv`;

      const failed = await startMemoryImport(
        page,
        slug,
        memory.id,
        csvFile(name, ["source_locale,target_locale,source_text,context", "en-US,fr-FR,Save,Menu"]),
      );
      await waitForMemoryImport(failed, ["failed"]);
      await outcome(page, messages.nothingTitle).waitFor({ state: "visible", ...UI_WAIT });
      await problem(page, uiText(messages.missingColumns))
        .getByText(uiText(messages.fixMissingColumns), { exact: true })
        .waitFor({ state: "visible" });
      const before = await snapshotEntries(memory.id);
      expect(before).toEqual({});

      const corrected = await importCorrectedFile(
        page,
        failed,
        csvFile(name, [HEADER, "en-US,fr-FR,Save,Enregistrer"]),
      );
      await previewMemoryImport(page, corrected);
      await confirmMemoryImport(page, memory.id, corrected, before);
      expect(await contentOf(memory.id)).toEqual(["Save → Enregistrer (pending)"]);
      expect((await readAttempt(failed)).status).toBe("failed");
    },
    TEST_TIMEOUT_MS,
  );
});
