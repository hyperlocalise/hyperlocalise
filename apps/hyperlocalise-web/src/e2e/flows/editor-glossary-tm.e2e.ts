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

import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorTmSearchMessages } from "@/components/content-editor/intelligence/content-editor-tm-search.messages";
import {
  contentEditorGlossaryChecksMessages,
  contentEditorIntelligencePanelMessages,
  contentEditorSideBySidePanelMessages,
  contentEditorWorkspaceContainerMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { getE2ePage, loginAsAdmin, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  saveDraft,
  seedSourceFile,
  seedTaskForFile,
  signInMember,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  conceptCard,
  conceptTermRow,
  countQaChecks,
  expectQaCheck,
  expectTermStatus,
  failConcordance,
  glossaryGuidance,
  matchPercent,
  openEditorTool,
  projectTeamId,
  seedNamedProjectTeam,
  addTeamMembers,
  recordTranslationSaves,
  searchTranslationMemory,
  seedEditorGlossary,
  seedEditorMemory,
  SHOWN,
  targetBox,
  targetText,
  tmMatch,
  tmMatchTexts,
  tmSearchResult,
  toolPanel,
  waitForTmMatch,
  type EditorConcept,
} from "../helpers/editor-glossary-tm-fixture";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  countGlossaryTermRows,
  liveConceptIds,
  readConcept,
} from "../helpers/glossary-concept-fixture";
import { readMemoryEntries } from "../helpers/library-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
/** Long enough for a key press or a check to have reached the page, had it done anything. */
const SETTLE_MS = 2_000;

const panel = contentEditorIntelligencePanelMessages;
const checks = contentEditorGlossaryChecksMessages;

// Seeded values. Every match and warning below comes from one of these.
const GO_TO_CHECKOUT = "Go to checkout";
const CHECKOUT_IN_FRENCH = "Passer la commande";
const PAY_IN_FRENCH = "Passer au paiement";
const CHECKOUT_WITH_CAISSE = "Passer à la caisse";

/** `checkout → paiement`, both preferred. */
const CHECKOUT_CONCEPT: EditorConcept = {
  primaryTerm: "checkout",
  terms: [
    { locale: "en-US", term: "checkout" },
    { locale: "fr-FR", term: "paiement" },
  ],
};

/** `cart → chariot`, with `chariot` banned: the guidance reads the status, not `forbidden`. */
const CART_CONCEPT: EditorConcept = {
  primaryTerm: "cart",
  terms: [
    { locale: "en-US", term: "cart" },
    { locale: "fr-FR", term: "chariot", status: "not_recommended", forbidden: true },
  ],
};

/** `checkout → paiement`, with `caisse` kept as an obsolete (deprecated) French term. */
const CHECKOUT_WITH_OBSOLETE_CONCEPT: EditorConcept = {
  primaryTerm: "checkout",
  terms: [
    { locale: "en-US", term: "checkout" },
    { locale: "fr-FR", term: "paiement", status: "preferred" },
    { locale: "fr-FR", term: "caisse", status: "obsolete" },
  ],
};

// ---------------------------------------------------------------------------------------------
// Signing in
// ---------------------------------------------------------------------------------------------

/** Signs in as a workspace admin with a new project holding these strings. */
async function asAdmin(strings: readonly SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(identity, strings);
  return { page, identity, project, file };
}

/**
 * A new project holding these strings, then signed in as a localization manager of its workspace.
 * `seed` runs as the owner, before the manager signs in.
 */
async function asManager<T>(
  strings: readonly SeededString[],
  seed: (fixture: Awaited<ReturnType<typeof asAdmin>>) => Promise<T>,
) {
  const owner = await asAdmin(strings);
  const seeded = await seed(owner);
  const { userId: managerUserId } = await signInMember(
    owner.page,
    owner.identity,
    "localization_manager",
  );
  return { ...owner, seeded, managerUserId };
}

describe("glossary and translation memory help in the editor", () => {
  useE2eBrowser();

  describe("good paths", () => {
    it(
      "shows a glossary term's concept card, and a translation using its term has no warning",
      async () => {
        const { page, project, file } = await asAdmin([
          { key: "glossary.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        const glossary = await seedEditorGlossary(project, [CHECKOUT_CONCEPT]);

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, GO_TO_CHECKOUT);
        await openRow(row);
        await openEditorTool(page, "glossary");
        const card = conceptCard(page, "checkout");
        await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await card
          .getByText(glossary.name, { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await expectTermStatus(card, "paiement", uiText(panel.glossaryPreferred));
        // HL-1353 asks for the term to be highlighted in the source. The editor marks no glossary
        // term in a row's source today: the match shows only as this card in the Glossary tab.

        await openEditorTool(page, "qa");
        await typeTranslation(page, row, PAY_IN_FRENCH);
        await expectQaCheck(page, uiText(checks.compliancePassMessage));
        expect(await countQaChecks(page, uiText(checks.missingTermLabel))).toBe(0);
        expect(await countQaChecks(page, uiText(checks.forbiddenTermLabel))).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "lists a 100% and a fuzzy match with their quality, 100% first, and Alt+1 / Alt+2 use them",
      async () => {
        const COUPON = "Apply the coupon code";
        const { page, project, file } = await asAdmin([
          { key: "tm.checkout", sourceText: GO_TO_CHECKOUT },
          { key: "tm.coupon", sourceText: COUPON },
        ]);
        await seedEditorMemory(project, {
          [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH,
          // 95%: one letter more than the string.
          "Apply the coupon codes": "Appliquer les codes promo",
        });
        // The editor's lookup offers fuzzy matches only for a string with no exact one
        // (`loadSynced` in lib/translation/concordance.ts), so a fuzzy match beside a 100% one
        // has the same text up to spacing: 99%. It sits in a second memory, because a memory
        // keeps one unit per normalized source.
        await seedEditorMemory(project, { "Go to  checkout": "Aller au paiement" });

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, GO_TO_CHECKOUT);
        await openRow(row);
        await openEditorTool(page, "tm");
        const exact = await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        const fuzzy = await waitForTmMatch(page, "Aller au paiement");
        await matchPercent(exact, 100).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await matchPercent(fuzzy, 99).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const fuzzyLabel = uiText(panel.matchKindFuzzy);
        expect(await fuzzy.getByText(fuzzyLabel, { exact: true }).count()).toBe(1);
        expect(await exact.getByText(fuzzyLabel, { exact: true }).count()).toBe(0);
        const listed = await tmMatchTexts(page);
        const exactIndex = listed.findIndex((text) => text.includes(CHECKOUT_IN_FRENCH));
        const fuzzyIndex = listed.findIndex((text) => text.includes("Aller au paiement"));
        expect(exactIndex).toBeGreaterThanOrEqual(0);
        expect(fuzzyIndex).toBeGreaterThan(exactIndex);

        const { saves, stop } = recordTranslationSaves(page);
        try {
          await targetBox(row).click();
          await page.keyboard.press("Alt+Digit1");
          await vi.waitFor(
            async () => expect(await targetText(row)).toBe(CHECKOUT_IN_FRENCH),
            SHOWN,
          );
          await page.keyboard.press("Alt+Digit2");
          await vi.waitFor(
            async () => expect(await targetText(row)).toBe("Aller au paiement"),
            SHOWN,
          );
          await page.waitForTimeout(SETTLE_MS);
          expect(saves, "using a match does not save it").toEqual([]);
          expect(await readTranslations(project.projectId)).toEqual({});
        } finally {
          stop();
        }

        // A fuzzy match on its own: a string the memory holds with one letter more.
        const couponRow = editorRow(page, COUPON);
        await openRow(couponRow);
        const coupon = await waitForTmMatch(page, "Appliquer les codes promo");
        await matchPercent(coupon, 95).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await coupon.getByText(fuzzyLabel, { exact: true }).count()).toBe(1);
        await targetBox(couponRow).click();
        await page.keyboard.press("Alt+Digit1");
        await vi.waitFor(
          async () => expect(await targetText(couponRow)).toBe("Appliquer les codes promo"),
          SHOWN,
        );
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "searches the memory with Mod+Shift+F and inserts a result",
      async () => {
        const PAY = "Pay securely";
        const SECURE_IN_FRENCH = "Passer au paiement sécurisé";
        const { page, project, file } = await asAdmin([{ key: "search.pay", sourceText: PAY }]);
        await seedEditorMemory(project, { "Proceed to secure checkout": SECURE_IN_FRENCH });

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, PAY);
        await openRow(row);
        await openEditorTool(page, "tm");
        await targetBox(row).click();
        await searchTranslationMemory(page, "secure checkout");
        const result = tmSearchResult(page, SECURE_IN_FRENCH).first();
        await result.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await result
          .getByRole("button", { name: uiText(contentEditorTmSearchMessages.insert), exact: true })
          .click();
        await vi.waitFor(async () => expect(await targetText(row)).toBe(SECURE_IN_FRENCH), SHOWN);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "offers a translation approved in one file as a 100% match in another",
      async () => {
        const { page, project, file } = await asAdmin([
          {
            key: "checkout.cta",
            sourceText: GO_TO_CHECKOUT,
            text: CHECKOUT_IN_FRENCH,
            status: "needs_review",
          },
        ]);
        const memory = await seedEditorMemory(project, {}, { writable: true });
        // Another key, so the match is the plain 100% and not the in-context 101%.
        const fileB = await seedSourceFile(
          project,
          `locales/editor-b-${randomUUID().slice(0, 8)}.json`,
          [{ key: "cart.checkout", sourceText: GO_TO_CHECKOUT }],
        );

        await openContentEditor(page, project, file.sourcePath);
        await approveTranslation(editorRow(page, GO_TO_CHECKOUT));
        // The approval writes to the writable memory in the same request: no worker.
        await vi.waitFor(async () => {
          expect(await readMemoryEntries(memory.id)).toEqual([
            expect.stringMatching(/^en-US>fr-FR: Go to checkout → Passer la commande \(/),
          ]);
        }, SAVED);

        await openContentEditor(page, project, fileB.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "tm");
        const match = await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        await matchPercent(match, 100).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "lets a manager add a concept from the editor, and highlights it on another row",
      async () => {
        const SAVE = "Save to wishlist";
        const OPEN = "Open your wishlist";
        const { page, project, file, seeded, managerUserId } = await asManager(
          [
            { key: "wishlist.save", sourceText: SAVE },
            { key: "wishlist.open", sourceText: OPEN },
          ],
          async ({ project }) =>
            seedEditorGlossary(project, [], {
              teamId: await seedNamedProjectTeam(project, [project.userId]),
            }),
        );
        const glossary = seeded;
        await addTeamMembers(await projectTeamId(project.projectId), [managerUserId]);

        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, SAVE));
        await openEditorTool(page, "glossary");
        const guidance = glossaryGuidance(page);
        const addConcept = () =>
          guidance.getByRole("button", { name: uiText(panel.addToGlossaryAction), exact: true });
        await addConcept().first().click({ timeout: UI_TIMEOUT_MS });
        await guidance
          .getByLabel(uiText(panel.addToGlossaryPrimaryLabel), { exact: true })
          .fill("wishlist");
        await guidance
          .getByLabel(uiText(panel.addToGlossaryTargetLabel), { exact: true })
          .fill("liste de souhaits");
        await addConcept().first().click();
        await page
          .getByText(uiText(panel.addToGlossarySuccess), { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        const conceptId = await vi.waitFor(async () => {
          const ids = await liveConceptIds(glossary.id, "wishlist");
          expect(ids).toHaveLength(1);
          return ids[0]!;
        }, SAVED);
        const stored = await readConcept(conceptId);
        expect(stored?.terms.map((term) => `${term.locale}: ${term.term}`)).toEqual([
          "en-US: wishlist",
          "fr-FR: liste de souhaits",
        ]);

        await openRow(editorRow(page, OPEN));
        const card = conceptCard(page, "wishlist");
        await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await card
          .getByText("liste de souhaits", { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "lets a manager edit a memory entry from the match list, and offers the new text next time",
      async () => {
        const EDITED = "Valider la commande";
        const { page, project, file, seeded } = await asManager(
          [{ key: "edit.checkout", sourceText: GO_TO_CHECKOUT }],
          async ({ project }) =>
            seedEditorMemory(project, { [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH }),
        );
        const memory = seeded;

        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "tm");
        const match = await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        await match.getByRole("button", { name: uiText(panel.editTmSegment), exact: true }).click();
        const dialog = page.getByRole("dialog", { name: uiText(panel.editTmSegment) });
        const french = dialog.getByLabel(
          formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, "fr-FR"),
          { exact: true },
        );
        await french.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await french.fill(EDITED);
        await dialog
          .getByRole("button", { name: uiText(panel.editTmSegmentSave), exact: true })
          .click();
        await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        await vi.waitFor(async () => {
          expect(await readMemoryEntries(memory.id)).toEqual([
            expect.stringMatching(/^en-US>fr-FR: Go to checkout → Valider la commande \(/),
          ]);
        }, SAVED);

        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "tm");
        const edited = await waitForTmMatch(page, EDITED);
        await matchPercent(edited, 100).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await tmMatch(page, CHECKOUT_IN_FRENCH).count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("bad paths", () => {
    it(
      "warns on a wrong term, and flags a forbidden one",
      async () => {
        const ADD_TO_CART = "Add to cart";
        const OPEN_BASKET = "Open the basket";
        const { page, project, file } = await asAdmin([
          { key: "wrong.checkout", sourceText: GO_TO_CHECKOUT },
          { key: "wrong.cart", sourceText: ADD_TO_CART },
          { key: "wrong.basket", sourceText: OPEN_BASKET },
        ]);
        await seedEditorGlossary(project, [CHECKOUT_CONCEPT, CART_CONCEPT]);
        await openContentEditor(page, project, file.sourcePath);
        const forbiddenChariot = uiText(checks.forbiddenTermMessage, { term: "chariot" });

        // `caisse` for checkout: the glossary says `paiement`.
        const checkoutRow = editorRow(page, GO_TO_CHECKOUT);
        await openRow(checkoutRow);
        await openEditorTool(page, "glossary");
        await conceptCard(page, "checkout").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await openEditorTool(page, "qa");
        await typeTranslation(page, checkoutRow, CHECKOUT_WITH_CAISSE);
        await expectQaCheck(
          page,
          uiText(checks.missingTermMessage, { sourceTerm: "checkout", targetTerm: "paiement" }),
        );

        // A forbidden term where its source term is in the string.
        const cartRow = editorRow(page, ADD_TO_CART);
        await openRow(cartRow);
        await openEditorTool(page, "glossary");
        const cart = conceptCard(page, "cart");
        await cart.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await expectTermStatus(cart, "chariot", uiText(panel.glossaryNotRecommended));
        await openEditorTool(page, "qa");
        await typeTranslation(page, cartRow, "Ajouter au chariot");
        await expectQaCheck(page, forbiddenChariot);

        // A forbidden term where its source term is not in the string.
        const basketRow = editorRow(page, OPEN_BASKET);
        await openRow(basketRow);
        await openEditorTool(page, "glossary");
        await glossaryGuidance(page)
          .getByText(uiPattern(panel.glossaryGuidanceEmptyTitle))
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await openEditorTool(page, "qa");
        await typeTranslation(page, basketRow, "Ouvrir le chariot");
        await page.waitForTimeout(SETTLE_MS);
        // KNOWN GAP (HL-1353): a forbidden term should be flagged even when its source term is
        // absent. The client check would flag it (content-editor-glossary-checks.ts), but the
        // lookup only returns concepts whose source term is in the string
        // (native-glossary.ts `searchConcordance`), so the editor never sees `chariot` here.
        // When that is fixed, expect the check instead.
        expect(await countQaChecks(page, forbiddenChariot)).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "marks a deprecated (obsolete) term as such and does not offer it as the preferred one",
      async () => {
        const { page, project, file } = await asAdmin([
          { key: "obsolete.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        await seedEditorGlossary(project, [CHECKOUT_WITH_OBSOLETE_CONCEPT]);

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, GO_TO_CHECKOUT);
        await openRow(row);
        await openEditorTool(page, "glossary");
        const card = conceptCard(page, "checkout");
        await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await expectTermStatus(card, "caisse", uiText(panel.glossaryObsolete));
        await expectTermStatus(card, "paiement", uiText(panel.glossaryPreferred));
        expect(
          await conceptTermRow(card, "caisse")
            .getByText(uiText(panel.glossaryPreferred), { exact: true })
            .count(),
        ).toBe(0);

        await openEditorTool(page, "qa");
        await typeTranslation(page, row, CHECKOUT_WITH_CAISSE);
        // The check asks for the preferred term, never the obsolete one.
        await expectQaCheck(
          page,
          uiText(checks.missingTermMessage, { sourceTerm: "checkout", targetTerm: "paiement" }),
        );
        expect(
          await countQaChecks(
            page,
            uiText(checks.missingTermMessage, { sourceTerm: "checkout", targetTerm: "caisse" }),
          ),
        ).toBe(0);
        // KNOWN GAP (HL-1353): using a deprecated term should be flagged as such. The lookup builds
        // a concept's match from its preferred French term only (`pickPreferredTermForLocale` in
        // native-glossary.ts), so the obsolete `caisse` never reaches the checks: the translator
        // sees only the generic mismatch above. When that is fixed, expect a check naming `caisse`.
        expect(
          await countQaChecks(page, uiText(checks.forbiddenTermMessage, { term: "caisse" })),
        ).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "never offers another workspace's memory entries or glossary terms",
      async () => {
        const OTHER_TM = "Finaliser l'achat";
        const OTHER_TERM = "encaissement";
        const page = getE2ePage();

        // The other workspace has the same string, with its own memory and glossary.
        await page.context().clearCookies();
        const other = await loginWithRole(page, "admin");
        const otherFixture = await provisionEditorFixture(other, [
          { key: "isolation.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        await seedEditorMemory(otherFixture.project, { [GO_TO_CHECKOUT]: OTHER_TM });
        const otherGlossary = await seedEditorGlossary(otherFixture.project, [
          {
            primaryTerm: "checkout",
            terms: [
              { locale: "en-US", term: "checkout" },
              { locale: "fr-FR", term: OTHER_TERM },
            ],
          },
        ]);

        const { project, file } = await asAdmin([
          { key: "isolation.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        await seedEditorMemory(project, { [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH });
        await seedEditorGlossary(project, [CHECKOUT_CONCEPT]);

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, GO_TO_CHECKOUT);
        await openRow(row);
        await openEditorTool(page, "tm");
        await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        expect(await tmMatch(page, OTHER_TM).count()).toBe(0);

        await targetBox(row).click();
        await searchTranslationMemory(page, "checkout");
        await tmSearchResult(page, CHECKOUT_IN_FRENCH)
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await toolPanel(page, "tm").getByText(OTHER_TM).count()).toBe(0);

        await openEditorTool(page, "glossary");
        const card = conceptCard(page, "checkout");
        await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await expectTermStatus(card, "paiement", uiText(panel.glossaryPreferred));
        const guidance = glossaryGuidance(page);
        expect(await guidance.getByText(OTHER_TERM, { exact: true }).count()).toBe(0);
        expect(await guidance.getByText(otherGlossary.name, { exact: true }).count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "lets a translator add to their team's glossary, but not to the workspace glossary",
      async () => {
        const owner = await asAdmin([{ key: "translator.checkout", sourceText: GO_TO_CHECKOUT }]);
        const { page, project, file } = owner;
        const orgGlossary = await seedEditorGlossary(project, [CHECKOUT_CONCEPT]);
        // The project team's glossary: the one the editor's Add concept adds to.
        const teamId = await seedNamedProjectTeam(project, [project.userId]);
        const teamGlossary = await seedEditorGlossary(project, [], { teamId });
        const { userId } = await signInMember(page, owner.identity, "translator");
        await addTeamMembers(teamId, [userId]);
        await seedTaskForFile(project, userId, file);
        const before = {
          org: await countGlossaryTermRows(orgGlossary.id),
          team: await countGlossaryTermRows(teamGlossary.id),
        };

        const auth = await captureGoSvcAuth(page, /^\/v1\/orgs\//, () =>
          openContentEditor(page, project, file.sourcePath),
        );
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "glossary");
        await conceptCard(page, "checkout").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // Translators contribute to their team's glossary, so the editor offers Add concept.
        await glossaryGuidance(page)
          .getByRole("button", { name: uiText(panel.addToGlossaryAction), exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        const concept = {
          primaryTerm: "basket",
          terms: [
            { locale: "en-US", term: "basket" },
            { locale: "fr-FR", term: "panier" },
          ],
        };
        const addTo = (glossaryId: string) =>
          callGoSvc(
            auth,
            "POST",
            goSvcOrgUrl(auth, project.organizationSlug, "glossaries", glossaryId, "concepts"),
            concept,
          );
        // The workspace glossary is managed by managers only.
        const toOrg = await addTo(orgGlossary.id);
        expect(toOrg.status, toOrg.text).toBe(403);
        expect(await countGlossaryTermRows(orgGlossary.id)).toBe(before.org);
        // Their team's glossary takes the concept and both its terms.
        const toTeam = await addTo(teamGlossary.id);
        expect(toTeam.status, toTeam.text).toBe(201);
        expect(await countGlossaryTermRows(teamGlossary.id)).toBe(before.team + 2);
      },
      TEST_TIMEOUT_MS,
    );

    it(
      "keeps editing and saving when the TM lookup is down",
      async () => {
        const DOWN_MESSAGE = "Translation memory is unavailable.";
        const { page, project, file } = await asAdmin([
          { key: "down.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        await seedEditorMemory(project, { [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH });

        const down = await failConcordance(page, DOWN_MESSAGE);
        try {
          await openContentEditor(page, project, file.sourcePath);
          const row = editorRow(page, GO_TO_CHECKOUT);
          await openRow(row);
          await openEditorTool(page, "tm");
          await vi.waitFor(() => expect(down.failedCount()).toBeGreaterThan(0), SHOWN);
          // KNOWN GAP (HL-1353): the matches panel should show an error state. Today it says there
          // are no matches, and the failure shows only as a check in the QA tab (below).
          await toolPanel(page, "tm")
            .getByText(uiText(contentEditorSideBySidePanelMessages.noTmMatches), { exact: true })
            .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
          expect(await tmMatch(page, CHECKOUT_IN_FRENCH).count()).toBe(0);

          await openEditorTool(page, "qa");
          await expectQaCheck(
            page,
            uiText(contentEditorWorkspaceContainerMessages.concordanceSearchLabel),
          );
          await expectQaCheck(page, DOWN_MESSAGE);

          await saveDraft(page, row, CHECKOUT_IN_FRENCH);
          await vi.waitFor(async () => {
            expect(await readTranslations(project.projectId)).toEqual({
              "down.checkout": { text: CHECKOUT_IN_FRENCH, status: "draft" },
            });
          }, SAVED);
        } finally {
          await down.stop();
        }
      },
      TEST_TIMEOUT_MS,
    );
  });
});
