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
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { nothingFoundFilterTitles } from "@/components/ui/nothing-found.messages";
import { waitForDone } from "../helpers/done-mark";
import type { Page, Route } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { unsavedChangesLeaveGuardMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard.messages";
import { glossaryConceptListMessages as tableMessages } from "@/packages/glossaries/browsing-concepts/glossary-concept-list.messages";
import { glossaryConceptEditorMessages as messages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import type {
  GlossaryTermStatus,
  GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary-term-properties";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { chooseListFilter } from "../helpers/list-filters";
import {
  SETTLED,
  USAGE_STATUS_MESSAGES,
  chooseStatusChip,
  conceptRow,
  expectConceptRows,
  readTerm,
  seedConcepts,
  storedStatusLabel,
} from "../helpers/glossary-search-fixture";
import { localIds, seedGlossary } from "../helpers/library-fixture";
import { selectionBar } from "../helpers/selection-bar";
import { languageNameText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;

const SOURCE = "en-US";
const FRENCH = "fr-FR";
/** The second target locale. It sorts after French, so French is the term the review panel shows. */
const JAPANESE = "ja-JP";

/** The concept under test: its French term changes, its Japanese term is a control. */
const CHECKOUT = "checkout";
/** A second concept whose French term is the same text: a control. */
const PAYMENT = "payment";
const CONCEPT_TERMS = [CHECKOUT, PAYMENT] as const;
const FRENCH_TERM = "paiement";

/** What each control term holds for the whole test. */
const CONTROL_JAPANESE = { status: "admitted" as const, forbidden: false };
const CONTROL_FRENCH = { status: "preferred" as const, forbidden: false };

type Fixture = Awaited<ReturnType<typeof openStatusFixture>>;

/**
 * Signs in as a new admin (who can review terms), and seeds a glossary with French and Japanese
 * targets. "checkout" has a term in both; "payment" has the same French term. Opens the glossary.
 */
async function openStatusFixture(
  page: Page,
  french: { status: GlossaryTermStatus; forbidden?: boolean } = { status: "preferred" },
) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, {
    sourceLocale: SOURCE,
    localeCoverage: [FRENCH, JAPANESE],
  });
  const concepts = await seedConcepts(glossary.id, [
    {
      primaryTerm: CHECKOUT,
      terms: {
        [SOURCE]: { term: CHECKOUT },
        [FRENCH]: { term: FRENCH_TERM, ...french },
        [JAPANESE]: { term: "チェックアウト", ...CONTROL_JAPANESE },
      },
    },
    {
      primaryTerm: PAYMENT,
      terms: {
        [SOURCE]: { term: PAYMENT },
        [FRENCH]: { term: FRENCH_TERM, ...CONTROL_FRENCH },
      },
    },
  ]);
  const checkout = concepts[CHECKOUT]!;
  const payment = concepts[PAYMENT]!;
  const fixture = {
    slug: identity.organizationSlug,
    glossaryId: glossary.id,
    glossaryPath: organizationPath(identity.organizationSlug, `/glossaries/${glossary.id}`),
    conceptPath: organizationPath(
      identity.organizationSlug,
      `/glossaries/${glossary.id}/concepts/${checkout.id}`,
    ),
    checkoutId: checkout.id,
    frenchTermId: checkout.termIds[FRENCH]!,
    controlJapaneseId: checkout.termIds[JAPANESE]!,
    controlFrenchId: payment.termIds[FRENCH]!,
  };
  await openGlossary(page, fixture);
  return fixture;
}

/** Opens the glossary page and waits for its concepts. */
async function openGlossary(page: Page, fixture: Pick<Fixture, "glossaryPath">) {
  await openPage(page, fixture.glossaryPath, "page-glossary");
  await expectConceptRows(page, CONCEPT_TERMS, [...CONCEPT_TERMS]);
}

/** The concept page's term review panel. */
function reviewPanel(page: Page) {
  return page.locator("aside").filter({ hasText: uiText(messages.termReviewTitle) });
}

/** Opens the concept page of "checkout" and waits for its French term in the review panel. */
async function openConcept(page: Page, fixture: Fixture) {
  await page.goto(e2eUrl(fixture.conceptPath), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await reviewPanel(page)
    .getByText(FRENCH_TERM, { exact: true })
    .waitFor({ state: "visible", timeout: 30_000 });
}

/** Waits for the review panel to show this stored status. */
async function expectPanelStatus(page: Page, status: GlossaryTermStatus) {
  await reviewPanel(page)
    .getByText(storedStatusLabel(status), { exact: true })
    .waitFor({ state: "visible", timeout: 30_000 });
}

/**
 * Clicks a review panel button, such as "Keep as draft". A click before the page hydrates does
 * nothing, so it clicks until the panel shows the status.
 */
async function reviewTo(page: Page, button: string, status: GlossaryTermStatus) {
  const label = reviewPanel(page).getByText(storedStatusLabel(status), { exact: true });
  await vi.waitFor(async () => {
    if (!(await label.isVisible())) {
      await reviewPanel(page).getByRole("button", { name: button, exact: true }).click();
    }
    expect(await label.isVisible()).toBe(true);
  }, SETTLED);
}

function saveButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.saveChanges), exact: true });
}

/** Saves the concept and waits for the app to say it saved. */
async function saveConcept(page: Page) {
  await saveButton(page).click();
  await waitForDone(page, doneMarkMessages.saved);
}

/** Fails when a control term no longer holds what it was seeded with. */
async function expectControlsKept(fixture: Fixture) {
  // Saving the concept sends its Japanese term back unchanged, so only its values count here.
  expect(await readTerm(fixture.controlJapaneseId)).toMatchObject({
    ...CONTROL_JAPANESE,
    archivedAt: null,
  });
  expect(await readTerm(fixture.controlFrenchId)).toMatchObject({
    term: FRENCH_TERM,
    ...CONTROL_FRENCH,
    archivedAt: null,
    version: 1,
  });
}

/** The French term's stored review and usage, read apart. */
async function readFrench(fixture: Fixture) {
  const term = await readTerm(fixture.frenchTermId);
  return { inReview: term.inReview, usage: term.usage, reviewStatus: term.reviewStatus };
}

/** Sets the usage status of checkout's French term from the table's bulk bar. */
async function changeFrenchUsage(page: Page, status: GlossaryTermUsageStatus) {
  const checkbox = page.getByRole("checkbox", {
    name: uiText(tableMessages.selectConcept, { term: CHECKOUT }),
    exact: true,
  });
  const toolbar = selectionBar(page, 1);
  // A click before the page hydrates does nothing, so click until the bulk bar shows.
  await vi.waitFor(async () => {
    if (!(await toolbar.isVisible())) {
      await checkbox.click();
    }
    expect(await toolbar.isVisible()).toBe(true);
  }, SETTLED);
  await toolbar.getByRole("button", { name: uiText(tableMessages.changeStatus) }).click();
  // The language submenu is named by the glossary's language name, which is its locale.
  await page.getByRole("menuitem").filter({ hasText: FRENCH }).first().click();
  await page
    .getByRole("menuitem", { name: uiText(USAGE_STATUS_MESSAGES[status]), exact: true })
    .click();
  await page
    .getByText(uiPattern(tableMessages.statusChanged, { count: 1 }))
    .first()
    .waitFor({ state: "visible", timeout: 30_000 });
}

/**
 * Reopens the glossary, narrows the table to French terms in this usage status, and checks which
 * concepts it lists.
 */
async function expectFrenchStatusResults(
  page: Page,
  fixture: Fixture,
  status: GlossaryTermUsageStatus,
  expected: readonly string[],
) {
  await openGlossary(page, fixture);
  // Source terms are preferred too, so the language filter keeps the status to French terms.
  await chooseListFilter(
    page,
    tableMessages.filterLanguageLabel,
    `${languageNameText(FRENCH)} (${FRENCH})`,
  );
  await chooseStatusChip(page, status);
  await expectConceptRows(page, CONCEPT_TERMS, expected);
}

describe("glossary term review and usage status", () => {
  useE2eBrowser();

  // @journey term.status
  it(
    "HL-1390: saves a French term as a draft, then approves it, in the concept and the table",
    async () => {
      const page = getE2ePage();
      const fixture = await openStatusFixture(page);
      const draftTitle = uiText(tableMessages.reviewDraft);

      await openConcept(page, fixture);
      await expectPanelStatus(page, "preferred");
      await reviewTo(page, uiText(messages.keepAsDraft), "draft");
      await saveConcept(page);

      expect(await readFrench(fixture)).toEqual({
        inReview: true,
        usage: null,
        reviewStatus: "approved",
      });
      await expectControlsKept(fixture);

      // Reopened, the term is still a draft, here and in the table.
      await openConcept(page, fixture);
      await expectPanelStatus(page, "draft");
      await openGlossary(page, fixture);
      const row = conceptRow(page, CHECKOUT);
      await row
        .filter({ hasText: FRENCH_TERM })
        .getByRole("img", { name: draftTitle, exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      // The Review column shows the concept's own review, which a term's review leaves alone.
      await row
        .getByText(uiText(tableMessages.reviewApproved), { exact: true })
        .waitFor({ state: "visible" });

      await openConcept(page, fixture);
      await reviewTo(page, uiText(messages.approveTerm), "preferred");
      await saveConcept(page);

      expect(await readFrench(fixture)).toEqual({
        inReview: false,
        usage: "preferred",
        reviewStatus: "approved",
      });
      await expectControlsKept(fixture);

      await openConcept(page, fixture);
      await expectPanelStatus(page, "preferred");
      await openGlossary(page, fixture);
      await vi.waitFor(async () => {
        expect(
          await conceptRow(page, CHECKOUT)
            .getByRole("img", { name: draftTitle, exact: true })
            .count(),
        ).toBe(0);
      }, SETTLED);
      await conceptRow(page, CHECKOUT)
        .getByText(uiText(tableMessages.reviewApproved), { exact: true })
        .waitFor({ state: "visible" });
      // Approved, the term now counts as preferred.
      await expectFrenchStatusResults(page, fixture, "preferred", [CHECKOUT, PAYMENT]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.status
  it(
    "HL-1390: sets a French term to Admitted, Deprecated and Forbidden, each shown by its status filter",
    async () => {
      const page = getE2ePage();
      const fixture = await openStatusFixture(page);

      for (const status of ["admitted", "deprecated", "forbidden"] as const) {
        await changeFrenchUsage(page, status);

        expect(await readFrench(fixture)).toEqual({
          inReview: false,
          usage: status,
          reviewStatus: "approved",
        });
        await expectControlsKept(fixture);

        // Reopened, only checkout has a French term in this status.
        await expectFrenchStatusResults(page, fixture, status, [CHECKOUT]);
        if (status !== "admitted") {
          // Deprecated and forbidden terms are labelled in the table.
          await conceptRow(page, CHECKOUT)
            .getByText(uiText(USAGE_STATUS_MESSAGES[status]), { exact: true })
            .waitFor({ state: "visible", timeout: 30_000 });
        }
        await openGlossary(page, fixture);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.status
  it(
    "HL-1390: sets a forbidden French term back to Preferred, out of the Forbidden results",
    async () => {
      const page = getE2ePage();
      const fixture = await openStatusFixture(page, { status: "not_recommended", forbidden: true });
      await expectFrenchStatusResults(page, fixture, "forbidden", [CHECKOUT]);
      await openGlossary(page, fixture);

      await changeFrenchUsage(page, "preferred");

      expect(await readFrench(fixture)).toEqual({
        inReview: false,
        usage: "preferred",
        reviewStatus: "approved",
      });
      // The Japanese term keeps its own status.
      await expectControlsKept(fixture);
      await expectFrenchStatusResults(page, fixture, "forbidden", []);
      await page
        .getByText(uiText(nothingFoundFilterTitles.concepts), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      await expectFrenchStatusResults(page, fixture, "preferred", [CHECKOUT, PAYMENT]);
      await expectFrenchStatusResults(page, fixture, "admitted", []);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.status.cancel
  it(
    "HL-1390: keeps the previous status when a pending status edit is left without saving",
    async () => {
      const page = getE2ePage();
      const fixture = await openStatusFixture(page);
      const before = await readTerm(fixture.frenchTermId);

      await openConcept(page, fixture);
      await reviewTo(page, uiText(messages.keepAsDraft), "draft");
      await page
        .getByRole("button", { name: uiText(messages.cancelTermAction), exact: true })
        .click();
      const leaveGuard = page.getByRole("alertdialog", {
        name: uiText(unsavedChangesLeaveGuardMessages.title),
      });
      await leaveGuard.waitFor({ state: "visible", timeout: 10_000 });
      await leaveGuard
        .getByRole("button", { name: uiText(unsavedChangesLeaveGuardMessages.leave) })
        .click();
      await page.waitForURL((url) => url.pathname.endsWith(`/glossaries/${fixture.glossaryId}`), {
        timeout: 30_000,
      });

      await openConcept(page, fixture);
      await expectPanelStatus(page, "preferred");
      expect(await readTerm(fixture.frenchTermId)).toEqual(before);
      await expectControlsKept(fixture);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.status.cancel
  it(
    "HL-1390: shows a rejected review save as an error, keeps the stored values, and saves on retry",
    async () => {
      const page = getE2ePage();
      const fixture = await openStatusFixture(page);
      const before = await readTerm(fixture.frenchTermId);
      const failure = `E2E review save rejected ${Date.now()}`;

      // The first save of the concept fails; reads and later saves go through.
      let failed = false;
      const isConceptUrl = (url: URL) =>
        url.pathname.endsWith(`/glossaries/${fixture.glossaryId}/concepts/${fixture.checkoutId}`);
      const failOnce = async (route: Route) => {
        if (failed || route.request().method() !== "PATCH") return route.fallback();
        failed = true;
        await route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
          json: { error: "internal_error", message: failure },
        });
      };
      await page.route(isConceptUrl, failOnce);
      try {
        await openConcept(page, fixture);
        await reviewTo(page, uiText(messages.keepAsDraft), "draft");
        await saveButton(page).click();
        await page.getByText(failure, { exact: true }).first().waitFor({
          state: "visible",
          timeout: 30_000,
        });
        expect(failed).toBe(true);

        // Nothing was stored, and the app never said it saved.
        expect(await readTerm(fixture.frenchTermId)).toEqual(before);
        expect(await readFrench(fixture)).toEqual({
          inReview: false,
          usage: "preferred",
          reviewStatus: "approved",
        });
        await expectControlsKept(fixture);
        expect(
          await page
            .getByRole("button", { name: uiText(doneMarkMessages.saved), exact: true })
            .count(),
        ).toBe(0);
        // The edit is still pending, to retry.
        await expectPanelStatus(page, "draft");
      } finally {
        await page.unroute(isConceptUrl, failOnce);
      }

      await saveConcept(page);
      expect(await readFrench(fixture)).toEqual({
        inReview: true,
        usage: null,
        reviewStatus: "approved",
      });
      await expectControlsKept(fixture);
    },
    TEST_TIMEOUT_MS,
  );
});
