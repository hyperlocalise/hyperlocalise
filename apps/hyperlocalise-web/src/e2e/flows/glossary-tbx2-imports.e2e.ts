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
/**
 * A TBX 2 termbase, as other terminology tools export it, imported twice in the app and through the
 * public API: each term keeps its status, its forbidden flag and its review status, and nothing
 * doubles.
 */
import { glossaryImportMessages } from "@/packages/glossaries/exchanging-terms/glossary-import.messages";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { contentEditorGlossaryChecksMessages as checks } from "../../packages/content-editor/using-glossaries/glossary-checks.messages";
import { glossaryConceptCardMessages } from "../../packages/content-editor/using-glossaries/glossary-concept-card.messages";

import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import {
  conceptCard,
  expectQaCheck,
  expectTermStatus,
  openEditorTool,
} from "../helpers/editor-glossary-tm-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import {
  exportInApp,
  glossaryMimeType,
  glossaryPath,
  importConceptsButton,
  importFileInApp,
  previewFileInApp,
  readGlossaryConcepts,
  readTermStates,
  UI_WAIT,
  waitForInterchangeRun,
} from "../helpers/glossary-interchange-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { createTeam, localIds, moveToTeam, seedGlossary } from "../helpers/library-fixture";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const messages = glossaryDetailPageContentMessages;
const TEST_TIMEOUT_MS = 300_000;

// ---------------------------------------------------------------------------------------------
// The termbase
// ---------------------------------------------------------------------------------------------

type Tbx2Term = {
  locale: string;
  term: string;
  status: "Approved" | "New";
  preferred?: boolean;
  forbidden?: boolean;
};

/** A TBX 2 file with these concepts. Their ids are numbers of the other tool, not ours. */
function tbx2File(concepts: readonly (readonly Tbx2Term[])[]) {
  const entries = concepts.map((terms, index) => {
    const languages = terms.map(
      ({ locale, term, status, preferred = false, forbidden = false }) => `
        <langSet xml:lang="${locale}">
          <tig>
            <term>${term}</term>
            <termNote type="status">${status}</termNote>
            <termNote type="preferred">${preferred}</termNote>
            <termNote type="forbidden">${forbidden}</termNote>
          </tig>
        </langSet>`,
    );
    return `
      <termEntry id="${7001 + index}">${languages.join("")}
      </termEntry>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<martif type="TBX-Basic" xml:lang="en">
  <martifHeader><fileDesc><sourceDesc><p>Invented termbase</p></sourceDesc></fileDesc></martifHeader>
  <text>
    <body>${entries.join("")}
    </body>
  </text>
</martif>`;
}

const PANIER = "panier";

/** `cart` with an approved, a forbidden and a short-code term, and `voucher` with a new one. */
function shopTermbase(cartInFrench = PANIER) {
  return tbx2File([
    [
      { locale: "en-US", term: "cart", status: "Approved", preferred: true },
      { locale: "fr-FR", term: cartInFrench, status: "Approved", preferred: true },
      { locale: "fr-FR", term: "chariot", status: "Approved", forbidden: true },
      // The glossary has German as `de-DE`.
      { locale: "de", term: "Warenkorb", status: "Approved" },
    ],
    [
      { locale: "en-US", term: "voucher", status: "Approved" },
      { locale: "fr-FR", term: "coupon", status: "New" },
    ],
  ]);
}

/** What the glossary holds after a manager imports `shopTermbase()`, however often. */
const SHOP_TERMS = [
  [
    "de-DE: Warenkorb | admitted | approved",
    "en-US: cart | preferred | approved",
    "fr-FR: chariot | admitted, forbidden | approved",
    "fr-FR: panier | preferred | approved",
  ],
  ["en-US: voucher | admitted | approved", "fr-FR: coupon | draft | proposed"],
];

/** `SHOP_TERMS` with every term waiting for a manager's review. */
const PROPOSED_SHOP_TERMS = SHOP_TERMS.map((terms) =>
  terms.map((term) => term.replace(/approved$/, "proposed")),
);

// ---------------------------------------------------------------------------------------------
// Importing
// ---------------------------------------------------------------------------------------------

async function signInAsOwner() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  return { page, identity, ...(await localIds(identity)) };
}

/** An empty English glossary with French and German. */
function seedShopGlossary(organizationId: string, teamId?: string) {
  return seedGlossary(organizationId, { localeCoverage: ["fr-FR", "de-DE"], teamId });
}

/** A TBX file for the import page's file picker. */
function tbxUpload(tbx: string | Buffer) {
  return { name: "termbase.tbx", mimeType: glossaryMimeType("tbx"), buffer: Buffer.from(tbx) };
}

/** Imports a TBX file with Merge from the glossary's page, and waits until it is done. */
async function mergeInApp(
  page: Page,
  { organizationSlug }: EmulatorIdentity,
  glossaryId: string,
  tbx: string | Buffer,
) {
  await openPage(page, glossaryPath(organizationSlug, glossaryId), "page-glossary");
  const { run } = await importFileInApp(
    page,
    glossaryImportMessages.importModeMerge,
    tbxUpload(tbx),
  );
  expect(run).toMatchObject({ status: "completed", format: "tbx", mode: "merge" });
}

/** Imports a TBX file through the public API with its default options, and waits until it is done. */
async function importThroughApi(secret: string, glossaryId: string, tbx: string) {
  const form = new FormData();
  form.set("file", new Blob([tbx], { type: glossaryMimeType("tbx") }), "termbase.tbx");
  const { import: report } = await publicApiJson<{ import: { id: string } }>(
    secret,
    `/v1/glossaries/${glossaryId}/import`,
    202,
    { method: "POST", body: form },
  );
  expect(await waitForInterchangeRun(report.id)).toMatchObject({
    status: "completed",
    format: "tbx",
    mode: "merge",
  });
}

/** Concept ids with their terms, sorted: equal lists mean the same concepts, none added. */
async function conceptsById(glossaryId: string) {
  const concepts = await readGlossaryConcepts(glossaryId);
  return concepts
    .map(({ conceptId, terms }) => [
      conceptId,
      ...terms.map(({ locale, term }) => `${locale}: ${term}`).sort(),
    ])
    .sort((left, right) => (left[0]! < right[0]! ? -1 : 1));
}

describe("TBX 2 termbase imports", () => {
  useE2eBrowser();

  // @journey term.import.tbx
  it(
    "keeps every term's status and forbidden flag in the app, and finds nothing to add the second time",
    async () => {
      const { page, identity, organizationId } = await signInAsOwner();
      const glossary = await seedShopGlossary(organizationId);

      await mergeInApp(page, identity, glossary.id, shopTermbase());
      expect(await readTermStates(glossary.id)).toEqual(SHOP_TERMS);
      const first = await conceptsById(glossary.id);

      // The preview finds nothing to change, so there is nothing to import.
      await openPage(page, glossaryPath(identity.organizationSlug, glossary.id), "page-glossary");
      const { preview } = await previewFileInApp(
        page,
        glossaryImportMessages.importModeMerge,
        tbxUpload(shopTermbase()),
      );
      expect(preview).toMatchObject({
        status: "completed",
        counts: { new: 0, updated: 0, unchanged: 2, skipped: 0 },
      });
      const importButton = importConceptsButton(page);
      await importButton.waitFor({ state: "visible", ...UI_WAIT });
      expect(await importButton.isDisabled()).toBe(true);
      expect(await readTermStates(glossary.id)).toEqual(SHOP_TERMS);
      expect(await conceptsById(glossary.id)).toEqual(first);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.tbx
  it(
    "does the same through the public API with its default options",
    async () => {
      const { page, identity, organizationId } = await signInAsOwner();
      const glossary = await seedShopGlossary(organizationId);
      const { secret } = await createApiKey(page, identity);

      await importThroughApi(secret, glossary.id, shopTermbase());
      expect(await readTermStates(glossary.id)).toEqual(SHOP_TERMS);
      const first = await conceptsById(glossary.id);

      await importThroughApi(secret, glossary.id, shopTermbase());
      expect(await readTermStates(glossary.id)).toEqual(SHOP_TERMS);
      expect(await conceptsById(glossary.id)).toEqual(first);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.tbx
  it(
    "carries statuses, forbidden flags and reviews into a new glossary through a TBX export",
    async () => {
      const { page, identity, organizationId } = await signInAsOwner();
      const glossary = await seedShopGlossary(organizationId);
      const copy = await seedShopGlossary(organizationId);
      await mergeInApp(page, identity, glossary.id, shopTermbase());

      await openPage(page, glossaryPath(identity.organizationSlug, glossary.id), "page-glossary");
      const { file } = await exportInApp(page, "tbx", "complete");
      await mergeInApp(page, identity, copy.id, file.body);

      expect(await readTermStates(copy.id)).toEqual(SHOP_TERMS);
      // The original is only read.
      expect(await readTermStates(glossary.id)).toEqual(SHOP_TERMS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.tbx
  it(
    "adds a corrected term to its concept instead of a second concept",
    async () => {
      const { page, identity, organizationId } = await signInAsOwner();
      const glossary = await seedShopGlossary(organizationId);
      await mergeInApp(page, identity, glossary.id, shopTermbase());
      const before = await conceptsById(glossary.id);

      await mergeInApp(page, identity, glossary.id, shopTermbase("panier d\u2019achat"));

      const [cart, voucher] = SHOP_TERMS;
      expect(await readTermStates(glossary.id)).toEqual([
        [...cart!, "fr-FR: panier d\u2019achat | preferred | approved"].sort(),
        voucher,
      ]);
      const after = await conceptsById(glossary.id);
      expect(after.map(([id]) => id)).toEqual(before.map(([id]) => id));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.tbx
  it(
    "flags the forbidden term in the editor when a translation uses it",
    async () => {
      const { page, identity } = await signInAsOwner();
      const ADD_TO_CART = "Add to cart";
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "shop.cart", sourceText: ADD_TO_CART },
      ]);
      const glossary = await seedShopGlossary(project.organizationId);
      await attachGlossary(project, glossary.id);
      await mergeInApp(page, identity, glossary.id, shopTermbase());

      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, ADD_TO_CART);
      await openRow(row);
      await openEditorTool(page, "glossary");
      const card = conceptCard(page, "cart");
      await card.waitFor({ state: "visible", ...UI_WAIT });
      await expectTermStatus(card, PANIER, uiText(glossaryConceptCardMessages.glossaryPreferred));
      await expectTermStatus(
        card,
        "chariot",
        uiText(glossaryConceptCardMessages.glossaryNotRecommended),
      );

      await openEditorTool(page, "qa");
      await typeTranslation(page, row, "Ajouter au chariot");
      await expectQaCheck(page, uiText(checks.forbiddenTermMessage, { term: "chariot" }));
      await typeTranslation(page, row, "Ajouter au panier");
      await expectQaCheck(page, uiText(checks.compliancePassMessage));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.import.tbx.roles
  it(
    "leaves every term for review when a translator imports the file, also the second time",
    async () => {
      const { page, identity, organizationId } = await signInAsOwner();
      const teamId = await createTeam(organizationId, "Shop team");
      const glossary = await seedShopGlossary(organizationId, teamId);
      const translator = await addTeammate(identity, organizationId, "translator", {
        firstName: "Tala",
        lastName: "Translator",
      });
      await switchTo(page, translator);
      // After the first sign-in, which may add the person to the default team.
      await moveToTeam(translator.userId, teamId);
      // The app offers imports to managers only. A translator can import with an API key.
      const { secret } = await createApiKey(page, translator.identity);

      await importThroughApi(secret, glossary.id, shopTermbase());
      expect(await readTermStates(glossary.id)).toEqual(PROPOSED_SHOP_TERMS);

      // The file says Approved for terms that now wait for review.
      await importThroughApi(secret, glossary.id, shopTermbase());
      expect(await readTermStates(glossary.id)).toEqual(PROPOSED_SHOP_TERMS);
    },
    TEST_TIMEOUT_MS,
  );
});
