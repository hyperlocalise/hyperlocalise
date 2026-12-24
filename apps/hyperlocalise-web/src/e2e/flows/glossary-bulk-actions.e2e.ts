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
import type { Page, Request, Route } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { glossaryConceptStatusTableMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-concept-status-table.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  countConceptsAndTerms,
  readTermIds,
  readTermStatuses,
  type GlossaryTermStatuses,
} from "../helpers/glossary-bulk-fixture";
import { localIds, seedGlossary, type GlossaryContent } from "../helpers/library-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
/** The concepts table shows this many concepts a page. */
const CONCEPT_PAGE_SIZE = 10;
/** What the bulk change stores for a Deprecated term. */
const DEPRECATED = "obsolete";
const PREFERRED = "preferred";

/**
 * Twelve concepts, so the table has two pages sorted by primary term: `apple` to `juice` on the
 * first, `kale` and `lemon` on the second. `cheese` and `egg` have a German term but no French
 * one.
 */
const SEED: GlossaryContent = {
  apple: { "en-US": "apple", "fr-FR": "pomme", "de-DE": "Apfel" },
  bread: { "en-US": "bread", "fr-FR": "pain", "de-DE": "Brot" },
  cheese: { "en-US": "cheese", "de-DE": "Käse" },
  door: { "en-US": "door", "fr-FR": "porte", "de-DE": "Tür" },
  egg: { "en-US": "egg", "de-DE": "Ei" },
  fish: { "en-US": "fish", "fr-FR": "poisson", "de-DE": "Fisch" },
  grape: { "en-US": "grape", "fr-FR": "raisin", "de-DE": "Traube" },
  honey: { "en-US": "honey", "fr-FR": "miel", "de-DE": "Honig" },
  ice: { "en-US": "ice", "fr-FR": "glace", "de-DE": "Eis" },
  juice: { "en-US": "juice", "fr-FR": "jus", "de-DE": "Saft" },
  kale: { "en-US": "kale", "fr-FR": "chou frisé", "de-DE": "Grünkohl" },
  lemon: { "en-US": "lemon", "fr-FR": "citron", "de-DE": "Zitrone" },
};
const FIRST_PAGE = Object.keys(SEED).slice(0, CONCEPT_PAGE_SIZE);
const SECOND_PAGE = Object.keys(SEED).slice(CONCEPT_PAGE_SIZE);
const GERMAN_ONLY = ["cheese", "egg"];

/** Every seeded term with the status it is stored with: all preferred. */
const SEEDED_STATUSES: GlossaryTermStatuses = Object.fromEntries(
  Object.entries(SEED).map(([concept, terms]) => [
    concept,
    Object.fromEntries(Object.keys(terms).map((locale) => [locale, PREFERRED])),
  ]),
);

/** `SEEDED_STATUSES` with these concepts' French terms deprecated. */
function withFrenchDeprecated(concepts: readonly string[]): GlossaryTermStatuses {
  const statuses = structuredClone(SEEDED_STATUSES);
  for (const concept of concepts) {
    statuses[concept]!["fr-FR"] = DEPRECATED;
  }
  return statuses;
}

/** A new workspace with the seeded glossary, open on its first page of concepts. */
async function openSeededGlossary(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, {
    localeCoverage: ["fr-FR", "de-DE"],
    concepts: SEED,
  });
  const path = organizationPath(identity.organizationSlug, `/glossaries/${glossary.id}`);
  await openGlossaryTable(page, path, FIRST_PAGE);
  return { glossary, path };
}

/** Opens the glossary and waits until these concepts' rows are ready to select. */
async function openGlossaryTable(page: Page, path: string, concepts: readonly string[]) {
  await openPage(page, path, "page-glossary");
  for (const concept of concepts) {
    await conceptCheckbox(page, concept).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  }
  // A checkbox clicked before the page hydrates does nothing.
  await waitForSettledPage(page);
}

function conceptCheckbox(page: Page, concept: string) {
  return page.getByRole("checkbox", { name: uiText(messages.selectConcept, { term: concept }) });
}

function conceptRow(page: Page, concept: string) {
  return page.getByRole("row").filter({ has: conceptCheckbox(page, concept) });
}

/** The bulk action bar, named by how many concepts are selected. */
function bulkBar(page: Page, count: number) {
  return page.getByRole("toolbar", { name: uiText(messages.selectedCount, { count }) });
}

async function selectConcepts(page: Page, concepts: readonly string[]) {
  for (const concept of concepts) {
    await conceptCheckbox(page, concept).check();
  }
  await bulkBar(page, concepts.length).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Sets the selected concepts' term status in one language from the bulk action bar. */
async function changeStatus(page: Page, count: number, locale: string, status: string) {
  await bulkBar(page, count)
    .getByRole("button", { name: uiText(messages.changeStatus) })
    .click();
  const language = page.getByRole("menuitem", { name: new RegExp(locale) });
  const item = page.getByRole("menuitem", { name: status, exact: true });
  await language.hover();
  try {
    await item.waitFor({ state: "visible", timeout: 3_000 });
  } catch {
    await language.click();
    await item.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  }
  await item.click();
}

/** A request that sets one term of this glossary. */
function isTermUpdate(request: Request, glossaryId: string) {
  return (
    request.method() === "PATCH" &&
    new RegExp(`/glossaries/${glossaryId}/concepts/[^/]+/terms/[^/]+$`).test(
      new URL(request.url()).pathname,
    )
  );
}

/** Records the term updates the page sends from now on. */
function recordTermUpdates(page: Page, glossaryId: string) {
  const termIds: string[] = [];
  const onRequest = (request: Request) => {
    if (isTermUpdate(request, glossaryId)) {
      termIds.push(decodeURIComponent(new URL(request.url()).pathname.split("/").at(-1)!));
    }
  };
  page.on("request", onRequest);
  return { termIds, stop: () => page.off("request", onRequest) };
}

/** How many Deprecated chips a row shows: one for each deprecated term in it. */
async function deprecatedChips(page: Page, concept: string) {
  return conceptRow(page, concept)
    .getByText(uiText(messages.statusDeprecated), { exact: true })
    .count();
}

describe("glossary bulk actions", () => {
  useE2eBrowser();

  // @journey term.many
  it(
    "HL-1392: deprecates the French terms of two selected concepts and leaves everything else",
    async () => {
      const page = getE2ePage();
      const { glossary } = await openSeededGlossary(page);
      const selected = ["apple", "bread"];

      await selectConcepts(page, selected);
      await changeStatus(page, 2, "fr-FR", uiText(messages.statusDeprecated));

      await page
        .getByText(uiPattern(messages.statusChanged, { count: 2 }))
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Only the French terms of the selected rows change: German, English, the unselected
      // control and the second page keep their statuses.
      await vi.waitFor(
        async () =>
          expect(await readTermStatuses(glossary.id)).toEqual(withFrenchDeprecated(selected)),
        { timeout: UI_TIMEOUT_MS, interval: 500 },
      );
      // The status chip counts concepts with a deprecated term.
      await page
        .getByRole("group", { name: uiText(messages.termStatusLabel) })
        .getByRole("button", { name: new RegExp(`${uiText(messages.statusDeprecated)}\\s*2$`) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      for (const concept of FIRST_PAGE) {
        expect(await deprecatedChips(page, concept)).toBe(selected.includes(concept) ? 1 : 0);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.many
  it(
    "HL-1392: shows how many concepts and terms a page delete removes, and keeps the next page",
    async () => {
      const page = getE2ePage();
      const { glossary, path } = await openSeededGlossary(page);
      const before = await countConceptsAndTerms(glossary.id);

      await page.getByRole("checkbox", { name: uiText(messages.selectAllOnPage) }).check();
      // The page has ten of the twelve concepts.
      await bulkBar(page, CONCEPT_PAGE_SIZE).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      for (const concept of FIRST_PAGE) {
        expect(await conceptCheckbox(page, concept).isChecked()).toBe(true);
      }

      await bulkBar(page, CONCEPT_PAGE_SIZE)
        .getByRole("button", { name: uiText(messages.deleteSelected), exact: true })
        .click();
      const dialog = page.getByRole("alertdialog", {
        name: uiText(messages.deleteDialogTitle, { count: CONCEPT_PAGE_SIZE }),
      });
      await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The dialog names the first three concepts with their term counts, then the rest.
      for (const concept of FIRST_PAGE.slice(0, 3)) {
        await dialog
          .getByRole("listitem")
          .filter({ hasText: concept })
          .getByText(
            uiText(messages.deleteDialogTermCount, {
              count: Object.keys(SEED[concept]!).length,
            }),
            { exact: true },
          )
          .waitFor({ state: "visible" });
      }
      await dialog
        .getByText(uiPattern(messages.deleteDialogMore, { count: CONCEPT_PAGE_SIZE - 3 }))
        .waitFor({ state: "visible" });

      await dialog
        .getByRole("button", {
          name: uiText(messages.deleteDialogConfirm, { count: CONCEPT_PAGE_SIZE }),
        })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(messages.conceptsDeleted, { count: CONCEPT_PAGE_SIZE }))
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const firstPageTerms = FIRST_PAGE.reduce(
        (sum, concept) => sum + Object.keys(SEED[concept]!).length,
        0,
      );
      expect(await countConceptsAndTerms(glossary.id)).toEqual({
        concepts: before.concepts - CONCEPT_PAGE_SIZE,
        terms: before.terms - firstPageTerms,
      });
      // The concepts on the other page were never selected, and survive.
      expect(await readTermStatuses(glossary.id)).toEqual(
        Object.fromEntries(SECOND_PAGE.map((concept) => [concept, SEEDED_STATUSES[concept]])),
      );

      await openGlossaryTable(page, path, SECOND_PAGE);
      await page
        .getByText(uiText(messages.pageRange, { from: 1, to: 2, total: 2 }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      for (const concept of FIRST_PAGE) {
        expect(await conceptCheckbox(page, concept).count()).toBe(0);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.many
  it(
    "HL-1392: says no terms match when the selected concepts have no French term, and writes nothing",
    async () => {
      const page = getE2ePage();
      const { glossary } = await openSeededGlossary(page);
      const updates = recordTermUpdates(page, glossary.id);
      try {
        await selectConcepts(page, GERMAN_ONLY);
        await changeStatus(page, GERMAN_ONLY.length, "fr-FR", uiText(messages.statusDeprecated));

        await page
          .getByText(uiPattern(messages.noTermsToChange))
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await waitForSettledPage(page);
        expect(updates.termIds).toEqual([]);
        expect(await readTermStatuses(glossary.id)).toEqual(SEEDED_STATUSES);
      } finally {
        updates.stop();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.many
  it(
    "HL-1392: keeps every row when a delete is cancelled, and resets the bulk bar on Clear selection",
    async () => {
      const page = getE2ePage();
      const { glossary } = await openSeededGlossary(page);
      const selected = ["apple", "door", "juice"];

      await selectConcepts(page, selected);
      await bulkBar(page, selected.length)
        .getByRole("button", { name: uiText(messages.deleteSelected), exact: true })
        .click();
      const dialog = page.getByRole("alertdialog", {
        name: uiText(messages.deleteDialogTitle, { count: selected.length }),
      });
      await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await dialog.getByRole("button", { name: uiText(messages.deleteDialogCancel) }).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      // Cancelling keeps the selection.
      await bulkBar(page, selected.length).waitFor({ state: "visible" });
      await bulkBar(page, selected.length)
        .getByRole("button", { name: uiText(messages.clearSelection) })
        .click();
      await bulkBar(page, selected.length).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("toolbar", { name: uiPattern(messages.selectedCount) })
        .waitFor({ state: "hidden" });
      expect(
        await page.getByRole("checkbox", { name: uiText(messages.selectAllOnPage) }).isChecked(),
      ).toBe(false);
      for (const concept of FIRST_PAGE) {
        await conceptRow(page, concept).waitFor({ state: "visible" });
        expect(await conceptCheckbox(page, concept).isChecked()).toBe(false);
      }
      expect(await readTermStatuses(glossary.id)).toEqual(SEEDED_STATUSES);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.many
  it(
    "HL-1392: warns when one term update fails, shows what was saved, and retries only the rest",
    async () => {
      const page = getE2ePage();
      const { glossary, path } = await openSeededGlossary(page);
      const selected = ["apple", "bread", "door"];
      const ids = await readTermIds(glossary.id);

      // The bulk change sends one request a term, a few at a time. The first one to reach the
      // server fails; the others go through.
      let failedTermId: string | undefined;
      const failOnce = async (route: Route) => {
        const request = route.request();
        if (failedTermId || !isTermUpdate(request, glossary.id)) return route.fallback();
        failedTermId = decodeURIComponent(new URL(request.url()).pathname.split("/").at(-1)!);
        await route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
          json: { error: "internal_error" },
        });
      };
      const termUrl = (url: URL) =>
        new RegExp(`/glossaries/${glossary.id}/concepts/[^/]+/terms/[^/]+$`).test(url.pathname);
      await page.route(termUrl, failOnce);
      try {
        await selectConcepts(page, selected);
        await changeStatus(page, selected.length, "fr-FR", uiText(messages.statusDeprecated));
        await page
          .getByText(
            uiPattern(messages.statusPartlyChanged, {
              succeeded: selected.length - 1,
              total: selected.length,
            }),
          )
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      } finally {
        await page.unroute(termUrl, failOnce);
      }

      const failedConcept = selected.find(
        (concept) => ids[concept]!.terms["fr-FR"] === failedTermId,
      );
      expect(failedConcept).toBeDefined();
      const saved = selected.filter((concept) => concept !== failedConcept);
      // The change is not atomic: the other terms stay deprecated.
      expect(await readTermStatuses(glossary.id)).toEqual(withFrenchDeprecated(saved));

      // After a reload, each row shows what was stored for it.
      await openGlossaryTable(page, path, FIRST_PAGE);
      const persisted = await readTermStatuses(glossary.id);
      for (const concept of selected) {
        expect(await deprecatedChips(page, concept)).toBe(
          persisted[concept]!["fr-FR"] === DEPRECATED ? 1 : 0,
        );
      }

      // Retry only the term that did not change.
      const updates = recordTermUpdates(page, glossary.id);
      try {
        await selectConcepts(page, [failedConcept!]);
        await changeStatus(page, 1, "fr-FR", uiText(messages.statusDeprecated));
        await page
          .getByText(uiPattern(messages.statusChanged, { count: 1 }))
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(updates.termIds).toEqual([failedTermId]);
      } finally {
        updates.stop();
      }
      expect(await readTermStatuses(glossary.id)).toEqual(withFrenchDeprecated(selected));
    },
    TEST_TIMEOUT_MS,
  );
});
