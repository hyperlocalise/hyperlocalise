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

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossaryImportMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-import.messages";
import { glossaryInterchangeHistoryMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-interchange-history.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";

import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  countDownloads,
  downloadBackupButton,
  downloadExport,
  downloadWith,
  exportInApp,
  failGoSvcRequests,
  glossaryPath,
  historyRunCard,
  importConceptsButton,
  importCsvInApp,
  openInterchangeHistory,
  openReportFromHistory,
  parseGlossaryCsv,
  parseGlossaryTbx,
  previewFileInApp,
  readGlossaryConcepts,
  readInterchangeRuns,
  reloadReport,
  reportSummary,
  seedInterchangeRun,
  termsById,
  UI_WAIT,
  type InterchangeConcept,
} from "../helpers/glossary-interchange-fixture";
import {
  csvFile,
  localIds,
  readGlossary,
  seedGlossary,
  type GlossaryContent,
} from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const detailMessages = glossaryDetailPageContentMessages;
const messages = glossaryInterchangeHistoryMessages;
const importMessages = glossaryImportMessages;
const TEST_TIMEOUT_MS = 300_000;
/** The history retries a failed load three times, with back-off, before it shows the error. */
const HISTORY_ERROR_WAIT = { timeout: 60_000 };

/** The glossary before the replace, with a term found nowhere else. */
const PRE_REPLACE_TERM = "Prereplace zorblax";
const PRE_REPLACE: GlossaryContent = {
  [PRE_REPLACE_TERM]: { "en-US": PRE_REPLACE_TERM, "fr-FR": "Avant-remplacement zorblax" },
};

/** The replacement file's one concept, also with terms found nowhere else. */
const REPLACEMENT_TERM = "Postreplace quixel";
const REPLACEMENT_ROWS = [
  "conceptId,locale,term",
  `r1,en-US,${REPLACEMENT_TERM}`,
  "r1,fr-FR,Après-remplacement quixel",
];
const REPLACED: GlossaryContent = {
  [REPLACEMENT_TERM]: { "en-US": REPLACEMENT_TERM, "fr-FR": "Après-remplacement quixel" },
};

/** A row whose locale is not a language tag: the importer rejects it and names its concept. */
const BAD_CONCEPT_ID = "bad-row-concept";
const BAD_ROW = `${BAD_CONCEPT_ID},not a locale,inconnu`;

/** A backup is a TBX file, whatever the import was. */
function backupFilename(importFilename: string) {
  return `glossary-backup-${importFilename.replace(/\.csv$/, ".tbx")}`;
}

function uniqueFilename(prefix: string) {
  return `${prefix}-${randomUUID().slice(0, 8)}.csv`;
}

/**
 * Signs in as a new admin, seeds a glossary with the pre-replace term, and a second glossary in
 * the same workspace with runs of its own that must never show in the first one's history.
 */
async function seedGlossaries(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, { concepts: PRE_REPLACE });
  const [preReplaceConcept] = await readGlossaryConcepts(glossary.id);
  const other = await seedGlossary(organizationId, { concepts: REPLACED });
  const unrelatedImport = uniqueFilename("unrelated-import");
  const unrelatedRunIds = [
    await seedInterchangeRun(
      { organizationId, glossaryId: other.id },
      {
        operation: "import",
        format: "csv",
        mode: "replace",
        status: "completed",
        sourceFilename: unrelatedImport,
      },
    ),
    await seedInterchangeRun(
      { organizationId, glossaryId: other.id },
      {
        operation: "export",
        format: "csv",
        mode: "export",
        status: "failed",
        resultFilename: `glossary-${other.id}.csv`,
      },
    ),
  ];
  return {
    organizationSlug: identity.organizationSlug,
    glossaryId: glossary.id,
    preReplaceConceptId: preReplaceConcept!.conceptId,
    unrelatedImport,
    unrelatedRunIds,
  };
}

type Glossaries = Awaited<ReturnType<typeof seedGlossaries>>;

async function openGlossary(page: Page, glossaries: Glossaries) {
  await openPage(
    page,
    glossaryPath(glossaries.organizationSlug, glossaries.glossaryId),
    "page-glossary",
  );
}

/** Opens the history and returns the ids of the runs go-svc listed for it, without previews. */
async function openHistoryAndListRuns(page: Page, glossaries: Glossaries) {
  const listed = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname.endsWith(
        `/glossaries/${glossaries.glossaryId}/import-reports`,
      ) &&
      response.ok(),
    { timeout: 60_000 },
  );
  await openInterchangeHistory(page, glossaries.organizationSlug, glossaries.glossaryId);
  const body = (await (await listed).json()) as { runs: { id: string; mode: string }[] };
  return body.runs.filter((run) => run.mode !== "preview").map((run) => run.id);
}

/** Every term of the parsed concepts as `locale=term`. */
function allTerms(concepts: InterchangeConcept[]) {
  return Object.values(termsById(concepts)).flat();
}

describe("glossary import reports: HL-1397 reports, history and replace backups", () => {
  useE2eBrowser();

  // @journey term.import.report
  it(
    "HL-1397: starts with an empty history, lists only this glossary's runs and reopens a completed Replace all by filename",
    async () => {
      const page = getE2ePage();
      const glossaries = await seedGlossaries(page);
      const history = page.getByTestId("page-glossary-imports");

      expect(await openHistoryAndListRuns(page, glossaries)).toEqual([]);
      await history
        .getByText(uiText(messages.empty), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });

      const filename = uniqueFilename("replace");
      await openGlossary(page, glossaries);
      const { runId, run } = await importCsvInApp(
        page,
        detailMessages.importModeReplace,
        REPLACEMENT_ROWS,
        filename,
      );
      expect(run).toMatchObject({ status: "completed", mode: "replace", sourceFilename: filename });
      expect(await readGlossary(glossaries.glossaryId)).toEqual(REPLACED);

      // Only this glossary's run is listed, by its filename, as completed.
      const listed = await openHistoryAndListRuns(page, glossaries);
      expect(listed).toEqual([runId]);
      for (const unrelated of glossaries.unrelatedRunIds) expect(listed).not.toContain(unrelated);
      const runName = uiText(messages.importRunName, { filename });
      const card = historyRunCard(page, runName);
      await card
        .getByText(uiText(messages.completed), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(
        await history
          .getByText(uiText(messages.importRunName, { filename: glossaries.unrelatedImport }))
          .count(),
      ).toBe(0);

      expect(await openReportFromHistory(page, runName)).toBe(runId);
      const report = await reloadReport(page, runId);
      expect(report.report).toMatchObject({
        id: runId,
        glossaryId: glossaries.glossaryId,
        operation: "import",
        mode: "replace",
        status: "completed",
        sourceFilename: filename,
      });
      // The totals agree with the run and with what the glossary now holds.
      expect(report.report.counts).toEqual(run.counts);
      const stored = await readGlossaryConcepts(glossaries.glossaryId);
      expect(report.report.counts).toMatchObject({
        concepts: stored.length,
        terms: allTerms(stored).length,
        conceptsCreated: 1,
        termsCreated: 2,
      });
      expect(report.entries).toEqual([]);
      await page
        .getByTestId("page-glossary-import")
        .getByRole("heading", { name: runName })
        .waitFor({ state: "visible", ...UI_WAIT });
      await reportSummary(page, run).waitFor({ state: "visible", ...UI_WAIT });
      await downloadBackupButton(page).waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.replace
  it(
    "HL-1397: the replace backup holds the original term and not the replacement, and a later export holds the reverse",
    async () => {
      const page = getE2ePage();
      const glossaries = await seedGlossaries(page);
      const filename = uniqueFilename("replace-backup");

      await openGlossary(page, glossaries);
      const { run } = await importCsvInApp(
        page,
        detailMessages.importModeReplace,
        REPLACEMENT_ROWS,
        filename,
      );
      expect(run).toMatchObject({ status: "completed", mode: "replace" });
      expect(run.backupObjectKey).toContain(run.id);

      const backup = await downloadWith(page, downloadBackupButton(page));
      expect(backup.filename).toBe(backupFilename(filename));
      const backupContent = await parseGlossaryTbx(page, backup.body);
      expect(termsById(backupContent)).toEqual({
        [glossaries.preReplaceConceptId]: [
          "en-US=Prereplace zorblax",
          "fr-FR=Avant-remplacement zorblax",
        ],
      });
      expect(backup.body.toString("utf8")).not.toContain(REPLACEMENT_TERM);

      await openGlossary(page, glossaries);
      const exported = await exportInApp(page, "csv", "complete");
      const exportedContent = parseGlossaryCsv(exported.file.body);
      expect(allTerms(exportedContent).sort()).toEqual([
        "en-US=Postreplace quixel",
        "fr-FR=Après-remplacement quixel",
      ]);
      expect(exported.file.body.toString("utf8")).not.toContain(PRE_REPLACE_TERM);
      expect(exportedContent.map((concept) => concept.conceptId)).not.toContain(
        glossaries.preReplaceConceptId,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.export
  it(
    "HL-1397: after a history reload, the export report's download matches that run",
    async () => {
      const page = getE2ePage();
      const glossaries = await seedGlossaries(page);

      await openGlossary(page, glossaries);
      const exported = await exportInApp(page, "csv", "complete");
      const resultFilename = exported.run.resultFilename!;

      const listed = await openHistoryAndListRuns(page, glossaries);
      expect(listed).toEqual([exported.runId]);
      await page.reload({ waitUntil: "domcontentloaded" });
      const runName = uiText(messages.exportRunName, { filename: resultFilename });
      expect(await openReportFromHistory(page, runName)).toBe(exported.runId);
      await reportSummary(page, exported.run).waitFor({ state: "visible", ...UI_WAIT });

      // The download is signed for this run and its file is this glossary's content.
      const signed = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname.endsWith(`/import-reports/${exported.runId}/download`) &&
          response.ok(),
        UI_WAIT,
      );
      const file = await downloadExport(page);
      expect(((await (await signed).json()) as { filename?: string }).filename).toBe(
        resultFilename,
      );
      expect(file.filename).toBe(resultFilename);
      expect(termsById(parseGlossaryCsv(file.body))).toEqual(
        termsById(await readGlossaryConcepts(glossaries.glossaryId)),
      );
      expect(termsById(parseGlossaryCsv(file.body))).toEqual(
        termsById(parseGlossaryCsv(exported.file.body)),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.replace
  it(
    "HL-1397: a Replace all with an invalid row cannot be imported, names the offending input after a reload, and keeps the data; a Merge completes and skips the row",
    async () => {
      const page = getE2ePage();
      const glossaries = await seedGlossaries(page);
      const report = page.getByTestId("page-glossary-import");

      const replaceFile = uniqueFilename("replace-invalid");
      await openGlossary(page, glossaries);
      const { previewId } = await previewFileInApp(
        page,
        detailMessages.importModeReplace,
        csvFile(replaceFile, [...REPLACEMENT_ROWS, BAD_ROW]),
      );
      const blocked = await reloadReport(page, previewId);
      expect(blocked.report).toMatchObject({
        id: previewId,
        mode: "preview",
        status: "completed",
        preview: { replaceBlocked: true },
      });
      expect(blocked.entries).toContainEqual(
        expect.objectContaining({
          severity: "error",
          code: "invalid_locale",
          conceptId: BAD_CONCEPT_ID,
          field: "locale",
        }),
      );
      await report
        .getByText(uiText(importMessages.replaceBlocked), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      await report
        .getByText(uiText(importMessages.skipInvalidLocale), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await importConceptsButton(page).isDisabled()).toBe(true);
      expect(await readGlossary(glossaries.glossaryId)).toEqual(PRE_REPLACE);

      // The same file with Merge completes: the good rows land and the bad one is skipped.
      const mergeFile = uniqueFilename("merge-invalid");
      await openGlossary(page, glossaries);
      const merged = await importCsvInApp(
        page,
        detailMessages.importModeMerge,
        [...REPLACEMENT_ROWS, BAD_ROW],
        mergeFile,
      );
      expect(merged.run).toMatchObject({ status: "completed", mode: "merge", errorCode: null });
      expect(await readGlossary(glossaries.glossaryId)).toEqual({ ...PRE_REPLACE, ...REPLACED });
      const mergedReport = await reloadReport(page, merged.runId);
      expect(mergedReport.report.status).toBe("completed");
      expect(mergedReport.entries).toContainEqual(
        expect.objectContaining({ code: "invalid_locale", conceptId: BAD_CONCEPT_ID }),
      );
      await reportSummary(page, merged.run).waitFor({ state: "visible", ...UI_WAIT });

      // The history lists the import of the merge file, and only a preview of the other.
      const listed = await openHistoryAndListRuns(page, glossaries);
      expect(listed).toEqual([merged.runId]);
      await historyRunCard(page, uiText(messages.importRunName, { filename: mergeFile }))
        .getByText(uiText(messages.completed), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.report
  it(
    "HL-1397: retrying a failed history load and a failed backup download works and enqueues no new run",
    async () => {
      const page = getE2ePage();
      const glossaries = await seedGlossaries(page);
      const filename = uniqueFilename("replace-retry");

      await openGlossary(page, glossaries);
      const { runId, run } = await importCsvInApp(
        page,
        detailMessages.importModeReplace,
        REPLACEMENT_ROWS,
        filename,
      );
      expect(run).toMatchObject({ status: "completed", mode: "replace" });
      const runsBefore = await readInterchangeRuns(glossaries.glossaryId);

      // History: every load fails until the page shows its error, then Retry loads it.
      const historyFailure = await failGoSvcRequests(
        page,
        (url, request) =>
          request.method() === "GET" &&
          url.pathname.endsWith(`/glossaries/${glossaries.glossaryId}/import-reports`),
      );
      try {
        await openInterchangeHistory(page, glossaries.organizationSlug, glossaries.glossaryId);
        const history = page.getByTestId("page-glossary-imports");
        await history
          .getByText(uiText(messages.error), { exact: true })
          .waitFor({ state: "visible", ...HISTORY_ERROR_WAIT });
        expect(historyFailure.failed()).toBeGreaterThanOrEqual(1);
        historyFailure.stopFailing();
        await history
          .getByRole("button", { name: uiText(loadErrorMessages.retry), exact: true })
          .click();
        await historyRunCard(page, uiText(messages.importRunName, { filename }))
          .getByText(uiText(messages.completed), { exact: true })
          .waitFor({ state: "visible", ...UI_WAIT });
      } finally {
        await historyFailure.dispose();
      }
      expect(await readInterchangeRuns(glossaries.glossaryId)).toEqual(runsBefore);

      // Backup: the first download fails with a message and no file; the retry downloads it.
      expect(await openReportFromHistory(page, uiText(messages.importRunName, { filename }))).toBe(
        runId,
      );
      const downloadFailure = await failGoSvcRequests(
        page,
        (url, request) =>
          request.method() === "GET" && url.pathname.endsWith(`/import-reports/${runId}/backup`),
        { times: 1 },
      );
      const downloads = countDownloads(page);
      try {
        await downloadBackupButton(page).click({ timeout: UI_WAIT.timeout });
        await page
          .getByText(uiText(messages.downloadFailed), { exact: true })
          .first()
          .waitFor({ state: "visible", ...UI_WAIT });
        expect(downloadFailure.failed()).toBe(1);
        expect(downloads.count()).toBe(0);
        expect(new URL(page.url()).pathname).toMatch(new RegExp(`/imports/${runId}$`));

        const backup = await downloadWith(page, downloadBackupButton(page));
        expect(downloads.count()).toBe(1);
        expect(backup.filename).toBe(backupFilename(filename));
        expect(termsById(await parseGlossaryTbx(page, backup.body))).toEqual({
          [glossaries.preReplaceConceptId]: [
            "en-US=Prereplace zorblax",
            "fr-FR=Avant-remplacement zorblax",
          ],
        });
      } finally {
        downloads.stop();
        await downloadFailure.dispose();
      }
      expect(await readInterchangeRuns(glossaries.glossaryId)).toEqual(runsBefore);
    },
    TEST_TIMEOUT_MS,
  );
});
