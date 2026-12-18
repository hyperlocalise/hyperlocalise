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
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  glossaryMimeType,
  glossaryPath,
  importCsvInApp,
  importFileInApp,
  openImportDialog,
  readInterchangeRuns,
  readTermIds,
  reloadReport,
  reportSummary,
  snapshotGlossary,
  UI_WAIT,
} from "../helpers/glossary-interchange-fixture";
import {
  chooseMenuItem,
  csvFile,
  localIds,
  readGlossary,
  seedGlossary,
  waitForGlossaryImport,
  waitForPathId,
  type GlossaryContent,
} from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const messages = glossaryDetailPageContentMessages;
const TEST_TIMEOUT_MS = 240_000;

/** What the glossary holds before each import. */
const EXISTING: GlossaryContent = {
  workspace: { "en-US": "workspace", "fr-FR": "zone de travail" },
  project: { "en-US": "project", "fr-FR": "projet" },
};

/** A file with a new translation for "workspace", a new concept, and no "project". */
const FILE_ROWS = [
  "conceptId,locale,term",
  "c1,en-US,workspace",
  "c1,fr-FR,espace de travail",
  "c2,en-US,sign in",
  "c2,fr-FR,se connecter",
];

/** A term whose locale is not a language tag: the importer rejects its row. */
const BAD_ROW = "c3,not a locale,inconnu";

const SIGN_IN = { "en-US": "sign in", "fr-FR": "se connecter" };

/** A new glossary with these concepts, `EXISTING` by default, open on its page. */
async function openSeededGlossary(page: Page, concepts: GlossaryContent = EXISTING) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, { concepts });
  await openPage(
    page,
    organizationPath(identity.organizationSlug, `/glossaries/${glossary.id}`),
    "page-glossary",
  );
  return { ...glossary, organizationSlug: identity.organizationSlug };
}

/**
 * Imports a CSV with this mode from the glossary page, and waits for the import to end. Returns
 * the run.
 */
async function importInApp(page: Page, mode: MessageDescriptor, rows: readonly string[]) {
  await dismissUpdateAnnouncer(page, 1_000);
  await chooseMenuItem(
    page,
    page.getByRole("button", { name: uiText(messages.moreActions) }),
    uiText(messages.importGlossary),
  );
  const dialog = page.getByRole("dialog", { name: uiText(messages.importGlossary) });
  await dialog.waitFor({ state: "visible" });
  // Each choice's name also holds its description, so match the start of it.
  await dialog.getByRole("radio", { name: new RegExp(`^${escapeRegExp(uiText(mode))}`) }).check();
  // Choosing the file starts the import.
  await dialog
    .getByLabel(uiText(messages.selectGlossaryFile), { exact: true })
    .and(page.locator('input[type="file"]'))
    .setInputFiles(csvFile("terms.csv", rows));
  const runId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/[^/]+$/);
  await page.getByTestId("page-glossary-import").waitFor({ state: "visible", timeout: 30_000 });
  return { runId, run: await waitForGlossaryImport(runId) };
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("glossary imports in the app", () => {
  useE2eBrowser();

  it(
    "adds only new concepts with Add new only, and leaves existing ones as they are",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeCreate, FILE_ROWS);

      expect(run).toMatchObject({ status: "completed", mode: "create" });
      expect(await readGlossary(glossary.id)).toEqual({ ...EXISTING, "sign in": SIGN_IN });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "adds new concepts and missing terms with Merge, and keeps the terms already there",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeMerge, FILE_ROWS);

      expect(run).toMatchObject({ status: "completed", mode: "merge" });
      expect(await readGlossary(glossary.id)).toEqual({
        workspace: {
          "en-US": "workspace",
          "fr-FR": "zone de travail",
          "fr-FR#2": "espace de travail",
        },
        project: EXISTING.project,
        "sign in": SIGN_IN,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "deletes every concept and imports the file with Replace all",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeReplace, FILE_ROWS);

      expect(run).toMatchObject({ status: "completed", mode: "replace" });
      expect(await readGlossary(glossary.id)).toEqual({
        workspace: { "en-US": "workspace", "fr-FR": "espace de travail" },
        "sign in": SIGN_IN,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "changes nothing when a Replace all file has one bad row, and says why",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeReplace, [...FILE_ROWS, BAD_ROW]);

      expect(run).toMatchObject({
        status: "failed",
        mode: "replace",
        errorCode: "replace_requires_valid_input",
      });
      expect(await readGlossary(glossary.id)).toEqual(EXISTING);
      // The report shows go-svc's reason, which has no message in the app to import.
      await page.reload({ waitUntil: "domcontentloaded" });
      await page
        .getByTestId("page-glossary-import")
        .getByText(run.errorMessage!, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps the good rows and skips the bad one when a Merge file has one bad row",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeMerge, [...FILE_ROWS, BAD_ROW]);

      expect(run).toMatchObject({ status: "completed", mode: "merge" });
      const content = await readGlossary(glossary.id);
      expect(content).toMatchObject({ project: EXISTING.project, "sign in": SIGN_IN });
      expect(Object.values(content).flatMap(Object.values)).not.toContain("inconnu");
    },
    TEST_TIMEOUT_MS,
  );
});

/** HL-1395: what the glossary holds before each Update existing import. */
const CART_AND_ACCOUNT: GlossaryContent = {
  cart: { "en-US": "cart", "fr-FR": "panier" },
  account: { "en-US": "account", "fr-FR": "compte" },
};

const CORRECTED_CART = "panier d'achat";

/** The glossary after the Update existing file: cart corrected, account as it was, no checkout. */
const UPDATED: GlossaryContent = {
  cart: { "en-US": "cart", "fr-FR": CORRECTED_CART },
  account: CART_AND_ACCOUNT.account,
};

/**
 * A file as an export of the glossary gives it, edited: it names cart and its terms by id with a
 * corrected French term, and adds a checkout concept the glossary does not have.
 */
async function updateRows(glossaryId: string) {
  const { cart } = await readTermIds(glossaryId);
  return [
    "conceptId,termId,locale,term",
    `${cart!.conceptId},${cart!.terms["en-US"]},en-US,cart`,
    `${cart!.conceptId},${cart!.terms["fr-FR"]},fr-FR,${CORRECTED_CART}`,
    "new-checkout,,en-US,checkout",
    "new-checkout,,fr-FR,paiement",
  ];
}

/** What an Update existing import of `updateRows` counts: one concept and two terms updated. */
const UPDATE_COUNTS = {
  concepts: 2,
  terms: 4,
  conceptsCreated: 0,
  conceptsUpdated: 1,
  termsCreated: 0,
  termsUpdated: 2,
  created: 0,
  updated: 2,
};

/** The rows of one concept in a snapshot, with its terms. */
function conceptRows(snapshot: Awaited<ReturnType<typeof snapshotGlossary>>, primaryTerm: string) {
  const concept = snapshot.concepts.find((row) => row.primaryTerm === primaryTerm);
  return {
    concept,
    terms: snapshot.terms.filter((term) => term.conceptId === concept?.id),
  };
}

/** Counts the requests that upload an import file and start its import. */
function recordImportRequests(page: Page) {
  const counts = { uploads: 0, starts: 0 };
  const onRequest = (request: { method(): string; url(): string }) => {
    if (request.method() !== "POST") return;
    const { pathname } = new URL(request.url());
    if (pathname.endsWith("/concepts/import/uploads")) counts.uploads += 1;
    else if (pathname.endsWith("/concepts/import")) counts.starts += 1;
  };
  page.on("request", onRequest);
  return { counts, stop: () => page.off("request", onRequest) };
}

describe("glossary imports: HL-1395 Update existing and safe retries", () => {
  useE2eBrowser();

  it(
    "HL-1395: corrects a matching concept with Update existing, keeps the others and adds nothing new",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const before = await snapshotGlossary(glossary.id);

      const { runId, run } = await importCsvInApp(
        page,
        messages.importModeUpdate,
        await updateRows(glossary.id),
        "update-existing.csv",
      );

      expect(run).toMatchObject({ status: "completed", mode: "update", operation: "import" });
      expect(run.counts).toMatchObject(UPDATE_COUNTS);
      expect(await readGlossary(glossary.id)).toEqual(UPDATED);

      // The report's totals match the stored rows: the same concepts and terms, two terms changed.
      const after = await snapshotGlossary(glossary.id);
      expect(after.concepts.map((row) => row.id)).toEqual(before.concepts.map((row) => row.id));
      expect(after.terms.map((row) => row.id)).toEqual(before.terms.map((row) => row.id));
      const changedTerms = after.terms.filter(
        (row, index) => row.updatedAt.getTime() !== before.terms[index]!.updatedAt.getTime(),
      );
      expect(changedTerms).toHaveLength(run.counts.termsUpdated!);
      expect(conceptRows(after, "account")).toEqual(conceptRows(before, "account"));

      // After a reload the report is final and shows go-svc's totals for the run.
      const report = await reloadReport(page, runId);
      expect(report.report).toMatchObject({ id: runId, mode: "update", status: "completed" });
      expect(report.report.counts).toEqual(run.counts);
      await reportSummary(page, run).waitFor({ state: "visible", ...UI_WAIT });

      // The glossary page shows the correction, and neither the old term nor checkout.
      await openPage(page, glossaryPath(glossary.organizationSlug, glossary.id), "page-glossary");
      const glossaryPage = page.getByTestId("page-glossary");
      await glossaryPage
        .getByText(CORRECTED_CART, { exact: true })
        .first()
        .waitFor({ state: "visible", ...UI_WAIT });
      await waitForSettledPage(page);
      expect(await glossaryPage.getByText("panier", { exact: true }).count()).toBe(0);
      expect(await glossaryPage.getByText("checkout", { exact: true }).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "HL-1395: reimporting the same Update existing file keeps concept and term counts and adds no duplicate terms",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const rows = await updateRows(glossary.id);

      const first = await importCsvInApp(page, messages.importModeUpdate, rows, "update-once.csv");
      expect(first.run).toMatchObject({ status: "completed", mode: "update" });
      const afterFirst = await snapshotGlossary(glossary.id);

      await openPage(page, glossaryPath(glossary.organizationSlug, glossary.id), "page-glossary");
      const second = await importCsvInApp(page, messages.importModeUpdate, rows, "update-once.csv");
      expect(second.runId).not.toBe(first.runId);
      expect(second.run).toMatchObject({ status: "completed", mode: "update" });
      expect(second.run.counts).toEqual(first.run.counts);
      expect(second.run.counts).toMatchObject(UPDATE_COUNTS);

      const afterSecond = await snapshotGlossary(glossary.id);
      expect(afterSecond.concepts.map((row) => row.id)).toEqual(
        afterFirst.concepts.map((row) => row.id),
      );
      expect(afterSecond.terms.map((row) => row.id)).toEqual(afterFirst.terms.map((row) => row.id));
      // No locale holds two terms of one concept: `readGlossary` would list a `fr-FR#2`.
      expect(await readGlossary(glossary.id)).toEqual(UPDATED);

      const runs = await readInterchangeRuns(glossary.id);
      expect(runs.map((run) => [run.id, run.status])).toEqual([
        [first.runId, "completed"],
        [second.runId, "completed"],
      ]);
      const report = await reloadReport(page, second.runId);
      expect(report.report.counts).toEqual(second.run.counts);
      await reportSummary(page, second.run).waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "HL-1395: refuses an unreadable file with a reason on its report, and changes nothing",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const before = await snapshotGlossary(glossary.id);

      const { runId, run } = await importFileInApp(page, messages.importModeUpdate, {
        name: "unreadable.xlsx",
        mimeType: glossaryMimeType("xlsx"),
        buffer: Buffer.from("This is plain text, not a spreadsheet."),
      });

      expect(run).toMatchObject({
        status: "failed",
        mode: "update",
        format: "xlsx",
        errorCode: "glossary_interchange_failed",
      });
      expect(run.errorMessage?.trim()).toBeTruthy();
      expect(await snapshotGlossary(glossary.id)).toEqual(before);

      // The report shows go-svc's reason, which has no message in the app to import.
      const report = await reloadReport(page, runId);
      expect(report.report).toMatchObject({ status: "failed", errorMessage: run.errorMessage });
      await reportSummary(page, run).waitFor({ state: "visible", ...UI_WAIT });
      await page
        .getByTestId("page-glossary-import")
        .getByText(run.errorMessage!, { exact: true })
        .first()
        .waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "HL-1395: refuses a file missing the required columns, names them on its report, and changes nothing",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const before = await snapshotGlossary(glossary.id);

      const { runId, run } = await importCsvInApp(
        page,
        messages.importModeUpdate,
        ["source,target", `cart,${CORRECTED_CART}`],
        "missing-columns.csv",
      );

      expect(run).toMatchObject({
        status: "failed",
        mode: "update",
        errorCode: "glossary_interchange_failed",
      });
      // The worker names the row and the columns it could not find.
      expect(run.errorMessage).toMatch(/Row 1 .*conceptId, locale, or term/);
      expect(await snapshotGlossary(glossary.id)).toEqual(before);

      const report = await reloadReport(page, runId);
      expect(report.report).toMatchObject({ status: "failed", errorMessage: run.errorMessage });
      await reportSummary(page, run).waitFor({ state: "visible", ...UI_WAIT });
      await page
        .getByTestId("page-glossary-import")
        .getByText(run.errorMessage!, { exact: true })
        .first()
        .waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "HL-1395: starts no run when the import is cancelled, then exactly one for the next file",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const requests = recordImportRequests(page);
      try {
        const dialog = await openImportDialog(page);
        await dialog
          .getByRole("radio", {
            name: new RegExp(`^${escapeRegExp(uiText(messages.importModeUpdate))}`),
          })
          .check();
        await dialog
          .getByRole("button", { name: uiText(messages.cancelEdit), exact: true })
          .click();
        await dialog.waitFor({ state: "hidden", ...UI_WAIT });
        await waitForSettledPage(page);
        expect(requests.counts).toEqual({ uploads: 0, starts: 0 });
        expect(await readInterchangeRuns(glossary.id)).toEqual([]);
        expect(await readGlossary(glossary.id)).toEqual(CART_AND_ACCOUNT);

        // In the same session, the corrected file makes one run, and it completes.
        const { runId, run } = await importCsvInApp(
          page,
          messages.importModeUpdate,
          await updateRows(glossary.id),
          "corrected.csv",
        );
        expect(run).toMatchObject({ status: "completed", mode: "update" });
        expect(requests.counts).toEqual({ uploads: 1, starts: 1 });
        const runs = await readInterchangeRuns(glossary.id);
        expect(runs.map((row) => [row.id, row.status, row.sourceFilename])).toEqual([
          [runId, "completed", "corrected.csv"],
        ]);
        expect(await readGlossary(glossary.id)).toEqual(UPDATED);
      } finally {
        requests.stop();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
