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
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { glossaryConceptStatusTableMessages as tableMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-concept-status-table.messages";
import { glossaryDetailPageContentMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { db, schema } from "@/lib/database/client";
import {
  glossaryTermUsageStatus,
  type GlossaryTermStatus,
  type GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary";

import { openDialog } from "../fixtures/browser";
import { uiText } from "./ui-text";

/** Results settle after go-svc answers; the first query of a run can be slow. */
export const SETTLED = { timeout: 30_000, interval: 250 };

/** The name the table, menus and status chips give each usage status. */
export const USAGE_STATUS_MESSAGES: Record<GlossaryTermUsageStatus, MessageDescriptor> = {
  preferred: tableMessages.statusPreferred,
  admitted: tableMessages.statusAdmitted,
  deprecated: tableMessages.statusDeprecated,
  forbidden: tableMessages.statusForbidden,
};

/** One term to seed: its text, and the stored fields that give it a review and usage status. */
export type SeedTerm = {
  term: string;
  status?: GlossaryTermStatus;
  forbidden?: boolean;
  partOfSpeech?: string;
};

/** A concept to seed: its primary term, and its terms by locale. */
export type SeedConcept = {
  primaryTerm: string;
  terms: Record<string, SeedTerm>;
};

/** The ids of a seeded concept and of its terms, by locale. */
export type SeededConcept = {
  id: string;
  primaryTerm: string;
  termIds: Record<string, string>;
};

/**
 * Adds concepts to a glossary, each term with the status, forbidden flag and part of speech it
 * asks for. Returns their ids by primary term.
 */
export async function seedConcepts(glossaryId: string, concepts: readonly SeedConcept[]) {
  const seeded: Record<string, SeededConcept> = {};
  for (const concept of concepts) {
    const [row] = await db
      .insert(schema.glossaryConcepts)
      .values({ glossaryId, primaryTerm: concept.primaryTerm })
      .returning({ id: schema.glossaryConcepts.id });
    const termIds: Record<string, string> = {};
    for (const [locale, term] of Object.entries(concept.terms)) {
      const [inserted] = await db
        .insert(schema.glossaryTerms)
        .values({
          glossaryId,
          conceptId: row!.id,
          locale,
          term: term.term,
          sourceTerm: term.term,
          targetTerm: term.term,
          status: term.status ?? "preferred",
          forbidden: term.forbidden ?? false,
          partOfSpeech: term.partOfSpeech ?? "",
        })
        .returning({ id: schema.glossaryTerms.id });
      termIds[locale] = inserted!.id;
    }
    seeded[concept.primaryTerm] = { id: row!.id, primaryTerm: concept.primaryTerm, termIds };
  }
  return seeded;
}

/** A term's stored review and usage fields, read apart, with the text it holds. */
export async function readTerm(termId: string) {
  const [row] = await db
    .select({
      term: schema.glossaryTerms.term,
      status: schema.glossaryTerms.status,
      forbidden: schema.glossaryTerms.forbidden,
      reviewStatus: schema.glossaryTerms.reviewStatus,
      version: schema.glossaryTerms.version,
      archivedAt: schema.glossaryTerms.archivedAt,
    })
    .from(schema.glossaryTerms)
    .where(eq(schema.glossaryTerms.id, termId));
  if (!row) {
    throw new Error(`Glossary term ${termId} not found`);
  }
  return {
    ...row,
    /** A term still in draft has not been reviewed into a usage status. */
    inReview: row.status === "draft",
    usage: glossaryTermUsageStatus(row),
  };
}

/** The live concept ids of a glossary, in the order its concepts table lists them. */
export async function conceptIdsInTableOrder(glossaryId: string) {
  const rows = await db
    .select({ id: schema.glossaryConcepts.id })
    .from(schema.glossaryConcepts)
    .where(
      and(
        eq(schema.glossaryConcepts.glossaryId, glossaryId),
        isNull(schema.glossaryConcepts.archivedAt),
      ),
    )
    // The table sorts by primary term, then id, in the database's collation.
    .orderBy(asc(schema.glossaryConcepts.primaryTerm), asc(schema.glossaryConcepts.id));
  return rows.map((row) => row.id);
}

/** Every live term of these concepts, as `conceptId locale: term (status, forbidden)`, sorted. */
export async function snapshotTerms(conceptIds: readonly string[]) {
  const rows = await db
    .select({
      conceptId: schema.glossaryTerms.conceptId,
      locale: schema.glossaryTerms.locale,
      term: schema.glossaryTerms.term,
      status: schema.glossaryTerms.status,
      forbidden: schema.glossaryTerms.forbidden,
      reviewStatus: schema.glossaryTerms.reviewStatus,
      version: schema.glossaryTerms.version,
    })
    .from(schema.glossaryTerms)
    .where(
      and(
        inArray(schema.glossaryTerms.conceptId, [...conceptIds]),
        isNull(schema.glossaryTerms.archivedAt),
      ),
    );
  return rows
    .map(
      (row) =>
        `${row.conceptId} ${row.locale}: ${row.term} (${row.status}, forbidden=${row.forbidden}, review=${row.reviewStatus}, v${row.version})`,
    )
    .sort();
}

/** The concepts table of the glossary page. */
export function conceptTable(page: Page) {
  return page.getByTestId("page-glossary").locator("table");
}

/** A concept's row in the concepts table, found by its selection checkbox. */
export function conceptRow(page: Page, primaryTerm: string) {
  return conceptTable(page)
    .locator("tbody tr")
    .filter({
      has: page.getByRole("checkbox", {
        name: uiText(tableMessages.selectConcept, { term: primaryTerm }),
        exact: true,
      }),
    });
}

/**
 * The primary terms of the rows the table shows, top to bottom. Each row's selection checkbox is
 * named after its primary term; a row with an unknown name comes back as `?` and its name.
 */
export async function visibleConceptTerms(page: Page, knownTerms: readonly string[]) {
  const byLabel = new Map(
    knownTerms.map((term) => [uiText(tableMessages.selectConcept, { term }), term]),
  );
  const labels = await conceptTable(page)
    .locator('tbody [data-slot="checkbox"]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label") ?? ""));
  return labels.map((label) => byLabel.get(label) ?? `?${label}`);
}

/** Waits for the table to finish refreshing and to list exactly these concepts, in order. */
export async function expectConceptRows(
  page: Page,
  knownTerms: readonly string[],
  expected: readonly string[],
) {
  await vi.waitFor(async () => {
    await expectNotRefreshing(page);
    expect(await visibleConceptTerms(page, knownTerms)).toEqual(expected);
  }, SETTLED);
}

/** Fails while the concepts table shows its refreshing spinner. */
export async function expectNotRefreshing(page: Page) {
  const refreshing = page.getByRole("status", { name: uiText(messages.refreshingConcepts) });
  expect(await refreshing.count()).toBe(0);
}

/** The "1–10 of 23 concepts" label under the table. */
export function rangeLabel(page: Page, from: number, to: number, total: number) {
  return page
    .getByTestId("page-glossary")
    .getByText(uiText(tableMessages.pageRange, { from, to, total }), { exact: true });
}

/** The term status chips above the table. */
export function statusChips(page: Page) {
  return page.getByRole("group", { name: uiText(tableMessages.termStatusLabel) });
}

/** The status chip for this usage status; its name also holds its count. */
export function statusChip(page: Page, status: GlossaryTermUsageStatus) {
  return statusChips(page).getByRole("button", {
    name: new RegExp(`^${escapeRegExp(uiText(USAGE_STATUS_MESSAGES[status]))}`),
  });
}

/** Presses a status chip, and waits for it to show as the active filter. */
export async function chooseStatusChip(page: Page, status: GlossaryTermUsageStatus) {
  const chip = statusChip(page, status);
  // A click before the page hydrates does nothing, so click until the chip is pressed.
  await vi.waitFor(async () => {
    if ((await chip.getAttribute("aria-pressed")) !== "true") {
      await chip.click();
    }
    expect(await chip.getAttribute("aria-pressed")).toBe("true");
  }, SETTLED);
}

/** The Filters toolbar button, whose name gains a count once a filter applies. */
export function filtersButton(page: Page) {
  return page
    .getByTestId("page-glossary")
    .getByRole("button", { name: new RegExp(`^${escapeRegExp(uiText(messages.filtersButton))}`) });
}

/** Opens the Filters dialog. */
export async function openFiltersDialog(page: Page) {
  return openDialog(page, filtersButton(page), uiText(messages.filtersTitle));
}

/** Picks a value in one of the Filters dialog's selects, by its label and the option's name. */
export async function pickFilter(dialog: Locator, label: MessageDescriptor, option: string) {
  const page = dialog.page();
  await dialog.getByRole("combobox", { name: uiText(label) }).click();
  const item = page.getByRole("option", { name: option, exact: true });
  await item.waitFor({ state: "visible", timeout: 10_000 });
  await item.click();
  await item.waitFor({ state: "hidden", timeout: 10_000 });
}

/** Opens the Filters dialog, picks these values, and applies them. */
export async function applyFilters(
  page: Page,
  choices: readonly { label: MessageDescriptor; option: string }[],
) {
  const dialog = await openFiltersDialog(page);
  for (const { label, option } of choices) {
    await pickFilter(dialog, label, option);
  }
  await dialog.getByRole("button", { name: uiText(messages.filtersApply), exact: true }).click();
  await dialog.waitFor({ state: "hidden", timeout: 10_000 });
}

/** The concept search box, opened from its toolbar button if it is closed. */
export async function openConceptSearch(page: Page) {
  const label = uiText(messages.searchConceptsLabel);
  const box = page.getByRole("searchbox", { name: label });
  const button = page.getByTestId("page-glossary").getByRole("button", { name: label });
  // A click before the page hydrates does nothing, so click until the box opens.
  await vi.waitFor(async () => {
    if (!(await box.isVisible()) && (await button.isVisible())) {
      await button.click();
    }
    expect(await box.isVisible()).toBe(true);
  }, SETTLED);
  return box;
}

/** Types a search into the concept search box, replacing what it held. */
export async function searchConcepts(page: Page, text: string) {
  const box = await openConceptSearch(page);
  await box.fill(text);
  return box;
}

/** The pager buttons under the table. */
export function pager(page: Page) {
  const root = page.getByTestId("page-glossary");
  return {
    previous: root.getByRole("button", { name: uiText(messages.previousPage), exact: true }),
    next: root.getByRole("button", { name: uiText(messages.nextPage), exact: true }),
  };
}

/**
 * How the glossary pages show a stored enum value, such as a status or a part of speech. These
 * labels are not messages: they mirror `readableEnumLabel` from the glossary term pickers, which
 * this file does not import because it is a client component module.
 */
export function enumLabel(value: string) {
  const label = value.replace(/_/g, " ");
  return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}` : label;
}

/** How the concept page shows a stored term status, as its `StatusLabel` does. */
export function storedStatusLabel(status: GlossaryTermStatus) {
  return enumLabel(status);
}

export function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
