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
// HL-1752: copying a Crowdin glossary into a native one from the import page. go-svc exports the
// glossary from docker/crowdin-mock-e2e as TBX, and the interchange worker previews and imports it.
// A manager imports it, so its terms are approved at once (HL-1779).
import type { Locator, Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { glossaryImportMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-import.messages";

import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  buildCrowdinAccount,
  readCrowdinRequests,
  seedCrowdinConnection,
  setCrowdinMode,
  type CrowdinMockGlossary,
} from "../helpers/crowdin-glossary-fixture";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  escapeRegExp,
  glossaryPath,
  importConceptsButton,
  openImportPage,
  previewImportButton,
  readGlossaryConcepts,
  readInterchangeRuns,
  readTermStates,
  snapshotGlossary,
  termsById,
  UI_WAIT,
  waitForInterchangeRun,
} from "../helpers/glossary-interchange-fixture";
import { localIds, seedGlossary, waitForPathId } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const CROWDIN = "Crowdin";

/** Crowdin's language ids, and the locales the glossary has for them. */
const LOCALES: Record<string, string> = { en: "en-US", de: "de-DE", fr: "fr-FR" };

/** A concept the glossary has before the import, which must stay as it is. */
const OWN_TERM = "Brightlune";
const OWN_CONCEPT = [
  "en-US: Brightlune | preferred | approved",
  "fr-FR: Brightlune-FR | preferred | approved",
];

/**
 * A new admin's workspace with a glossary of one concept, connected to its own Crowdin account
 * unless `connected` is false. The glossary to copy has a term that is not the preferred one.
 */
async function provisionWorkspace({ connected = true, empty = false } = {}) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId, userId } = await localIds(identity);
  const native = await seedGlossary(organizationId, {
    localeCoverage: ["fr-FR", "de-DE"],
    concepts: { [OWN_TERM]: { "en-US": OWN_TERM, "fr-FR": `${OWN_TERM}-FR` } },
  });

  const account = buildCrowdinAccount();
  const { glossary } = account;
  glossary.terms.at(-1)!.status = "admitted";
  if (empty) {
    glossary.concepts = [];
    glossary.terms = [];
  }
  const connection = connected
    ? await seedCrowdinConnection({ organizationId, userIds: [userId], data: account.data })
    : null;
  return {
    page,
    organizationSlug: identity.organizationSlug,
    glossaryId: native.id,
    account,
    glossary,
    connection,
  };
}

type Workspace = Awaited<ReturnType<typeof provisionWorkspace>>;

async function openGlossary({ page, organizationSlug, glossaryId }: Workspace) {
  await openPage(page, glossaryPath(organizationSlug, glossaryId), "page-glossary");
}

/** Chooses "A connected TMS" on the open import page. */
async function chooseTms(importPage: Locator) {
  await importPage
    .getByRole("radio", { name: new RegExp(`^${escapeRegExp(uiText(messages.sourceTms))}`) })
    .check(UI_WAIT);
}

/** The Crowdin glossary's choice on the open import page. Its term count describes it. */
function crowdinChoice(importPage: Locator, glossary: CrowdinMockGlossary) {
  const count = uiText(messages.tmsTermCount, { count: glossary.terms.length });
  return importPage
    .getByRole("radiogroup", {
      name: uiText(messages.tmsLegend, { provider: CROWDIN }),
      exact: true,
    })
    .getByRole("radio", { name: glossary.name, description: count, exact: true });
}

/** Chooses the connected Crowdin and its glossary on the open import page. */
async function chooseCrowdinGlossary(importPage: Locator, glossary: CrowdinMockGlossary) {
  await chooseTms(importPage);
  await crowdinChoice(importPage, glossary).check(UI_WAIT);
}

/** Starts the preview of the chosen glossary and waits for its run to end, completed or failed. */
async function previewChosenGlossary(page: Page, importPage: Locator) {
  await previewImportButton(importPage).click(UI_WAIT);
  const previewId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/(?!new$)[^/]+$/);
  const review = page.getByTestId("page-glossary-import");
  await review.waitFor({ state: "visible", ...UI_WAIT });
  return { review, preview: await waitForInterchangeRun(previewId) };
}

/** From a failed preview, goes back to the import page. */
async function chooseAgain(page: Page, review: Locator) {
  await review.getByText(uiText(messages.chooseAnotherFile), { exact: true }).click(UI_WAIT);
  const importPage = page.getByTestId("page-glossary-import-new");
  await importPage.waitFor({ state: "visible", ...UI_WAIT });
  return importPage;
}

/** Imports the open, completed preview, and waits for the import to complete. */
async function importPreview(page: Page, previewId: string) {
  await importConceptsButton(page).click(UI_WAIT);
  const runId = await waitForPathId(
    page,
    new RegExp(`/glossaries/[^/]+/imports/(?!${escapeRegExp(previewId)}$)[^/]+$`),
  );
  const run = await waitForInterchangeRun(runId);
  expect(run).toMatchObject({ operation: "import", mode: "merge", status: "completed" });
  return run;
}

/** Fails unless the review shows this reason for a preview that failed. */
async function expectFailedReview(review: Locator, reason: string) {
  await review
    .getByText(uiText(messages.reviewFailedTitle), { exact: true })
    .waitFor({ state: "visible", ...UI_WAIT });
  await review.getByText(reason, { exact: true }).waitFor({ state: "visible", ...UI_WAIT });
}

/** The glossary's concepts, each with its terms as `locale: term | status | review status`. */
async function readTerms(glossaryId: string) {
  return inOrder(await readTermStates(glossaryId));
}

/** What `readTerms` returns once the Crowdin glossary is in, next to the concept that was there. */
function withCopyOf(glossary: CrowdinMockGlossary) {
  const copied = glossary.concepts.map((concept) =>
    glossary.terms
      .filter((term) => term.conceptId === concept.id)
      .map(
        ({ languageId, text, status = "preferred" }) =>
          `${LOCALES[languageId]}: ${text} | ${status} | approved`,
      ),
  );
  return inOrder([OWN_CONCEPT, ...copied]);
}

function inOrder(concepts: string[][]) {
  return concepts
    .map((terms) => [...terms].sort())
    .sort((left, right) => (left.join() < right.join() ? -1 : 1));
}

/** Fails unless the only thing the app asked Crowdin to do was to export this glossary, `times`. */
async function expectOnlyExports({ connection, glossary }: Workspace, times: number) {
  const requests = await readCrowdinRequests(connection!.token);
  expect(
    requests
      .filter((request) => request.method !== "GET")
      .map(({ method, path, body }) => ({ method, path, body })),
  ).toEqual(
    Array.from({ length: times }, () => ({
      method: "POST",
      path: `/glossaries/${glossary.id}/exports`,
      body: { format: "tbx" },
    })),
  );
}

describe("importing a Crowdin glossary into a native glossary (HL-1752)", () => {
  useE2eBrowser();

  // @journey term.import.crowdin
  it(
    "previews every concept, stores every language and term, and adds nothing the second time",
    async () => {
      const workspace = await provisionWorkspace();
      const { page, organizationSlug, glossaryId, account, glossary, connection } = workspace;

      await openGlossary(workspace);
      let importPage = await openImportPage(page);
      await chooseTms(importPage);
      // Both of the account's glossaries are offered. Only the chosen one is copied.
      await crowdinChoice(importPage, account.otherGlossary).waitFor({
        state: "visible",
        ...UI_WAIT,
      });
      await chooseCrowdinGlossary(importPage, glossary);
      const first = await previewChosenGlossary(page, importPage);
      expect(first.preview).toMatchObject({
        operation: "import",
        mode: "preview",
        status: "completed",
        format: "tbx",
        sourceFilename: `crowdin-glossary-${glossary.id}.tbx`,
        counts: { concepts: 2, terms: 6, new: 2, updated: 0, unchanged: 0, skipped: 0 },
      });
      for (const concept of account.concepts) {
        const row = first.review
          .getByRole("row")
          .filter({ has: page.getByRole("rowheader", { name: concept.source, exact: true }) });
        await row.waitFor({ state: "visible", ...UI_WAIT });
        const text = await row.innerText();
        expect(text).toContain(uiText(messages.kindNew));
        expect(text).toContain(concept.german);
        expect(text).toContain(concept.french);
      }
      // A preview changes nothing.
      expect(await readTerms(glossaryId)).toEqual([OWN_CONCEPT]);

      const run = await importPreview(page, first.preview.id);
      expect(run.counts).toMatchObject({ concepts: 2, terms: 6, conceptsCreated: 2 });
      expect(await readTerms(glossaryId)).toEqual(withCopyOf(glossary));
      const { concepts } = await snapshotGlossary(glossaryId);
      expect(concepts.map((concept) => concept.definition)).toEqual(
        expect.arrayContaining(glossary.concepts.map((concept) => concept.definition)),
      );
      const stored = termsById(await readGlossaryConcepts(glossaryId));

      // Again in the app: the preview finds nothing to change, so there is nothing to import.
      await openGlossary(workspace);
      importPage = await openImportPage(page);
      await chooseCrowdinGlossary(importPage, glossary);
      const second = await previewChosenGlossary(page, importPage);
      expect(second.preview).toMatchObject({
        status: "completed",
        counts: { concepts: 2, terms: 6, new: 0, updated: 0, unchanged: 2, skipped: 0 },
      });
      await second.review
        .getByText(uiText(messages.changesEmpty), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await importConceptsButton(page).isDisabled()).toBe(true);

      // Again without a preview, as the API allows: this one does run, and adds nothing.
      const auth = await captureGoSvcAuth(page, new RegExp(`/glossaries/${glossaryId}$`), () =>
        openGlossary(workspace),
      );
      const started = await callGoSvc(
        auth,
        "POST",
        goSvcOrgUrl(
          auth,
          organizationSlug,
          "glossaries",
          glossaryId,
          "concepts",
          "import",
          "from-tms",
        ),
        { credentialId: connection!.credentialId, externalId: String(glossary.id) },
      );
      expect(started.status).toBe(202);
      const { reportId } = JSON.parse(started.text) as { reportId: string };
      expect(await waitForInterchangeRun(reportId)).toMatchObject({
        mode: "merge",
        status: "completed",
        counts: { concepts: 2, terms: 6, conceptsCreated: 0, conceptsMerged: 2 },
      });
      expect(await readTerms(glossaryId)).toEqual(withCopyOf(glossary));
      expect(termsById(await readGlossaryConcepts(glossaryId))).toEqual(stored);

      const runs = await readInterchangeRuns(glossaryId);
      expect(runs.map(({ mode, status }) => `${mode} ${status}`)).toEqual([
        "preview completed",
        "merge completed",
        "preview completed",
        "merge completed",
      ]);
      await expectOnlyExports(workspace, 3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.crowdin.failed
  it(
    "says why an export failed, keeps the glossary as it was, and imports it on a retry",
    async () => {
      const workspace = await provisionWorkspace();
      const { page, glossaryId, glossary, connection } = workspace;
      const before = await snapshotGlossary(glossaryId);

      // Crowdin takes the export and then gives up on it.
      await setCrowdinMode(connection!.token, "export-fail");
      await openGlossary(workspace);
      let importPage = await openImportPage(page);
      await chooseCrowdinGlossary(importPage, glossary);
      const failed = await previewChosenGlossary(page, importPage);
      expect(failed.preview).toMatchObject({
        mode: "preview",
        status: "failed",
        errorCode: "tms_export_failed",
        errorMessage: "Crowdin: the export failed",
      });
      await expectFailedReview(failed.review, "Crowdin: the export failed");
      expect(await snapshotGlossary(glossaryId)).toEqual(before);

      // Crowdin goes down between choosing the glossary and starting the preview.
      importPage = await chooseAgain(page, failed.review);
      await chooseCrowdinGlossary(importPage, glossary);
      await waitForSettledPage(page);
      await setCrowdinMode(connection!.token, "fail");
      const refused = await previewChosenGlossary(page, importPage);
      expect(refused.preview).toMatchObject({
        mode: "preview",
        status: "failed",
        errorCode: "tms_export_failed",
        errorMessage: "Crowdin: Service Unavailable",
      });
      await expectFailedReview(refused.review, "Crowdin: Service Unavailable");
      expect(await snapshotGlossary(glossaryId)).toEqual(before);

      await setCrowdinMode(connection!.token, "normal");
      importPage = await chooseAgain(page, refused.review);
      await chooseCrowdinGlossary(importPage, glossary);
      const retried = await previewChosenGlossary(page, importPage);
      expect(retried.preview).toMatchObject({ status: "completed", counts: { new: 2 } });
      await importPreview(page, retried.preview.id);
      expect(await readTerms(glossaryId)).toEqual(withCopyOf(glossary));

      const runs = await readInterchangeRuns(glossaryId);
      expect(runs.map(({ mode, status }) => `${mode} ${status}`)).toEqual([
        "preview failed",
        "preview failed",
        "preview completed",
        "merge completed",
      ]);
      await expectOnlyExports(workspace, 3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.crowdin.failed
  it(
    "imports nothing from an empty Crowdin glossary and says so",
    async () => {
      const workspace = await provisionWorkspace({ empty: true });
      const { page, glossaryId, glossary } = workspace;
      const before = await snapshotGlossary(glossaryId);

      await openGlossary(workspace);
      const importPage = await openImportPage(page);
      await chooseCrowdinGlossary(importPage, glossary);
      const { review, preview } = await previewChosenGlossary(page, importPage);
      expect(preview).toMatchObject({
        status: "completed",
        errorCode: null,
        counts: { concepts: 0, terms: 0, new: 0, updated: 0, unchanged: 0, skipped: 0 },
      });
      await review
        .getByText(uiText(messages.changesEmpty), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await importConceptsButton(page).isDisabled()).toBe(true);

      expect(await snapshotGlossary(glossaryId)).toEqual(before);
      expect(await readInterchangeRuns(glossaryId)).toHaveLength(1);
      await expectOnlyExports(workspace, 1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.crowdin.failed
  it(
    "says what to connect when the workspace has no TMS",
    async () => {
      const workspace = await provisionWorkspace({ connected: false });
      const { page, glossaryId } = workspace;

      await openGlossary(workspace);
      const importPage = await openImportPage(page);
      await chooseTms(importPage);
      await importPage
        .getByText(uiText(messages.tmsNotConnected), { exact: true })
        .waitFor({ state: "visible", ...UI_WAIT });
      expect(await previewImportButton(importPage).isDisabled()).toBe(true);

      expect(await readTerms(glossaryId)).toEqual([OWN_CONCEPT]);
      expect(await readInterchangeRuns(glossaryId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
