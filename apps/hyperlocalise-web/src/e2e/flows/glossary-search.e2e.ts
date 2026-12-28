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
import { describe, expect, it, vi } from "vite-plus/test";

import { glossaryConceptListMessages as tableMessages } from "@/packages/glossaries/browsing-concepts/glossary-concept-list.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  SETTLED,
  chooseStatusChip,
  conceptIdsInTableOrder,
  conceptRow,
  conceptTable,
  enumLabel,
  expectConceptRows,
  pager,
  rangeLabel,
  searchConcepts,
  seedConcepts,
  snapshotTerms,
  statusChips,
  type SeedConcept,
  type SeedTerm,
} from "../helpers/glossary-search-fixture";
import { localIds, seedGlossary } from "../helpers/library-fixture";
import { chooseListFilter, listFilterButton, removeListFilter } from "../helpers/list-filters";
import { pickViewIcon, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import { languageNameText, uiPrefix, uiText } from "../helpers/ui-text";
import { nothingFoundTitles } from "@/components/ui/nothing-found.messages";

const TEST_TIMEOUT_MS = 240_000;
/** The table's page size. */
const PAGE_SIZE = 50;

const SOURCE = "en-US";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";

/** The one concept with no German term. */
const MISSING_GERMAN = "offline";

/**
 * French terms that are not plain preferred nouns. The five `sign…` concepts share a prefix; three
 * of them are forbidden, and two of those are verbs. "webhook" is a forbidden verb outside the
 * prefix, and "refund" is the only deprecated term.
 */
const FRENCH_OVERRIDES: Record<string, Partial<SeedTerm>> = {
  signal: { status: "preferred", partOfSpeech: "verb" },
  signature: { status: "admitted", partOfSpeech: "noun" },
  signin: { status: "not_recommended", forbidden: true, partOfSpeech: "verb" },
  signout: { status: "not_recommended", forbidden: true, partOfSpeech: "noun" },
  signup: { status: "not_recommended", forbidden: true, partOfSpeech: "verb" },
  webhook: { status: "not_recommended", forbidden: true, partOfSpeech: "verb" },
  refund: { status: "obsolete", partOfSpeech: "noun" },
  password: { status: "admitted", partOfSpeech: "noun" },
};

/** `itemaa` to `itemdz`, to fill the pages. */
const FILLERS = ["a", "b", "c", "d"].flatMap((first) =>
  [..."abcdefghijklmnopqrstuvwxyz"].map((second) => `item${first}${second}`),
);

/**
 * 127 concepts: three pages. Each primary term is lowercase letters only, so no term is part of
 * another but for the shared `sign` prefix, and every term holds its concept's primary term.
 */
const PRIMARY_TERMS = [
  "account",
  "billing",
  "checkout",
  "dashboard",
  "export",
  "invoice",
  "keyboard",
  "ledger",
  "mailbox",
  "network",
  "offline",
  "password",
  "profile",
  "refund",
  "settings",
  "signal",
  "signature",
  "signin",
  "signout",
  "signup",
  "upload",
  "webhook",
  "workspace",
  ...FILLERS,
];

const SIGN_CONCEPTS = ["signal", "signature", "signin", "signout", "signup"];

const CONCEPTS: SeedConcept[] = PRIMARY_TERMS.map((primaryTerm) => ({
  primaryTerm,
  terms: {
    [SOURCE]: { term: primaryTerm },
    [FRENCH]: { term: `${primaryTerm}_fr`, partOfSpeech: "noun", ...FRENCH_OVERRIDES[primaryTerm] },
    ...(primaryTerm === MISSING_GERMAN ? {} : { [GERMAN]: { term: `${primaryTerm}_de` } }),
  },
}));

type Fixture = Awaited<ReturnType<typeof openSearchFixture>>;

/** Signs in as a new admin, seeds the glossary, and opens it on its first page. */
async function openSearchFixture(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, {
    sourceLocale: SOURCE,
    localeCoverage: [FRENCH, GERMAN],
  });
  const seeded = await seedConcepts(glossary.id, CONCEPTS);
  const termById = new Map(
    Object.values(seeded).map((concept) => [concept.id, concept.primaryTerm]),
  );
  // The table's order, read the way go-svc sorts.
  const orderedIds = await conceptIdsInTableOrder(glossary.id);
  const ordered = orderedIds.map((id) => termById.get(id)!);
  expect(new Set(orderedIds)).toEqual(new Set(Object.values(seeded).map((concept) => concept.id)));

  await openPage(
    page,
    organizationPath(identity.organizationSlug, `/glossaries/${glossary.id}`),
    "page-glossary",
  );
  const fixture = {
    identity,
    organizationId,
    glossaryId: glossary.id,
    seeded,
    ordered,
    orderedIds,
    termById,
  };
  await expectPage(page, fixture, 0);
  return fixture;
}

/** The concepts of one page of the unfiltered table, in order. */
function pageTerms(fixture: Fixture, index: number) {
  return fixture.ordered.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE);
}

/** Only these concepts, in the table's order. */
function inOrder(fixture: Fixture, terms: readonly string[]) {
  return fixture.ordered.filter((term) => terms.includes(term));
}

/** Waits for one page of the unfiltered table: its rows, range label and pager. */
async function expectPage(page: Page, fixture: Fixture, index: number) {
  const terms = pageTerms(fixture, index);
  await expectConceptRows(page, PRIMARY_TERMS, terms);
  const from = index * PAGE_SIZE + 1;
  await rangeLabel(page, from, from + terms.length - 1, PRIMARY_TERMS.length).waitFor({
    state: "visible",
    timeout: 30_000,
  });
  const { previous, next } = pager(page);
  const last = (index + 1) * PAGE_SIZE >= PRIMARY_TERMS.length;
  await vi.waitFor(async () => {
    expect(await previous.isDisabled()).toBe(index === 0);
    expect(await next.isDisabled()).toBe(last);
  }, SETTLED);
  return terms;
}

/** Waits for a filtered result that fits on one page: its rows, range label and no pager. */
async function expectOnlyResults(page: Page, terms: readonly string[]) {
  await expectConceptRows(page, PRIMARY_TERMS, terms);
  await rangeLabel(page, 1, terms.length, terms.length).waitFor({
    state: "visible",
    timeout: 30_000,
  });
  const { previous, next } = pager(page);
  expect(await previous.count()).toBe(0);
  expect(await next.count()).toBe(0);
}

/** Every term the glossary holds now, to compare before and after browsing. */
function storedTerms(fixture: Fixture) {
  return snapshotTerms(fixture.orderedIds);
}

describe("glossary search, filters and pagination", () => {
  useE2eBrowser();

  // @journey term.find
  it(
    "HL-1391: finds one concept by a unique source term, then intersects a search, a status and a filter",
    async () => {
      const page = getE2ePage();
      const fixture = await openSearchFixture(page);

      await searchConcepts(page, "signature");
      await expectOnlyResults(page, ["signature"]);
      await conceptRow(page, "signature")
        .getByText("signature_fr", { exact: true })
        .waitFor({ state: "visible" });

      // A broader search: the shared prefix.
      await searchConcepts(page, "sign");
      await expectOnlyResults(page, inOrder(fixture, SIGN_CONCEPTS));

      await chooseStatusChip(page, "forbidden");
      await expectOnlyResults(page, inOrder(fixture, ["signin", "signout", "signup"]));

      await chooseListFilter(page, tableMessages.filterPartOfSpeechLabel, enumLabel("verb"));
      // Forbidden and a verb in the same term, and matching the search: not "webhook".
      await expectOnlyResults(page, inOrder(fixture, ["signin", "signup"]));
      await listFilterButton(page, 1).waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.find
  it(
    "HL-1391: pages forward and back through every concept once, with the right ranges and boundaries",
    async () => {
      const page = getE2ePage();
      const fixture = await openSearchFixture(page);
      const pageCount = Math.ceil(PRIMARY_TERMS.length / PAGE_SIZE);
      const { previous, next } = pager(page);

      const seen: string[] = [...pageTerms(fixture, 0)];
      for (let index = 1; index < pageCount; index += 1) {
        await next.click();
        seen.push(...(await expectPage(page, fixture, index)));
      }
      for (let index = pageCount - 2; index >= 0; index -= 1) {
        await previous.click();
        await expectPage(page, fixture, index);
      }

      // Every seeded concept, each once, in the table's order.
      const seenIds = seen.map((term) => fixture.seeded[term]!.id);
      expect(seenIds).toEqual(fixture.orderedIds);
      expect(new Set(seenIds).size).toBe(PRIMARY_TERMS.length);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.find.save
  it(
    "saves a status, a search and a filter as a view, and opens it in another glossary",
    async () => {
      const page = getE2ePage();
      const fixture = await openSearchFixture(page);
      await searchConcepts(page, "sign");
      await chooseStatusChip(page, "forbidden");
      await chooseListFilter(page, tableMessages.filterPartOfSpeechLabel, enumLabel("verb"));
      const found = ["signin", "signup"];
      await expectOnlyResults(page, inOrder(fixture, found));

      await saveViewButton(page).click();
      const newView = viewForm(page);
      await newView.name.fill("Forbidden verbs");
      await pickViewIcon(page, { icon: "warning", color: "Butter" });
      await newView.create.click();
      await savedView(page, "Forbidden verbs", { open: true }).waitFor();

      const other = await seedGlossary(fixture.organizationId, {
        sourceLocale: SOURCE,
        localeCoverage: [FRENCH],
      });
      await seedConcepts(
        other.id,
        CONCEPTS.filter(({ primaryTerm }) => ["signal", "signup"].includes(primaryTerm)),
      );
      await openPage(
        page,
        organizationPath(fixture.identity.organizationSlug, `/glossaries/${other.id}`),
        "page-glossary",
      );
      await expectConceptRows(page, PRIMARY_TERMS, ["signal", "signup"]);
      await savedView(page, "Forbidden verbs").click();
      await savedView(page, "Forbidden verbs", { open: true }).waitFor();
      await expectOnlyResults(page, ["signup"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.find.columns
  it(
    "HL-1391: hides and restores a language column, and marks the missing translation Missing",
    async () => {
      const page = getE2ePage();
      const fixture = await openSearchFixture(page);
      const before = await storedTerms(fixture);
      const germanHeader = conceptTable(page).getByRole("columnheader", {
        // The heading also names its menu.
        name: uiPrefix(languageNameText(GERMAN)),
      });
      const missing = conceptRow(page, MISSING_GERMAN).getByText(
        uiText(tableMessages.missingTerm),
        { exact: true },
      );

      await searchConcepts(page, MISSING_GERMAN);
      await expectOnlyResults(page, [MISSING_GERMAN]);
      await germanHeader.waitFor({ state: "visible" });
      await missing.waitFor({ state: "visible" });

      await toggleLanguage(page, GERMAN, { shown: 2, total: 2 });
      await germanHeader.waitFor({ state: "hidden", timeout: 10_000 });
      await missing.waitFor({ state: "hidden", timeout: 10_000 });
      await conceptRow(page, MISSING_GERMAN)
        .getByText(`${MISSING_GERMAN}_fr`, { exact: true })
        .waitFor({ state: "visible" });

      await toggleLanguage(page, GERMAN, { shown: 1, total: 2 });
      await germanHeader.waitFor({ state: "visible", timeout: 10_000 });
      await missing.waitFor({ state: "visible", timeout: 10_000 });

      expect(await storedTerms(fixture)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.find
  it(
    "HL-1391: narrows the search from page two to one result shown without paging back",
    async () => {
      const page = getE2ePage();
      const fixture = await openSearchFixture(page);
      // A concept on the first page.
      const target = pageTerms(fixture, 0)[0]!;

      await pager(page).next.click();
      await expectPage(page, fixture, 1);

      await searchConcepts(page, target);
      await expectOnlyResults(page, [target]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.find
  it(
    "HL-1391: clears a combination with no matches back to the full count and the first page",
    async () => {
      const page = getE2ePage();
      const fixture = await openSearchFixture(page);
      await pager(page).next.click();
      await expectPage(page, fixture, 1);

      // No `sign…` concept has a deprecated term.
      const search = await searchConcepts(page, "sign");
      await chooseStatusChip(page, "deprecated");
      await expectConceptRows(page, PRIMARY_TERMS, []);
      await page
        .getByText(uiText(nothingFoundTitles.concepts, { query: "sign" }), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });

      await statusChips(page)
        .getByRole("button", { name: uiText(tableMessages.clearFilters), exact: true })
        .click();
      await expectPage(page, fixture, 0);
      // The search box may close once it is empty; when it stays open, it is empty.
      if (await search.isVisible()) {
        expect(await search.inputValue()).toBe("");
      }
      expect(
        await statusChips(page)
          .getByRole("button", { name: new RegExp(`^${uiText(tableMessages.allStatuses)}`) })
          .getAttribute("aria-pressed"),
      ).toBe("true");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.find
  it(
    "HL-1391: shows the original results again once the filter is taken off",
    async () => {
      const page = getE2ePage();
      const fixture = await openSearchFixture(page);

      await chooseListFilter(page, tableMessages.filterPartOfSpeechLabel, enumLabel("verb"));
      await listFilterButton(page, 1).waitFor({ state: "visible" });
      await removeListFilter(page, tableMessages.filterPartOfSpeechLabel);
      await listFilterButton(page, 0).waitFor({ state: "visible" });
      await expectPage(page, fixture, 0);
    },
    TEST_TIMEOUT_MS,
  );
});

/** Shows or hides a target language's column from the Languages menu. */
async function toggleLanguage(
  page: Page,
  locale: string,
  current: { shown: number; total: number },
) {
  const label = uiText(tableMessages.languagesButton, current);
  await page.getByTestId("page-glossary").getByRole("button", { name: label, exact: true }).click();
  const item = page.getByRole("menuitemcheckbox").filter({ hasText: locale });
  await item.waitFor({ state: "visible", timeout: 10_000 });
  await item.click();
  await page.keyboard.press("Escape");
  await item.waitFor({ state: "hidden", timeout: 10_000 });
}
