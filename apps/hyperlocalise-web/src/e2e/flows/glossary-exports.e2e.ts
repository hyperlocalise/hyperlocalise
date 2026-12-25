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
import { glossaryImportMessages } from "@/packages/glossaries/exchanging-terms/glossary-import.messages";
import { glossaryConceptEditorMessages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import { exportGlossaryDialogMessages } from "@/packages/glossaries/exchanging-terms/export-glossary-dialog.messages";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";

import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  chooseExport,
  countDownloads,
  downloadExport,
  exportInApp,
  exportScopeButton,
  exportStartButton,
  failGoSvcRequests,
  fixtureTermSets,
  GLOSSARY_FORMATS,
  glossaryMimeType,
  glossaryPath,
  importFileInApp,
  openExportDialog,
  parseGlossaryFile,
  readGlossaryConcepts,
  readInterchangeRuns,
  reloadReport,
  searchConcepts,
  snapshotGlossary,
  termSets,
  termsById,
  UI_WAIT,
  waitForInterchangeRun,
  type GlossaryFormat,
  type InterchangeConcept,
} from "../helpers/glossary-interchange-fixture";
import {
  localIds,
  readGlossary,
  seedGlossary,
  waitForPathId,
  type GlossaryContent,
} from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const messages = glossaryDetailPageContentMessages;
const TEST_TIMEOUT_MS = 480_000;

/** A concept with French accents, commas and quotes, which CSV must quote and escape. */
const SAVE_DRAFT = 'Save, "draft" copy';
/** A concept with a unique searchable term and a second target locale in a non-Latin script. */
const UNIQUE = "Quokkazephyr checkout";
const UNIQUE_SEARCH = "quokkazephyr";

const FIXTURE: GlossaryContent = {
  [SAVE_DRAFT]: { "en-US": SAVE_DRAFT, "fr-FR": 'Enregistrer, « brouillon » et "copie" déjà' },
  [UNIQUE]: {
    "en-US": UNIQUE,
    "fr-FR": "Paiement quokkazéphyr, à l'œil",
    "ja-JP": "クオッカゼファー決済",
  },
};

const LOCALE_COVERAGE = ["fr-FR", "ja-JP"];

/** Signs in as a new admin and seeds the fixture glossary. */
async function seedFixtureGlossary(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, {
    concepts: FIXTURE,
    localeCoverage: LOCALE_COVERAGE,
  });
  expect(await readGlossary(glossary.id)).toEqual(FIXTURE);
  const concepts = await readGlossaryConcepts(glossary.id);
  const idOf = (primaryTerm: string) =>
    concepts.find((concept) => concept.primaryTerm === primaryTerm)!.conceptId;
  return {
    organizationId,
    organizationSlug: identity.organizationSlug,
    glossaryId: glossary.id,
    concepts,
    uniqueId: idOf(UNIQUE),
    saveDraftId: idOf(SAVE_DRAFT),
  };
}

type FixtureGlossary = Awaited<ReturnType<typeof seedFixtureGlossary>>;

async function openGlossary(page: Page, glossary: FixtureGlossary) {
  await openPage(
    page,
    glossaryPath(glossary.organizationSlug, glossary.glossaryId),
    "page-glossary",
  );
}

/** Opens the glossary and searches it until only the unique concept is listed. */
async function openFilteredGlossary(page: Page, glossary: FixtureGlossary) {
  await openGlossary(page, glossary);
  const list = page.getByTestId("page-glossary");
  await list
    .getByText(SAVE_DRAFT, { exact: true })
    .first()
    .waitFor({ state: "visible", ...UI_WAIT });
  await searchConcepts(page, UNIQUE_SEARCH);
  await list
    .getByText(SAVE_DRAFT, { exact: true })
    .first()
    .waitFor({ state: "hidden", ...UI_WAIT });
  await list
    .getByText(UNIQUE, { exact: true })
    .first()
    .waitFor({ state: "visible", ...UI_WAIT });
}

/**
 * Checks a downloaded file against the glossary: the same concepts, locales and terms, in any
 * order. CSV and XLSX also carry each concept's primary term; TBX-Basic has no field for it.
 */
function expectSameContent(
  format: GlossaryFormat,
  parsed: InterchangeConcept[],
  expected: InterchangeConcept[],
) {
  expect(termsById(parsed)).toEqual(termsById(expected));
  if (format !== "tbx") {
    const primaryTerms = (concepts: InterchangeConcept[]) =>
      Object.fromEntries(concepts.map((concept) => [concept.conceptId, concept.primaryTerm]));
    expect(primaryTerms(parsed)).toEqual(primaryTerms(expected));
  }
}

/** Checks an export run and its file belong to this glossary, and the report has no diagnostics. */
async function expectExportOf(
  page: Page,
  glossary: FixtureGlossary,
  format: GlossaryFormat,
  exported: Awaited<ReturnType<typeof exportInApp>>,
) {
  expect(exported.run.glossaryId).toBe(glossary.glossaryId);
  expect(exported.file.filename).toBe(`glossary-${glossary.glossaryId}.${format}`);
  expect(exported.run.resultFilename).toBe(exported.file.filename);
  // The async export writes every field its format supports, so it reports no warnings.
  const report = await reloadReport(page, exported.runId);
  expect(report.report).toMatchObject({ id: exported.runId, operation: "export", format });
  expect(report.entries).toEqual([]);
}

describe("glossary exports: HL-1396 complete and filtered CSV, XLSX and TBX", () => {
  useE2eBrowser();

  // @journey term.export
  it(
    "HL-1396: downloads the complete glossary in CSV, XLSX and TBX with every concept, locale and term",
    async () => {
      const page = getE2ePage();
      const glossary = await seedFixtureGlossary(page);
      const before = await snapshotGlossary(glossary.glossaryId);

      for (const format of GLOSSARY_FORMATS) {
        await openGlossary(page, glossary);
        const exported = await exportInApp(page, format, "complete");
        expect(exported.run.counts).toMatchObject({ concepts: 2, terms: 5 });
        const parsed = await parseGlossaryFile(page, format, exported.file.body);
        expectSameContent(format, parsed, glossary.concepts);
        expect(termSets(parsed)).toEqual(fixtureTermSets(FIXTURE));
        await expectExportOf(page, glossary, format, exported);
      }

      expect(await snapshotGlossary(glossary.glossaryId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.export.filter
  it(
    "HL-1396: exports only the searched concept with Current filters, and both with Complete glossary while filters are on",
    async () => {
      const page = getE2ePage();
      const glossary = await seedFixtureGlossary(page);
      const before = await snapshotGlossary(glossary.glossaryId);
      const uniqueOnly = glossary.concepts.filter(
        (concept) => concept.conceptId === glossary.uniqueId,
      );

      for (const format of GLOSSARY_FORMATS) {
        await openFilteredGlossary(page, glossary);
        const filtered = await exportInApp(page, format, "filtered");
        const filteredContent = await parseGlossaryFile(page, format, filtered.file.body);
        expectSameContent(format, filteredContent, uniqueOnly);
        expect(filteredContent.map((concept) => concept.conceptId)).not.toContain(
          glossary.saveDraftId,
        );
        expect(filtered.run.counts).toMatchObject({ concepts: 1, terms: 3 });
        await expectExportOf(page, glossary, format, filtered);

        await openFilteredGlossary(page, glossary);
        const complete = await exportInApp(page, format, "complete");
        expectSameContent(
          format,
          await parseGlossaryFile(page, format, complete.file.body),
          glossary.concepts,
        );
        expect(complete.run.counts).toMatchObject({ concepts: 2, terms: 5 });
        await expectExportOf(page, glossary, format, complete);
      }

      expect(await snapshotGlossary(glossary.glossaryId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.export
  it(
    "HL-1396: imports each complete export into a fresh glossary with the same text and locales",
    async () => {
      const page = getE2ePage();
      const glossary = await seedFixtureGlossary(page);
      const before = await snapshotGlossary(glossary.glossaryId);

      for (const format of GLOSSARY_FORMATS) {
        await openGlossary(page, glossary);
        const { file } = await exportInApp(page, format, "complete");

        const fresh = await seedGlossary(glossary.organizationId, {
          localeCoverage: LOCALE_COVERAGE,
        });
        await openPage(page, glossaryPath(glossary.organizationSlug, fresh.id), "page-glossary");
        const { run } = await importFileInApp(page, glossaryImportMessages.importModeCreate, {
          name: file.filename,
          mimeType: glossaryMimeType(format),
          buffer: file.body,
        });
        expect(run).toMatchObject({ status: "completed", mode: "create", format });
        expect(run.counts).toMatchObject({ conceptsCreated: 2, termsCreated: 5 });

        // New concepts and terms, with the same text in the same locales.
        const imported = await readGlossaryConcepts(fresh.id);
        expect(termSets(imported)).toEqual(fixtureTermSets(FIXTURE));
        const sourceIds = glossary.concepts.map((concept) => concept.conceptId);
        expect(imported.filter((concept) => sourceIds.includes(concept.conceptId))).toEqual([]);
        if (format !== "tbx") {
          // CSV and XLSX carry the primary term; TBX-Basic has no field for it.
          expect(await readGlossary(fresh.id)).toEqual(FIXTURE);
        }
      }

      expect(await snapshotGlossary(glossary.glossaryId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.export
  it(
    "HL-1396: disables Current filters when no search or filter is on",
    async () => {
      const page = getE2ePage();
      const glossary = await seedFixtureGlossary(page);
      await openGlossary(page, glossary);

      const dialog = await openExportDialog(page);
      expect(await exportScopeButton(dialog, "filtered").isDisabled()).toBe(true);
      expect(await exportScopeButton(dialog, "complete").isEnabled()).toBe(true);
      await dialog
        .getByText(uiText(exportGlossaryDialogMessages.exportFilteredHint), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });

      await dialog
        .getByRole("button", {
          name: uiText(glossaryConceptEditorMessages.cancelEdit),
          exact: true,
        })
        .click();
      await dialog.waitFor({ state: "hidden", ...UI_WAIT });
      expect(await readInterchangeRuns(glossary.glossaryId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.export.failed
  it(
    "HL-1396: shows an error and downloads nothing when an export request fails once, then the retry downloads this glossary",
    async () => {
      const page = getE2ePage();
      const glossary = await seedFixtureGlossary(page);
      const before = await snapshotGlossary(glossary.glossaryId);
      await openGlossary(page, glossary);

      const failureMessage = "E2E: the export request failed";
      const failure = await failGoSvcRequests(
        page,
        (url, request) =>
          request.method() === "POST" &&
          url.pathname.endsWith(`/glossaries/${glossary.glossaryId}/export`),
        { times: 1, message: failureMessage },
      );
      const downloads = countDownloads(page);
      try {
        const dialog = await openExportDialog(page);
        await chooseExport(dialog, "csv", "complete");
        await exportStartButton(dialog).click();

        // The error shows, the dialog stays open on the glossary, and no run or file exists.
        await page
          .getByText(failureMessage, { exact: true })
          .first()
          .waitFor({ state: "visible", ...UI_WAIT });
        expect(failure.failed()).toBe(1);
        expect(await dialog.isVisible()).toBe(true);
        expect(new URL(page.url()).pathname).toMatch(/\/glossaries\/[^/]+$/);
        expect(await readInterchangeRuns(glossary.glossaryId)).toEqual([]);
        expect(downloads.count()).toBe(0);

        // Retry from the same dialog.
        await exportStartButton(dialog).click();
        const runId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/[^/]+$/);
        const run = await waitForInterchangeRun(runId);
        expect(run).toMatchObject({
          glossaryId: glossary.glossaryId,
          operation: "export",
          status: "completed",
          format: "csv",
        });
        const file = await downloadExport(page);
        expect(downloads.count()).toBe(1);
        expect(file.filename).toBe(`glossary-${glossary.glossaryId}.csv`);
        expectSameContent(
          "csv",
          await parseGlossaryFile(page, "csv", file.body),
          glossary.concepts,
        );

        // The failed request made no run: there is exactly the one from the retry.
        const runs = await readInterchangeRuns(glossary.glossaryId);
        expect(runs.map((row) => row.id)).toEqual([runId]);
      } finally {
        downloads.stop();
        await failure.dispose();
      }

      expect(await snapshotGlossary(glossary.glossaryId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
