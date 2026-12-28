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
import { describe, expect, it } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossaryImportMessages } from "@/packages/glossaries/exchanging-terms/glossary-import.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  escapeRegExp,
  glossaryMimeType,
  glossaryPath,
  importCsvInApp,
  importConceptsButton,
  importFileInput,
  openImportPage,
  previewFileInApp,
  previewImportButton,
  readInterchangeRuns,
  readTermIds,
  reloadReport,
  reportSummary,
  snapshotGlossary,
  UI_WAIT,
  waitForInterchangeRun,
} from "../helpers/glossary-interchange-fixture";
import {
  csvFile,
  localIds,
  readGlossary,
  seedGlossary,
  waitForPathId,
  type GlossaryContent,
} from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const messages = glossaryDetailPageContentMessages;
const importMessages = glossaryImportMessages;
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

describe("glossary imports in the app", () => {
  useE2eBrowser();

  // @journey term.import.add
  it(
    "adds only new concepts with Add new only, and leaves existing ones as they are",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importCsvInApp(
        page,
        glossaryImportMessages.importModeCreate,
        FILE_ROWS,
      );

      expect(run).toMatchObject({ status: "completed", mode: "create" });
      expect(await readGlossary(glossary.id)).toEqual({ ...EXISTING, "sign in": SIGN_IN });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.merge
  it(
    "adds new concepts and missing terms with Merge, and keeps the terms already there",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importCsvInApp(page, glossaryImportMessages.importModeMerge, FILE_ROWS);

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

  // @journey term.import.replace
  it(
    "deletes every concept and imports the file with Replace all",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importCsvInApp(
        page,
        glossaryImportMessages.importModeReplace,
        FILE_ROWS,
      );

      expect(run).toMatchObject({ status: "completed", mode: "replace" });
      expect(await readGlossary(glossary.id)).toEqual({
        workspace: { "en-US": "workspace", "fr-FR": "espace de travail" },
        "sign in": SIGN_IN,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.replace
  it(
    "does not import a Replace all file that has one bad row, and says why",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { preview } = await previewFileInApp(
        page,
        glossaryImportMessages.importModeReplace,
        csvFile("terms.csv", [...FILE_ROWS, BAD_ROW]),
      );

      expect(preview).toMatchObject({ status: "completed", mode: "preview" });
      await page
        .getByText(uiText(importMessages.replaceBlocked), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await importConceptsButton(page).isDisabled()).toBe(true);
      expect(await readGlossary(glossary.id)).toEqual(EXISTING);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.merge
  it(
    "keeps the good rows and skips the bad one when a Merge file has one bad row",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importCsvInApp(page, glossaryImportMessages.importModeMerge, [
        ...FILE_ROWS,
        BAD_ROW,
      ]);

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

  // @journey term.import.update
  it(
    "HL-1395: corrects a matching concept with Update existing, keeps the others and adds nothing new",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const before = await snapshotGlossary(glossary.id);

      const { runId, run } = await importCsvInApp(
        page,
        glossaryImportMessages.importModeUpdate,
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

  // @journey term.import.update
  it(
    "HL-1395: the same Update existing file again has nothing to import",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const rows = await updateRows(glossary.id);

      const first = await importCsvInApp(
        page,
        glossaryImportMessages.importModeUpdate,
        rows,
        "update-once.csv",
      );
      expect(first.run).toMatchObject({ status: "completed", mode: "update" });
      const afterFirst = await snapshotGlossary(glossary.id);

      await openPage(page, glossaryPath(glossary.organizationSlug, glossary.id), "page-glossary");
      const { preview } = await previewFileInApp(
        page,
        glossaryImportMessages.importModeUpdate,
        csvFile("update-once.csv", rows),
      );
      expect(preview).toMatchObject({ status: "completed", mode: "preview" });
      // Cart is as the file has it, and Update existing does not add checkout.
      expect(preview.counts).toMatchObject({ new: 0, updated: 0, unchanged: 1, skipped: 1 });
      await page
        .getByText(uiText(importMessages.changesEmpty), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await importConceptsButton(page).isDisabled()).toBe(true);

      expect(await snapshotGlossary(glossary.id)).toEqual(afterFirst);
      // No locale holds two terms of one concept: `readGlossary` would list a `fr-FR#2`.
      expect(await readGlossary(glossary.id)).toEqual(UPDATED);
      const runs = await readInterchangeRuns(glossary.id);
      expect(
        runs.filter((run) => run.mode !== "preview").map((run) => [run.id, run.status]),
      ).toEqual([[first.runId, "completed"]]);
      // The check has its own page, so go back to the first import's.
      await openPage(
        page,
        `${glossaryPath(glossary.organizationSlug, glossary.id)}/imports/${first.runId}`,
        "page-glossary-import",
      );
      const report = await reloadReport(page, first.runId);
      expect(report.report.counts).toEqual(first.run.counts);
      await reportSummary(page, first.run).waitFor({ state: "visible", ...UI_WAIT });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.refused
  it(
    "HL-1395: refuses an unreadable file with a reason, and changes nothing",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const before = await snapshotGlossary(glossary.id);

      const importPage = await openImportPage(page);
      await importFileInput(importPage).setInputFiles({
        name: "unreadable.xlsx",
        mimeType: glossaryMimeType("xlsx"),
        buffer: Buffer.from("This is plain text, not a spreadsheet."),
      });

      // go-svc gives the reason, which has no message in the app to import.
      const alert = importPage.getByRole("alert");
      await alert.waitFor({ state: "visible", ...UI_WAIT });
      expect((await alert.innerText()).trim()).toBeTruthy();
      expect(await previewImportButton(importPage).isDisabled()).toBe(true);
      expect(await snapshotGlossary(glossary.id)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import
  it(
    "HL-1300: matches unknown columns by hand, previews without changing anything, then imports",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const before = await snapshotGlossary(glossary.id);

      const importPage = await openImportPage(page);
      await importFileInput(importPage).setInputFiles(
        csvFile("columns.csv", ["source,target", "cart,chariot", "checkout,paiement"]),
      );
      // Neither column names a language, so the source language is missing.
      await importPage.getByRole("alert").waitFor({ state: "visible", ...UI_WAIT });
      expect(await previewImportButton(importPage).isDisabled()).toBe(true);
      for (const [column, locale] of [
        ["source", "en-US"],
        ["target", "fr-FR"],
      ] as const) {
        await importPage
          .getByRole("button", {
            name: uiText(importMessages.targetPickerLabel, {
              column,
              target: uiText(importMessages.noExactMatch),
            }),
            exact: true,
          })
          .click();
        const search = page.getByPlaceholder(uiText(importMessages.targetSearch));
        await search.fill(locale);
        await page.getByRole("option", { name: new RegExp(locale) }).click();
        // The next column's list has the same search box.
        await search.waitFor({ state: "detached", ...UI_WAIT });
      }
      await previewImportButton(importPage).click(UI_WAIT);
      const previewId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/(?!new$)[^/]+$/);
      const preview = await waitForInterchangeRun(previewId);
      expect(preview.counts).toMatchObject({ new: 1, updated: 1, unchanged: 0, skipped: 0 });
      expect(await snapshotGlossary(glossary.id)).toEqual(before);

      await importConceptsButton(page).click(UI_WAIT);
      const runId = await waitForPathId(
        page,
        new RegExp(`/glossaries/[^/]+/imports/(?!${previewId}$)[^/]+$`),
      );
      expect(await waitForInterchangeRun(runId)).toMatchObject({
        status: "completed",
        mode: "merge",
      });
      expect(await readGlossary(glossary.id)).toEqual({
        cart: { "en-US": "cart", "fr-FR": "panier", "fr-FR#2": "chariot" },
        account: CART_AND_ACCOUNT.account,
        checkout: { "en-US": "checkout", "fr-FR": "paiement" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.refused
  it(
    "HL-1395: starts no run when the import is cancelled, then exactly one for the next file",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page, CART_AND_ACCOUNT);
      const requests = recordImportRequests(page);
      try {
        const importPage = await openImportPage(page);
        await importPage
          .getByRole("radio", {
            name: new RegExp(`^${escapeRegExp(uiText(glossaryImportMessages.importModeUpdate))}`),
          })
          .check();
        await openPage(page, glossaryPath(glossary.organizationSlug, glossary.id), "page-glossary");
        await waitForSettledPage(page);
        expect(requests.counts).toEqual({ uploads: 0, starts: 0 });
        expect(await readInterchangeRuns(glossary.id)).toEqual([]);
        expect(await readGlossary(glossary.id)).toEqual(CART_AND_ACCOUNT);

        // In the same session, the corrected file makes one run, and it completes.
        const { runId, run } = await importCsvInApp(
          page,
          glossaryImportMessages.importModeUpdate,
          await updateRows(glossary.id),
          "corrected.csv",
        );
        expect(run).toMatchObject({ status: "completed", mode: "update" });
        expect(requests.counts).toEqual({ uploads: 1, starts: 1 });
        const runs = await readInterchangeRuns(glossary.id);
        expect(
          runs
            .filter((row) => row.mode !== "preview")
            .map((row) => [row.id, row.status, row.sourceFilename]),
        ).toEqual([[runId, "completed", "corrected.csv"]]);
        expect(await readGlossary(glossary.id)).toEqual(UPDATED);
      } finally {
        requests.stop();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
