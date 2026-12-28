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
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { deleteDialogMessages } from "@/components/ui/delete-dialog.messages";
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { conceptPictureMessages } from "@/packages/glossaries/showing-pictures/concept-picture.messages";
import { glossaryTermPropertyPickersMessages } from "@/packages/glossaries/describing-terms/glossary-term-property-pickers.messages";

import { e2eUrl } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  loginWithRole,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import { newE2eContext } from "../fixtures/context";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  addTermInLocale,
  conceptField,
  conceptPath,
  countConceptTermRows,
  escapeRegExp,
  expandTerm,
  expectPictureLoaded,
  failNextRequest,
  glossaryPath,
  goSvcGlossaryPath,
  isGoSvcCall,
  liveConceptIds,
  localeGroup,
  PNG_PICTURE,
  readConcept,
  recordGoSvcCalls,
  seedConcept,
  termText,
  translatableCheckbox,
  waitForText,
  type StoredConcept,
} from "../helpers/glossary-concept-fixture";
import {
  localIds,
  readGlossary,
  seedGlossary,
  type GlossaryContent,
} from "../helpers/library-fixture";
import { languageNameText, uiPattern, uiPrefix, uiText } from "../helpers/ui-text";

const messages = glossaryDetailPageContentMessages;
const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const DB_WAIT = { timeout: 30_000, interval: 500 };

const SOURCE = "en-US";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";

/** The control concept every glossary starts with, which no test may change. */
const CONTROL: GlossaryContent = {
  checkout: { [SOURCE]: "checkout", [FRENCH]: "paiement", [GERMAN]: "Kasse" },
};

const CART_SUBJECT = "E-commerce";
const CART_DEFINITION = "The list of items a shopper is about to buy.";

/** The cart concept as the edit tests seed it. */
const CART: StoredConcept = {
  primaryTerm: "cart",
  subject: CART_SUBJECT,
  definition: CART_DEFINITION,
  translatable: true,
  terms: [
    { locale: GERMAN, term: "Warenkorb", partOfSpeech: "", note: "" },
    { locale: SOURCE, term: "cart", partOfSpeech: "", note: "" },
    { locale: FRENCH, term: "panier", partOfSpeech: "", note: "" },
  ],
};

type Glossary = {
  identity: EmulatorIdentity;
  slug: string;
  glossaryId: string;
  controlConceptId: string;
};

/**
 * Signs in as a localization manager of a new workspace with a native English glossary that has
 * French and German terms and one control concept.
 */
async function startWithGlossary(page: Page): Promise<Glossary> {
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, {
    name: `Shop glossary ${Date.now()}`,
    sourceLocale: SOURCE,
    localeCoverage: [FRENCH, GERMAN],
    concepts: CONTROL,
  });
  const [controlConceptId] = await liveConceptIds(glossary.id);
  return {
    identity,
    slug: identity.organizationSlug,
    glossaryId: glossary.id,
    controlConceptId: controlConceptId!,
  };
}

/** Seeds the cart concept and opens its page. */
async function openSeededCart(page: Page, glossary: Glossary) {
  const conceptId = await seedConcept(glossary.glossaryId, CART);
  await openConcept(page, glossary, conceptId);
  return conceptId;
}

/** Opens a concept's page and waits for its terms. */
async function openConcept(page: Page, glossary: Glossary, conceptId: string) {
  await openPage(
    page,
    conceptPath(glossary.slug, glossary.glossaryId, conceptId),
    "page-glossary-concept",
  );
  await localeGroup(page, SOURCE).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function reloadConcept(page: Page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page
    .getByTestId("page-glossary-concept")
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await localeGroup(page, SOURCE).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

function saveChangesButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(glossaryConceptEditorMessages.saveChanges),
    exact: true,
  });
}

/** The part of speech picker of the first term in a locale's box. */
function partOfSpeechPicker(page: Page, locale: string) {
  const label = uiText(glossaryTermPropertyPickersMessages.partOfSpeechLabel);
  return localeGroup(page, locale)
    .getByRole("button", { name: new RegExp(`^${escapeRegExp(label)}:`) })
    .first();
}

/** The note of the first term in a locale's box. Open the term's details first. */
function termNote(page: Page, locale: string) {
  return localeGroup(page, locale).getByPlaceholder(
    uiText(glossaryConceptEditorMessages.termNotePlaceholder),
  );
}

/**
 * Fails unless the concept page shows exactly these fields and, per locale, these terms. Locales
 * not listed must have no box.
 */
async function expectConceptPage(page: Page, expected: StoredConcept) {
  expect(
    await conceptField(page, uiText(glossaryConceptEditorMessages.subjectLabel)).inputValue(),
  ).toBe(expected.subject);
  expect(
    await conceptField(page, uiText(glossaryConceptEditorMessages.definitionLabel)).inputValue(),
  ).toBe(expected.definition);
  expect(await translatableCheckbox(page).getAttribute("aria-checked")).toBe(
    String(expected.translatable),
  );
  for (const locale of [SOURCE, FRENCH, GERMAN]) {
    const term = expected.terms.find((candidate) => candidate.locale === locale);
    if (!term) {
      expect(await localeGroup(page, locale).count()).toBe(0);
      continue;
    }
    await localeGroup(page, locale).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    expect(await termText(page, locale).inputValue()).toBe(term.term);
  }
}

/** Fails unless the control concept and its terms are as they were seeded. */
async function expectControlUntouched(glossary: Glossary) {
  expect(await readConcept(glossary.controlConceptId)).toMatchObject({
    primaryTerm: "checkout",
    terms: [
      { locale: GERMAN, term: "Kasse" },
      { locale: SOURCE, term: "checkout" },
      { locale: FRENCH, term: "paiement" },
    ],
  });
}

/** Clicks Save changes and waits for go-svc to answer the concept update. */
async function saveConcept(page: Page, glossary: Glossary, conceptId: string) {
  const apiPath = goSvcGlossaryPath(glossary.slug, glossary.glossaryId, conceptId);
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => isGoSvcCall(candidate.request(), "PATCH", apiPath), {
      timeout: UI_TIMEOUT_MS,
    }),
    saveChangesButton(page).click(),
  ]);
  return response;
}

describe("glossary concepts and terms", () => {
  useE2eBrowser();

  // @journey term.concept
  it(
    "HL-1389: creates a cart concept with a subject, definition, translatable setting and French and German terms, and reopens it by ID",
    async () => {
      const page = getE2ePage();
      const glossary = await startWithGlossary(page);

      await openPage(
        page,
        conceptPath(glossary.slug, glossary.glossaryId, "new"),
        "page-glossary-concept",
      );
      await termText(page, SOURCE).fill("cart");
      await conceptField(page, uiText(glossaryConceptEditorMessages.subjectLabel)).fill(
        CART_SUBJECT,
      );
      await conceptField(page, uiText(glossaryConceptEditorMessages.definitionLabel)).fill(
        CART_DEFINITION,
      );
      const translatable = translatableCheckbox(page);
      expect(await translatable.getAttribute("aria-checked")).toBe("true");
      await translatable.click();
      expect(await translatable.getAttribute("aria-checked")).toBe("false");

      await addTermInLocale(page, FRENCH);
      await termText(page, FRENCH).fill("panier");
      await addTermInLocale(page, GERMAN);
      await termText(page, GERMAN).fill("Warenkorb");

      await page
        .getByRole("button", { name: uiText(glossaryConceptEditorMessages.saveTerm), exact: true })
        .click();
      await page.waitForURL((url) => /\/concepts\/(?!new$)[^/]+$/.test(url.pathname), {
        timeout: UI_TIMEOUT_MS,
      });
      const conceptId = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!);

      const expected: StoredConcept = { ...CART, translatable: false };
      await vi.waitFor(async () => {
        expect(await readConcept(conceptId)).toEqual(expected);
      }, DB_WAIT);

      // Reopen the concept by its ID in a fresh page load.
      await openConcept(page, glossary, conceptId);
      await expectConceptPage(page, expected);

      // The glossary lists the concept with a column per language.
      await openPage(page, glossaryPath(glossary.slug, glossary.glossaryId), "page-glossary");
      const table = page.getByTestId("page-glossary");
      for (const locale of [FRENCH, GERMAN]) {
        await table
          // The heading also names its menu.
          .getByRole("columnheader", { name: uiPrefix(languageNameText(locale)) })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      const row = table.getByRole("row").filter({ hasText: "panier" });
      await row.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await row.getByText("Warenkorb", { exact: true }).waitFor({ state: "visible" });

      expect((await liveConceptIds(glossary.glossaryId)).sort()).toEqual(
        [conceptId, glossary.controlConceptId].sort(),
      );
      await expectControlUntouched(glossary);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.concept.picture
  it(
    "adds a picture to a concept, replaces it and takes it away, each on Save",
    async () => {
      const page = getE2ePage();
      const glossary = await startWithGlossary(page);
      const conceptId = await openSeededCart(page, glossary);
      const picture = page.getByRole("button", {
        name: uiText(conceptPictureMessages.open, { name: "cart" }),
        exact: true,
      });
      const choosePicture = (name: string) =>
        page
          .getByTestId("page-glossary-concept")
          .locator('input[type="file"]')
          .setInputFiles({ name, mimeType: "image/png", buffer: PNG_PICTURE });
      const savedPicture = async () => {
        const [concept] = await db
          .select({ figure: schema.glossaryConcepts.figure })
          .from(schema.glossaryConcepts)
          .where(eq(schema.glossaryConcepts.id, conceptId));
        return concept!.figure;
      };

      await choosePicture("cart.png");
      await expectPictureLoaded(picture);
      // The concept takes the picture on Save, not before.
      expect(await savedPicture()).toBeNull();
      await saveConcept(page, glossary, conceptId);
      await vi.waitFor(async () => expect(await savedPicture()).toMatch(/^file_/), DB_WAIT);
      const first = await savedPicture();

      // Somebody who opens the page later sees it, and at full size.
      await openConcept(page, glossary, conceptId);
      await expectPictureLoaded(picture);
      await picture.click();
      const viewer = page.getByRole("dialog", { name: "cart", exact: true });
      await viewer.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.keyboard.press("Escape");
      await viewer.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });

      await choosePicture("other-cart.png");
      await saveConcept(page, glossary, conceptId);
      await vi.waitFor(async () => {
        const second = await savedPicture();
        expect(second).toMatch(/^file_/);
        expect(second).not.toBe(first);
      }, DB_WAIT);

      await page
        .getByRole("button", {
          name: uiText(glossaryConceptEditorMessages.removePicture),
          exact: true,
        })
        .click();
      await picture.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
      await saveConcept(page, glossary, conceptId);
      await vi.waitFor(async () => expect(await savedPicture()).toBeNull(), DB_WAIT);
      expect(await readConcept(conceptId)).toEqual(CART);
      await expectControlUntouched(glossary);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.concept.change
  it(
    "HL-1389: changes only the French text, part of speech and note, and keeps the German and source terms",
    async () => {
      const page = getE2ePage();
      const glossary = await startWithGlossary(page);
      const conceptId = await openSeededCart(page, glossary);
      const frenchNote = "Use for the shopping basket, not a trolley.";

      await termText(page, FRENCH).fill("panier d'achat");
      await partOfSpeechPicker(page, FRENCH).click();
      await page.getByRole("option", { name: "Noun", exact: true }).click();
      await expandTerm(localeGroup(page, FRENCH));
      await termNote(page, FRENCH).fill(frenchNote);

      const response = await saveConcept(page, glossary, conceptId);
      expect(response.status()).toBe(200);
      await waitForDone(page, doneMarkMessages.saved);

      const expected: StoredConcept = {
        ...CART,
        terms: [
          CART.terms[0]!,
          CART.terms[1]!,
          { locale: FRENCH, term: "panier d'achat", partOfSpeech: "noun", note: frenchNote },
        ],
      };
      await vi.waitFor(async () => {
        expect(await readConcept(conceptId)).toEqual(expected);
      }, DB_WAIT);

      await reloadConcept(page);
      await expectConceptPage(page, expected);
      expect(await partOfSpeechPicker(page, FRENCH).getAttribute("aria-label")).toMatch(/Noun$/);
      expect(await partOfSpeechPicker(page, GERMAN).getAttribute("aria-label")).not.toMatch(
        /Noun$/,
      );
      await expandTerm(localeGroup(page, FRENCH));
      expect(await termNote(page, FRENCH).inputValue()).toBe(frenchNote);

      expect((await liveConceptIds(glossary.glossaryId)).sort()).toEqual(
        [conceptId, glossary.controlConceptId].sort(),
      );
      await expectControlUntouched(glossary);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.concept.change
  it(
    "HL-1389: removes the French term and keeps the concept, then deleting the concept removes its other terms",
    async () => {
      const page = getE2ePage();
      const glossary = await startWithGlossary(page);
      const conceptId = await openSeededCart(page, glossary);

      await expandTerm(localeGroup(page, FRENCH));
      await localeGroup(page, FRENCH)
        .getByRole("button", {
          name: uiText(glossaryConceptEditorMessages.deleteTerm),
          exact: true,
        })
        .click();
      // The row stays until Save, with Undo.
      await localeGroup(page, FRENCH)
        .getByText(uiText(glossaryConceptEditorMessages.termRemovedOnSave), { exact: true })
        .waitFor({ state: "visible" });

      const response = await saveConcept(page, glossary, conceptId);
      expect(response.status()).toBe(200);
      await waitForDone(page, doneMarkMessages.saved);
      await localeGroup(page, FRENCH).waitFor({ state: "detached" });

      const withoutFrench: StoredConcept = {
        ...CART,
        terms: CART.terms.filter((term) => term.locale !== FRENCH),
      };
      await vi.waitFor(async () => {
        expect(await readConcept(conceptId)).toEqual(withoutFrench);
      }, DB_WAIT);
      await reloadConcept(page);
      await expectConceptPage(page, withoutFrench);

      // The concept's delete button asks first.
      await page
        .getByRole("button", {
          name: uiText(glossaryConceptEditorMessages.deleteConcept),
          exact: true,
        })
        .click();
      await page
        .getByRole("alertdialog", {
          name: uiPattern(glossaryConceptEditorMessages.confirmDeleteConceptTitle),
        })
        .getByRole("button", {
          name: uiText(glossaryConceptEditorMessages.deleteConcept),
          exact: true,
        })
        .click();
      await waitForText(page, uiText(glossaryConceptEditorMessages.conceptDeleted));
      await page.waitForURL((url) => url.pathname.endsWith(`/glossaries/${glossary.glossaryId}`), {
        timeout: UI_TIMEOUT_MS,
      });

      expect(await readConcept(conceptId)).toBeNull();
      expect(await countConceptTermRows(conceptId)).toBe(0);
      expect(await liveConceptIds(glossary.glossaryId)).toEqual([glossary.controlConceptId]);
      expect(await readGlossary(glossary.glossaryId)).toEqual(CONTROL);

      await page.goto(e2eUrl(conceptPath(glossary.slug, glossary.glossaryId, conceptId)), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      // The page retries a failed request a few times before it gives up.
      await page
        .getByText(uiText(messages.notFound), { exact: true })
        .waitFor({ state: "visible", timeout: 60_000 });
      await expectControlUntouched(glossary);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.concept.refused
  it(
    "HL-1389: blocks saving a blank or whitespace-only source term, then saves one concept",
    async () => {
      const page = getE2ePage();
      const glossary = await startWithGlossary(page);
      const creates = recordGoSvcCalls(
        page,
        "POST",
        `${goSvcGlossaryPath(glossary.slug, glossary.glossaryId)}/concepts`,
      );

      try {
        await openPage(
          page,
          conceptPath(glossary.slug, glossary.glossaryId, "new"),
          "page-glossary-concept",
        );
        const save = page.getByRole("button", {
          name: uiText(glossaryConceptEditorMessages.saveTerm),
          exact: true,
        });
        await conceptField(page, uiText(glossaryConceptEditorMessages.subjectLabel)).fill(
          CART_SUBJECT,
        );
        await addTermInLocale(page, FRENCH);
        await termText(page, FRENCH).fill("liste de souhaits");

        // A blank source term.
        expect(await termText(page, SOURCE).inputValue()).toBe("");
        expect(await save.isDisabled()).toBe(true);

        // A source term of spaces only.
        await termText(page, SOURCE).fill("   ");
        expect(await save.isDisabled()).toBe(true);
        expect(creates.calls).toEqual([]);

        await termText(page, SOURCE).fill("wishlist");
        expect(await save.isDisabled()).toBe(false);
        await save.click();
        await page.waitForURL((url) => /\/concepts\/(?!new$)[^/]+$/.test(url.pathname), {
          timeout: UI_TIMEOUT_MS,
        });
        const conceptId = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!);

        // Nothing is left to save on the new concept's page.
        await saveChangesButton(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await saveChangesButton(page).isDisabled()).toBe(true);
        expect(creates.calls).toHaveLength(1);
        expect(await liveConceptIds(glossary.glossaryId, "wishlist")).toEqual([conceptId]);
        expect(await readConcept(conceptId)).toEqual({
          primaryTerm: "wishlist",
          subject: CART_SUBJECT,
          definition: "",
          translatable: true,
          terms: [
            { locale: SOURCE, term: "wishlist", partOfSpeech: "", note: "" },
            { locale: FRENCH, term: "liste de souhaits", partOfSpeech: "", note: "" },
          ],
        });
        expect((await liveConceptIds(glossary.glossaryId)).sort()).toEqual(
          [conceptId, glossary.controlConceptId].sort(),
        );
      } finally {
        creates.stop();
      }
      await expectControlUntouched(glossary);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.concept.change
  it(
    "HL-1389: cancelling the term removal and the concept deletion keeps the full record",
    async () => {
      const page = getE2ePage();
      const glossary = await startWithGlossary(page);
      const conceptId = await openSeededCart(page, glossary);
      const writes = recordGoSvcCalls(
        page,
        "DELETE",
        goSvcGlossaryPath(glossary.slug, glossary.glossaryId, conceptId),
      );

      try {
        // Take the French term's removal back.
        await expandTerm(localeGroup(page, FRENCH));
        await localeGroup(page, FRENCH)
          .getByRole("button", {
            name: uiText(glossaryConceptEditorMessages.deleteTerm),
            exact: true,
          })
          .click();
        await localeGroup(page, FRENCH)
          .getByRole("button", {
            name: uiText(glossaryConceptEditorMessages.undoRemoveTerm, { term: "panier" }),
            exact: true,
          })
          .click();
        expect(await termText(page, FRENCH).inputValue()).toBe("panier");
        expect(await saveChangesButton(page).isDisabled()).toBe(true);

        await reloadConcept(page);
        await expectConceptPage(page, CART);
        expect(await readConcept(conceptId)).toEqual(CART);

        // Cancel the concept's deletion.
        await page
          .getByRole("button", {
            name: uiText(glossaryConceptEditorMessages.deleteConcept),
            exact: true,
          })
          .click();
        const confirmConcept = page.getByRole("alertdialog", {
          name: uiPattern(glossaryConceptEditorMessages.confirmDeleteConceptTitle),
        });
        await confirmConcept
          .getByRole("button", { name: uiText(deleteDialogMessages.cancel), exact: true })
          .click();
        await confirmConcept.waitFor({ state: "hidden" });
        expect(new URL(page.url()).pathname).toMatch(new RegExp(`/concepts/${conceptId}$`));

        await reloadConcept(page);
        await expectConceptPage(page, CART);
        expect(writes.calls).toEqual([]);
      } finally {
        writes.stop();
      }

      expect(await readConcept(conceptId)).toEqual(CART);
      expect((await liveConceptIds(glossary.glossaryId)).sort()).toEqual(
        [conceptId, glossary.controlConceptId].sort(),
      );
      await expectControlUntouched(glossary);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.concept.refused
  it(
    "HL-1389: a failed save shows an error, leaves no partial edit for another session, and a retry saves the edit",
    async () => {
      const page = getE2ePage();
      const glossary = await startWithGlossary(page);
      const conceptId = await openSeededCart(page, glossary);
      const failure = "E2E: the concept save failed on purpose";
      const edited: StoredConcept = {
        ...CART,
        subject: "Checkout",
        terms: [
          { locale: GERMAN, term: "Einkaufswagen", partOfSpeech: "", note: "" },
          CART.terms[1]!,
          { locale: FRENCH, term: "panier d'achat", partOfSpeech: "", note: "" },
        ],
      };

      await conceptField(page, uiText(glossaryConceptEditorMessages.subjectLabel)).fill(
        edited.subject,
      );
      await termText(page, FRENCH).fill("panier d'achat");
      await termText(page, GERMAN).fill("Einkaufswagen");

      const route = await failNextRequest(
        page,
        "PATCH",
        goSvcGlossaryPath(glossary.slug, glossary.glossaryId, conceptId),
        failure,
      );
      try {
        const refused = await saveConcept(page, glossary, conceptId);
        expect(refused.status()).toBe(500);
        await waitForText(page, failure);
        // The edits stay on the page for a retry.
        expect(await termText(page, FRENCH).inputValue()).toBe("panier d'achat");
        expect(await termText(page, GERMAN).inputValue()).toBe("Einkaufswagen");
        expect(await readConcept(conceptId)).toEqual(CART);

        // Another session sees the concept as it was.
        const browser = page.context().browser();
        if (!browser) {
          throw new Error("The E2E page has no browser to open another session in");
        }
        const otherContext = await newE2eContext(browser);
        try {
          const otherPage = await otherContext.newPage();
          await loginAsIdentity(otherPage, glossary.identity);
          await openConcept(otherPage, glossary, conceptId);
          await expectConceptPage(otherPage, CART);
        } finally {
          await otherContext.close();
        }

        const saved = await saveConcept(page, glossary, conceptId);
        expect(saved.status()).toBe(200);
      } finally {
        await route.remove();
      }
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(async () => {
        expect(await readConcept(conceptId)).toEqual(edited);
      }, DB_WAIT);

      await reloadConcept(page);
      await expectConceptPage(page, edited);
      expect((await liveConceptIds(glossary.glossaryId)).sort()).toEqual(
        [conceptId, glossary.controlConceptId].sort(),
      );
      await expectControlUntouched(glossary);
    },
    TEST_TIMEOUT_MS,
  );
});
