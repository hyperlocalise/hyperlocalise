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
import { glossaryConceptEditorMessages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import type { Locator, Page, Request, Route } from "playwright";
import { expect, vi } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import { uiPattern, uiText } from "./ui-text";

const messages = glossaryDetailPageContentMessages;

/** A term as the concept page edits it. */
export type ConceptTerm = {
  locale: string;
  term: string;
  partOfSpeech?: string;
  note?: string;
};

/** A term to seed: what the concept page edits, plus its usage status, ban and review state. */
export type SeedConceptTerm = ConceptTerm & {
  /**
   * `preferred` (the column default), `admitted`, `draft`, `not_recommended` or `obsolete`. The
   * editor's glossary guidance counts `not_recommended` and `obsolete` as banned.
   */
  status?: string;
  /** The `forbidden` column: bans the term whatever its status (see `isBannedGlossaryTerm`). */
  forbidden?: boolean;
  /** `approved` (the column default) or `suggested` for an agent suggestion. */
  reviewStatus?: string;
};

/** A concept and its terms as stored, terms sorted by locale and text. */
export type StoredConcept = {
  primaryTerm: string;
  subject: string;
  definition: string;
  translatable: boolean;
  terms: Required<ConceptTerm>[];
};

/** Adds a concept with these fields and terms to a glossary. */
export async function seedConcept(
  glossaryId: string,
  input: {
    primaryTerm: string;
    subject?: string;
    definition?: string;
    note?: string;
    translatable?: boolean;
    terms: SeedConceptTerm[];
  },
) {
  const [concept] = await db
    .insert(schema.glossaryConcepts)
    .values({
      glossaryId,
      primaryTerm: input.primaryTerm,
      subject: input.subject ?? "",
      definition: input.definition ?? "",
      note: input.note ?? "",
      translatable: input.translatable ?? true,
    })
    .returning({ id: schema.glossaryConcepts.id });
  await db.insert(schema.glossaryTerms).values(
    input.terms.map((term) => ({
      glossaryId,
      conceptId: concept!.id,
      locale: term.locale,
      term: term.term,
      sourceTerm: term.term,
      targetTerm: term.term,
      partOfSpeech: term.partOfSpeech ?? "",
      note: term.note ?? "",
      // Left out, the columns keep their defaults: preferred, allowed and approved.
      ...(term.status === undefined ? {} : { status: term.status }),
      ...(term.forbidden === undefined ? {} : { forbidden: term.forbidden }),
      ...(term.reviewStatus === undefined ? {} : { reviewStatus: term.reviewStatus }),
    })),
  );
  return concept!.id;
}

/** A live concept and its live terms, or `null` when it is gone. */
export async function readConcept(conceptId: string): Promise<StoredConcept | null> {
  const [concept] = await db
    .select({
      primaryTerm: schema.glossaryConcepts.primaryTerm,
      subject: schema.glossaryConcepts.subject,
      definition: schema.glossaryConcepts.definition,
      translatable: schema.glossaryConcepts.translatable,
    })
    .from(schema.glossaryConcepts)
    .where(
      and(eq(schema.glossaryConcepts.id, conceptId), isNull(schema.glossaryConcepts.archivedAt)),
    );
  if (!concept) {
    return null;
  }
  const terms = await db
    .select({
      locale: schema.glossaryTerms.locale,
      term: schema.glossaryTerms.term,
      partOfSpeech: schema.glossaryTerms.partOfSpeech,
      note: schema.glossaryTerms.note,
    })
    .from(schema.glossaryTerms)
    .where(
      and(eq(schema.glossaryTerms.conceptId, conceptId), isNull(schema.glossaryTerms.archivedAt)),
    )
    .orderBy(asc(schema.glossaryTerms.locale), asc(schema.glossaryTerms.term));
  return {
    ...concept,
    terms: terms.map((term) => ({
      locale: term.locale ?? "",
      term: term.term ?? "",
      partOfSpeech: term.partOfSpeech,
      note: term.note,
    })),
  };
}

/** How many term rows a concept has, archived ones included. */
export async function countConceptTermRows(conceptId: string) {
  const [row] = await db
    .select({ total: count() })
    .from(schema.glossaryTerms)
    .where(eq(schema.glossaryTerms.conceptId, conceptId));
  return row?.total ?? 0;
}

/** How many term rows a glossary has, archived ones included. */
export async function countGlossaryTermRows(glossaryId: string) {
  const [row] = await db
    .select({ total: count() })
    .from(schema.glossaryTerms)
    .where(eq(schema.glossaryTerms.glossaryId, glossaryId));
  return row?.total ?? 0;
}

/** The ids of a glossary's live concepts, optionally only those with this primary term. */
export async function liveConceptIds(glossaryId: string, primaryTerm?: string) {
  const rows = await db
    .select({ id: schema.glossaryConcepts.id })
    .from(schema.glossaryConcepts)
    .where(
      and(
        eq(schema.glossaryConcepts.glossaryId, glossaryId),
        isNull(schema.glossaryConcepts.archivedAt),
        primaryTerm === undefined
          ? undefined
          : eq(schema.glossaryConcepts.primaryTerm, primaryTerm),
      ),
    );
  return rows.map((row) => row.id);
}

/** A glossary's stored name, description and source locale, or `null` when it is gone. */
export async function readGlossaryRow(glossaryId: string) {
  const [row] = await db
    .select({
      name: schema.glossaries.name,
      description: schema.glossaries.description,
      sourceLocale: schema.glossaries.sourceLocale,
    })
    .from(schema.glossaries)
    .where(eq(schema.glossaries.id, glossaryId));
  return row ?? null;
}

/** The ids of a workspace's glossaries, optionally only those with this name. */
export async function glossaryIdsInWorkspace(organizationId: string, name?: string) {
  const rows = await db
    .select({ id: schema.glossaries.id })
    .from(schema.glossaries)
    .where(
      and(
        eq(schema.glossaries.organizationId, organizationId),
        name === undefined ? undefined : eq(schema.glossaries.name, name),
      ),
    );
  return rows.map((row) => row.id);
}

export function glossaryPath(organizationSlug: string, glossaryId: string) {
  return organizationPath(organizationSlug, `/glossaries/${glossaryId}`);
}

/** One pixel. */
export const PNG_PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** Waits until the browser has drawn a concept's picture, found by the button that opens it. */
export async function expectPictureLoaded(picture: Locator) {
  await vi.waitFor(
    async () =>
      expect(
        await picture
          .locator("img")
          .evaluate((image) => (image as HTMLImageElement).naturalWidth, null, { timeout: 5_000 }),
      ).toBeGreaterThan(0),
    { timeout: 30_000, interval: 500 },
  );
}

export function conceptPath(organizationSlug: string, glossaryId: string, conceptId: string) {
  return organizationPath(organizationSlug, `/glossaries/${glossaryId}/concepts/${conceptId}`);
}

/** The go-svc API path the browser calls for a glossary, or for one of its concepts. */
export function goSvcGlossaryPath(
  organizationSlug: string,
  glossaryId: string,
  conceptId?: string,
) {
  const base = `/v1/orgs/${organizationSlug}/glossaries/${glossaryId}`;
  return conceptId ? `${base}/concepts/${conceptId}` : base;
}

/**
 * Answers the next `method` request to the go-svc path with a 500 and this message, and lets the
 * others through. Call `remove` once the test no longer needs the route.
 */
export async function failNextRequest(page: Page, method: string, path: string, message: string) {
  const matches = (url: URL) => url.pathname.endsWith(path);
  let failed = false;
  const handler = async (route: Route) => {
    if (failed || route.request().method() !== method) {
      return route.fallback();
    }
    failed = true;
    await route.fulfill({
      status: 500,
      headers: { "access-control-allow-origin": "*" },
      json: { error: "internal_error", message },
    });
  };
  await page.route(matches, handler);
  return { remove: () => page.unroute(matches, handler) };
}

/** Whether a request is a `method` call to a go-svc path that ends with `path`. */
export function isGoSvcCall(request: Request, method: string, path: string) {
  return request.method() === method && new URL(request.url()).pathname.endsWith(path);
}

/** Records the `method` calls to a go-svc path until `stop`. */
export function recordGoSvcCalls(page: Page, method: string, path: string) {
  const calls: string[] = [];
  const listener = (request: Request) => {
    if (isGoSvcCall(request, method, path)) {
      calls.push(request.url());
    }
  };
  page.on("request", listener);
  return { calls, stop: () => page.off("request", listener) };
}

/** The concept page's box of terms in one locale. */
export function localeGroup(page: Page, locale: string) {
  return page.getByTestId(`glossary-concept-locale-${locale}`);
}

/** The text box of the first term in a locale's box. */
export function termText(page: Page, locale: string) {
  return localeGroup(page, locale).getByRole("textbox").first();
}

/** Picks "Delete concept" from the menu in the header of the concept page, which asks first. */
export async function pickDeleteConcept(page: Page) {
  await page
    .getByRole("button", { name: uiPattern(glossaryConceptEditorMessages.moreActions) })
    .click();
  await page
    .getByRole("menuitem", {
      name: uiText(glossaryConceptEditorMessages.deleteConcept),
      exact: true,
    })
    .click();
}

/** A labelled concept field on the concept page, such as the subject. */
export function conceptField(page: Page, label: string) {
  const concept = page.getByTestId("page-glossary-concept");
  return concept.getByRole("textbox", { name: label, exact: true });
}

/** The concept's "translatable" checkbox. */
export function translatableCheckbox(page: Page) {
  return page
    .getByTestId("page-glossary-concept")
    .locator("label")
    .filter({ hasText: uiText(glossaryConceptEditorMessages.translatableLabel) })
    .getByRole("checkbox");
}

/** Adds a term box in this locale through the page's "Add term" language picker. */
export async function addTermInLocale(page: Page, locale: string) {
  const dialog = await openDialog(
    page,
    page
      .getByTestId("page-glossary-concept")
      .getByRole("button", { name: uiText(glossaryConceptEditorMessages.addTerm), exact: true })
      .first(),
    uiText(glossaryConceptEditorMessages.chooseTermLanguage),
  );
  await dialog.getByRole("button", { name: new RegExp(`${escapeRegExp(locale)}$`) }).click();
  await dialog.waitFor({ state: "hidden" });
  await localeGroup(page, locale).waitFor({ state: "visible" });
}

/** Opens the details of the first term in a locale's box. */
export async function expandTerm(group: Locator) {
  await group
    .getByRole("button", { name: uiText(glossaryConceptEditorMessages.expandTerm), exact: true })
    .first()
    .click();
}

/** Waits for a notification or other text that the app shows. */
export async function waitForText(page: Page, text: string, timeout = 30_000) {
  await page.getByText(text, { exact: true }).first().waitFor({ state: "visible", timeout });
}

/**
 * Adds a concept with only a source term on the new concept page, and waits for its page.
 * Returns the new concept's id.
 */
export async function addConceptInApp(
  page: Page,
  organizationSlug: string,
  glossaryId: string,
  sourceLocale: string,
  sourceTerm: string,
) {
  await openPage(page, conceptPath(organizationSlug, glossaryId, "new"), "page-glossary-concept");
  await termText(page, sourceLocale).fill(sourceTerm);
  await page
    .getByRole("button", { name: uiText(glossaryConceptEditorMessages.saveTerm), exact: true })
    .click();
  await page.waitForURL((url) => /\/concepts\/(?!new$)[^/]+$/.test(url.pathname), {
    timeout: 30_000,
  });
  return decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!);
}

export function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
