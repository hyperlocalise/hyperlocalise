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
import { editTmSegmentMessages } from "../../packages/content-editor/reusing-translations/edit-tm-segment.messages";
import { contentEditorTmDiffersBadgeMessages } from "../../packages/content-editor/reusing-translations/tm-differs-badge.messages";
import { tmMatchDetailsMessages } from "../../packages/content-editor/reusing-translations/tm-match-details-menu.messages";
import { tmMatchesMessages } from "../../packages/content-editor/reusing-translations/tm-matches.messages";
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Locator } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorTmSearchMessages } from "@/packages/content-editor/reusing-translations/tm-search.messages";
import { contentEditorTargetEditorMessages } from "@/packages/content-editor/writing-translations/translation-field.messages";
import { wordCompletionMessages } from "@/packages/content-editor/writing-translations/completing-words/word-completion.messages";
import {
  contentEditorSideBySidePanelMessages,
  contentEditorWorkspaceContainerMessages,
  contentEditorWorkspaceMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { glossaryConceptCardMessages } from "../../packages/content-editor/using-glossaries/glossary-concept-card.messages";
import { addToGlossaryMessages } from "../../packages/content-editor/using-glossaries/add-to-glossary.messages";
import { editGlossaryTermMessages } from "../../packages/content-editor/using-glossaries/edit-glossary-term.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { glossaryGuidanceMessages } from "../../packages/content-editor/using-glossaries/glossary-guidance.messages";
import { contentEditorGlossaryChecksMessages } from "../../packages/content-editor/using-glossaries/glossary-checks.messages";
import { glossaryConceptEditorMessages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import { conceptPictureMessages } from "@/packages/glossaries/showing-pictures/concept-picture.messages";
import { glossaryHeaderMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import {
  defaultProjectIcon,
  PROJECT_ICON_COLORS,
} from "@/packages/projects/choosing-project-icons/project-icon";
import {
  PROJECT_ICON_COLOR_MESSAGES,
  projectIconPickerMessages,
} from "@/packages/projects/choosing-project-icons/project-icon-picker.messages";
import { db, schema } from "@/lib/database/client";
import { memoryMatchScore } from "@/lib/reporting/memory-match-index";

import {
  getE2ePage,
  loginAsAdmin,
  loginWithRole,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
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
  conceptPath,
  countGlossaryTermRows,
  expectPictureLoaded,
  glossaryPath,
  liveConceptIds,
  PNG_PICTURE,
  readConcept,
} from "../helpers/glossary-concept-fixture";
import { readMemoryEntries } from "../helpers/library-fixture";
import { languageNameText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
/** Long enough for a key press or a check to have reached the page, had it done anything. */
const SETTLE_MS = 2_000;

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

/** `cart → chariot`, with `chariot` banned as the app bans a term: by status and `forbidden`. */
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

/** The pencil of a term in the Glossary panel. */
function editTermButton(scope: Locator, term: string) {
  return scope.getByRole("button", {
    name: uiText(editGlossaryTermMessages.editTerm, { term }),
    exact: true,
  });
}

/** Opens the dialog that changes a term, once it has loaded. */
async function openTermDialog(card: Locator, term: string) {
  await editTermButton(card, term).click();
  const dialog = card.page().getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: uiText(editGlossaryTermMessages.termLabel), exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return dialog;
}

/** The colored tile that shows a glossary's icon. */
function iconTile(scope: Locator) {
  return scope.locator('[data-slot="project-icon-tile"]');
}

describe("glossary and translation memory help in the editor", () => {
  useE2eBrowser();

  describe("good paths", () => {
    // @journey editor.suggest.term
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
        await expectTermStatus(
          card,
          "paiement",
          uiText(glossaryConceptCardMessages.glossaryPreferred),
        );
        // The open row marks the glossary term in its source.
        await vi.waitFor(
          async () =>
            expect(await row.locator('mark[data-glossary-term="true"]').allTextContents()).toEqual([
              "checkout",
            ]),
          SHOWN,
        );

        await openEditorTool(page, "qa");
        await typeTranslation(page, row, PAY_IN_FRENCH);
        await expectQaCheck(page, uiText(checks.compliancePassMessage));
        expect(await countQaChecks(page, uiText(checks.missingTermLabel))).toBe(0);
        expect(await countQaChecks(page, uiText(checks.forbiddenTermLabel))).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.term > editor.suggest.term.note
    it(
      "shows a translator the note of a concept and of its terms beside the string",
      async () => {
        const CONCEPT_NOTE = "The last step before paying.\nNever the desk in a shop.";
        const FRENCH_NOTE = "Lower case in the middle of a sentence.";
        const OPEN_CART = "Open the cart";
        const { page, identity, project, file } = await asAdmin([
          { key: "glossary.checkout", sourceText: GO_TO_CHECKOUT },
          { key: "glossary.cart", sourceText: OPEN_CART },
        ]);
        await seedEditorGlossary(project, [
          {
            ...CHECKOUT_CONCEPT,
            note: CONCEPT_NOTE,
            terms: [
              { locale: "en-US", term: "checkout" },
              { locale: "fr-FR", term: "paiement", note: FRENCH_NOTE },
            ],
          },
          CART_CONCEPT,
        ]);
        const { userId } = await signInMember(page, identity, "translator");
        await seedNamedProjectTeam(project, [userId]);

        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "glossary");
        const card = conceptCard(page, "checkout");
        // Both notes show without a click. The concept's keeps its two lines.
        const conceptNote = card.getByText("The last step before paying.");
        await conceptNote.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await conceptNote.innerText()).toBe(CONCEPT_NOTE);
        // The French note stands with the French term, and not with the English one.
        await conceptTermRow(card, "paiement")
          .getByText(FRENCH_NOTE, { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await card.getByText(FRENCH_NOTE, { exact: true }).count()).toBe(1);

        // A concept without notes has no empty note.
        await openRow(editorRow(page, OPEN_CART));
        const cart = conceptCard(page, "cart");
        await cart.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(
          await cart
            .getByText(uiText(glossaryConceptCardMessages.glossaryNote), { exact: true })
            .count(),
        ).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.term > editor.suggest.term.picture
    it(
      "shows a translator the picture a manager put on a concept, and none from another site",
      async () => {
        const OPEN_CART = "Open the cart";
        const { page, identity, project, file } = await asAdmin([
          { key: "glossary.checkout", sourceText: GO_TO_CHECKOUT },
          { key: "glossary.cart", sourceText: OPEN_CART },
        ]);
        const glossary = await seedEditorGlossary(project, [CHECKOUT_CONCEPT, CART_CONCEPT]);
        const [checkoutId, cartId] = glossary.conceptIds;
        // A picture on another site, as an import can bring.
        const ELSEWHERE = "https://pictures.example.com/cart.png";
        await db
          .update(schema.glossaryConcepts)
          .set({ figure: ELSEWHERE })
          .where(eq(schema.glossaryConcepts.id, cartId!));

        await openPage(
          page,
          conceptPath(project.organizationSlug, glossary.id, checkoutId!),
          "page-glossary-concept",
        );
        await page
          .getByTestId("page-glossary-concept")
          .locator('input[type="file"]')
          .setInputFiles({ name: "checkout.png", mimeType: "image/png", buffer: PNG_PICTURE });
        const picture = (scope: Locator, name: string) =>
          scope.getByRole("button", {
            name: uiText(conceptPictureMessages.open, { name }),
            exact: true,
          });
        await expectPictureLoaded(picture(page.locator("body"), "checkout"));
        await page
          .getByRole("button", {
            name: uiText(glossaryConceptEditorMessages.saveChanges),
            exact: true,
          })
          .click();
        await vi.waitFor(async () => {
          const [concept] = await db
            .select({ figure: schema.glossaryConcepts.figure })
            .from(schema.glossaryConcepts)
            .where(eq(schema.glossaryConcepts.id, checkoutId!));
          expect(concept!.figure).toMatch(/^file_/);
        }, SAVED);

        const { userId } = await signInMember(page, identity, "translator");
        await seedNamedProjectTeam(project, [userId]);
        const requested: string[] = [];
        page.on("request", (request) => requested.push(request.url()));
        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "glossary");
        const shown = picture(conceptCard(page, "checkout"), "checkout");
        await expectPictureLoaded(shown);
        await shown.click();
        const viewer = page.getByRole("dialog", { name: "checkout", exact: true });
        await viewer.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await page.keyboard.press("Escape");
        await viewer.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });

        await openRow(editorRow(page, OPEN_CART));
        const cart = conceptCard(page, "cart");
        await cart.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await picture(cart, "cart").count()).toBe(0);
        expect(requested.filter((url) => url.startsWith(ELSEWHERE))).toEqual([]);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.term > editor.suggest.term.color
    it(
      "tells two glossaries apart by the icon and color a manager picked",
      async () => {
        const { page, identity, project, file } = await asAdmin([
          { key: "glossary.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        const suffix = randomUUID().slice(0, 8);
        const legal = await seedEditorGlossary(project, [CHECKOUT_CONCEPT], {
          name: `Legal ${suffix}`,
        });
        const product = await seedEditorGlossary(
          project,
          [
            {
              primaryTerm: "go to",
              terms: [
                { locale: "en-US", term: "go to" },
                { locale: "fr-FR", term: "aller à" },
              ],
            },
          ],
          { name: `Product ${suffix}` },
        );
        const savedIcon = async () => {
          const [row] = await db
            .select({ icon: schema.glossaries.icon })
            .from(schema.glossaries)
            .where(eq(schema.glossaries.id, legal.id));
          return row!.icon;
        };
        const automatic = defaultProjectIcon(legal.id);
        // A color the automatic icons of both glossaries don't have.
        const taken = [automatic.color, defaultProjectIcon(product.id).color];
        const color = PROJECT_ICON_COLORS.find((candidate) => !taken.includes(candidate))!;

        await openPage(page, glossaryPath(project.organizationSlug, legal.id), "page-glossary");
        const iconButton = page.getByRole("button", {
          name: uiText(glossaryHeaderMessages.changeIcon),
          exact: true,
        });
        expect(await iconTile(iconButton).getAttribute("data-color")).toBe(automatic.color);
        await iconButton.click();
        await page
          .getByRole("tab", { name: uiText(projectIconPickerMessages.emojisTab), exact: true })
          .click();
        await page
          .getByRole("searchbox", { name: uiText(projectIconPickerMessages.searchEmojis) })
          .or(page.getByRole("textbox", { name: uiText(projectIconPickerMessages.searchEmojis) }))
          .fill("rocket");
        await page.getByRole("button", { name: "rocket", exact: true }).click();
        await page
          .getByRole("radio", { name: uiText(PROJECT_ICON_COLOR_MESSAGES[color]), exact: true })
          .click();
        await vi.waitFor(
          async () => expect(await savedIcon()).toEqual({ type: "emoji", emoji: "🚀", color }),
          SAVED,
        );

        const { userId } = await signInMember(page, identity, "translator");
        await seedNamedProjectTeam(project, [userId]);
        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "glossary");
        const legalCard = conceptCard(page, "checkout");
        await legalCard.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await iconTile(legalCard).getAttribute("data-color")).toBe(color);
        expect(await iconTile(legalCard).innerText()).toBe("🚀");
        // Nobody picked an icon for the other one, so it has its automatic one.
        const productCard = conceptCard(page, "go to");
        await productCard.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await iconTile(productCard).getAttribute("data-color")).toBe(
          defaultProjectIcon(product.id).color,
        );
        // The color is the glossary's alone: the term keeps the mark of its own status.
        await expectTermStatus(
          legalCard,
          "paiement",
          uiText(glossaryConceptCardMessages.glossaryPreferred),
        );
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.term > editor.suggest.term.edit
    it(
      "lets a translator change and delete terms of their team's glossary beside the string",
      async () => {
        const NOTE = "Only for the button.";
        const { page, identity, project, file } = await asAdmin([
          { key: "glossary.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        const { userId } = await signInMember(page, identity, "translator");
        const teamId = await seedNamedProjectTeam(project, [userId]);
        const glossary = await seedEditorGlossary(project, [CHECKOUT_WITH_OBSOLETE_CONCEPT], {
          teamId,
        });
        const conceptId = glossary.conceptIds[0]!;
        const storedTerms = async () =>
          (await readConcept(conceptId))?.terms.map(({ locale, term, note }) => ({
            locale,
            term,
            note,
          }));

        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "glossary");
        const card = conceptCard(page, "checkout");
        await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        const change = await openTermDialog(card, "paiement");
        await change
          .getByRole("textbox", { name: uiText(editGlossaryTermMessages.termLabel), exact: true })
          .fill("règlement");
        await change
          .getByRole("textbox", { name: uiText(editGlossaryTermMessages.noteLabel), exact: true })
          .fill(NOTE);
        await change
          .getByRole("button", { name: uiText(editGlossaryTermMessages.save), exact: true })
          .click();
        await waitForDone(page, doneMarkMessages.saved);
        // The panel shows it without a reload, and the other terms are as they were.
        await conceptTermRow(card, "règlement")
          .getByText(NOTE, { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await storedTerms()).toEqual([
          { locale: "en-US", term: "checkout", note: "" },
          { locale: "fr-FR", term: "caisse", note: "" },
          { locale: "fr-FR", term: "règlement", note: NOTE },
        ]);

        const remove = await openTermDialog(card, "caisse");
        const deleteTerm = {
          name: uiText(editGlossaryTermMessages.deleteTerm),
          exact: true,
        } as const;
        await remove.getByRole("button", deleteTerm).click();
        await page.getByRole("alertdialog").getByRole("button", deleteTerm).click();
        await waitForDone(page, doneMarkMessages.deleted);
        await editTermButton(card, "caisse").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        expect((await storedTerms())?.map(({ term }) => term)).toEqual(["checkout", "règlement"]);
        // The string stays as it was.
        expect(await readTranslations(project.projectId)).toEqual({});
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.term > editor.suggest.term.edit
    it(
      "renames the concept with its source term, and deletes it with its only one",
      async () => {
        const { page, project, file, seeded } = await asManager(
          [{ key: "glossary.checkout", sourceText: GO_TO_CHECKOUT }],
          async ({ project }) => seedEditorGlossary(project, [CHECKOUT_CONCEPT]),
        );
        const conceptId = seeded.conceptIds[0]!;

        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "glossary");
        const card = conceptCard(page, "checkout");
        await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const rename = await openTermDialog(card, "checkout");
        await rename
          .getByRole("textbox", { name: uiText(editGlossaryTermMessages.termLabel), exact: true })
          .fill("go to checkout");
        await rename
          .getByRole("button", { name: uiText(editGlossaryTermMessages.save), exact: true })
          .click();
        const renamed = conceptCard(page, "go to checkout");
        await renamed.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect((await readConcept(conceptId))?.primaryTerm).toBe("go to checkout");

        const remove = await openTermDialog(renamed, "go to checkout");
        const deleteConcept = {
          name: uiText(editGlossaryTermMessages.deleteConcept),
          exact: true,
        } as const;
        await remove.getByRole("button", deleteConcept).click();
        await page.getByRole("alertdialog").getByRole("button", deleteConcept).click();
        await waitForDone(page, doneMarkMessages.deleted);
        await renamed.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        expect(await liveConceptIds(seeded.id, "go to checkout")).toEqual([]);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.memory
    it(
      "HL-1637: counts a match that the editor lists, and not an entry it does not list",
      async () => {
        const { page, project, file } = await asAdmin([
          { key: "tm.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        const memory = await seedEditorMemory(project, {
          [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH,
          "Invoice archive": "Archive des factures",
        });
        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "tm");
        await waitForTmMatch(page, CHECKOUT_IN_FRENCH);

        // go-svc writes the counts together, once a minute.
        await vi.waitFor(
          async () => {
            const counted = await db
              .select({
                sourceText: schema.memoryEntries.sourceText,
                count: schema.memoryEntryUsage.suggestedCount,
              })
              .from(schema.memoryEntryUsage)
              .innerJoin(
                schema.memoryEntries,
                eq(schema.memoryEntries.id, schema.memoryEntryUsage.memoryEntryId),
              )
              .where(eq(schema.memoryEntries.memoryId, memory.id));
            expect(counted.map(({ sourceText }) => sourceText)).toEqual([GO_TO_CHECKOUT]);
            expect(counted[0]!.count).toBeGreaterThan(0);
          },
          { timeout: 90_000, interval: 2_000 },
        );
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.memory > editor.suggest.memory.details
    it(
      "hides the details of a match that a translator turns off, also after a reload",
      async () => {
        const NEAR_CHECKOUT = "Go to the checkout";
        const { page, project, file } = await asAdmin([
          { key: "tm.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        await seedEditorMemory(
          project,
          { [NEAR_CHECKOUT]: CHECKOUT_IN_FRENCH },
          { name: "Checkout memory" },
        );
        const openMatch = async () => {
          await openContentEditor(page, project, file.sourcePath);
          await openRow(editorRow(page, GO_TO_CHECKOUT));
          await openEditorTool(page, "tm");
          return waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        };
        const score = memoryMatchScore(GO_TO_CHECKOUT, NEAR_CHECKOUT);
        const match = await openMatch();
        expect(await match.innerText()).toContain("Checkout memory");
        expect(await match.innerText()).toContain(NEAR_CHECKOUT);

        await toolPanel(page, "tm")
          .getByRole("button", { name: uiText(tmMatchDetailsMessages.trigger), exact: true })
          .click();
        for (const detail of ["source", "memory"] as const) {
          await page
            .getByRole("menuitemcheckbox", {
              name: uiText(tmMatchDetailsMessages[detail]),
              exact: true,
            })
            .click();
        }
        await page.keyboard.press("Escape");

        const expectHidden = async (shown: Locator) => {
          await vi.waitFor(async () => {
            const text = await shown.innerText();
            expect(text).not.toContain("Checkout memory");
            expect(text).not.toContain(NEAR_CHECKOUT);
          }, SHOWN);
          await matchPercent(shown, score).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        };
        await expectHidden(match);
        await expectHidden(await openMatch());
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.memory > editor.suggest.memory.differs
    it(
      "marks an exact match that says something else, until the translation agrees or is approved",
      async () => {
        const PAY = "Pay now";
        const { page, project, file } = await asAdmin([
          {
            key: "tm.checkout",
            sourceText: GO_TO_CHECKOUT,
            text: PAY_IN_FRENCH,
            status: "needs_review",
          },
          { key: "tm.pay", sourceText: PAY, text: "Payer maintenant", status: "needs_review" },
        ]);
        await seedEditorMemory(
          project,
          { [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH, [PAY]: "Payer maintenant" },
          { writable: true },
        );
        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, GO_TO_CHECKOUT);
        const payRow = editorRow(page, PAY);
        const differs = (scope: Locator) =>
          scope.getByText(uiText(contentEditorTmDiffersBadgeMessages.differs), { exact: true });

        await openRow(row);
        await openEditorTool(page, "tm");
        const match = await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        await differs(match).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await differs(row).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        // Using the match, and then going back to other words.
        await targetBox(row).click();
        await page.keyboard.press("Alt+Digit1");
        await differs(match).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        await differs(row).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        await typeTranslation(page, row, PAY_IN_FRENCH);
        await differs(row).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

        // A translation that agrees with the memory has no badge.
        await openRow(payRow);
        await waitForTmMatch(page, "Payer maintenant");
        await page.waitForTimeout(SETTLE_MS);
        expect(await differs(page.locator("body")).count()).toBe(0);

        // Approving is not stopped, and teaches the memory. The older entry stays beside it.
        await approveTranslation(row);
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId))["tm.checkout"]).toEqual({
            text: PAY_IN_FRENCH,
            status: "approved",
          });
        }, SAVED);
        await openRow(row);
        await waitForTmMatch(page, PAY_IN_FRENCH);
        await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        await page.waitForTimeout(SETTLE_MS);
        expect(await differs(page.locator("body")).count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest
    it(
      "lists a 100% and a fuzzy match with their quality, 100% first, and Alt+1 / Alt+2 use them",
      async () => {
        const COUPON = "Apply the coupon code";
        const { page, project, file } = await asAdmin([
          { key: "tm.checkout", sourceText: GO_TO_CHECKOUT },
          { key: "tm.coupon", sourceText: COUPON },
        ]);
        // A near variant sits beside the exact match, and a fuzzy one alone for the coupon string.
        const NEAR_CHECKOUT = "Go to the checkout";
        await seedEditorMemory(project, {
          [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH,
          [NEAR_CHECKOUT]: "Aller au paiement",
          // 95%: one letter more than the string.
          "Apply the coupon codes": "Appliquer les codes promo",
        });
        const nearPercent = memoryMatchScore(GO_TO_CHECKOUT, NEAR_CHECKOUT);
        expect(nearPercent).toBeGreaterThan(0);
        expect(nearPercent).toBeLessThan(100);

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, GO_TO_CHECKOUT);
        await openRow(row);
        await openEditorTool(page, "tm");
        const exact = await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        const fuzzy = await waitForTmMatch(page, "Aller au paiement");
        await matchPercent(exact, 100).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await matchPercent(fuzzy, nearPercent).waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        const fuzzyLabel = uiText(tmMatchesMessages.matchKindFuzzy);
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

    // @journey editor.suggest.memory.lookup
    it(
      "looks a word up in the memory, glossary and project from one box in a small window",
      async () => {
        const { page, project, file } = await asAdmin([
          { key: "lookup.open", sourceText: "Open the page" },
          { key: "lookup.leave", sourceText: "Leave checkout", text: "Quitter le paiement" },
          { key: "lookup.help", sourceText: "Get help", text: "Obtenir de l'aide" },
        ]);
        await seedEditorMemory(project, {
          [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH,
          "Invoice archive": "Archive des factures",
        });
        await seedEditorGlossary(project, [CHECKOUT_CONCEPT, CART_CONCEPT]);

        try {
          // Without room for docked panels, the AI tab holds the one box. In a wide window the TM
          // and Glossary panels each search their own part.
          await page.setViewportSize({ width: 900, height: 720 });
          await openContentEditor(page, project, file.sourcePath);
          const openTab = (message: MessageDescriptor) =>
            page
              .getByRole("tab", { name: uiText(message), exact: true })
              .click({ timeout: UI_TIMEOUT_MS });
          const box = page.getByRole("searchbox", {
            name: uiText(contentEditorTmSearchMessages.inputLabel),
            exact: true,
          });
          // The shortcut opens the tab with the box, and puts the cursor in it.
          await page.keyboard.press("ControlOrMeta+Shift+KeyF");
          await box.and(page.locator(":focus")).waitFor({ timeout: UI_TIMEOUT_MS });
          await page.keyboard.type("checkout");
          await box.press("Enter");

          /** The results by group, each as its translation and its source. */
          const memoryGroup = contentEditorTmSearchMessages.groupTranslationMemory;
          const glossaryGroup = contentEditorTmSearchMessages.groupGlossary;
          const projectGroup = contentEditorTmSearchMessages.groupTranslatedStrings;
          const found: [MessageDescriptor, string, string][] = [
            [memoryGroup, CHECKOUT_IN_FRENCH, GO_TO_CHECKOUT],
            [glossaryGroup, "paiement", "checkout"],
            [projectGroup, "Quitter le paiement", "Leave checkout"],
          ];
          const results = page.getByTestId("tm-search-result");
          const group = (title: MessageDescriptor) =>
            page.getByRole("region", { name: uiText(title), exact: true }).filter({ has: results });
          const expectFound = async (expected: typeof found) => {
            await vi.waitFor(
              async () => expect(await results.count()).toBe(expected.length),
              SHOWN,
            );
            for (const [title, target, source] of expected) {
              const result = group(title).getByTestId("tm-search-result");
              expect(await result.count()).toBe(1);
              const text = await result.innerText();
              expect(text).toContain(target);
              expect(text).toContain(source);
            }
          };
          await expectFound(found);

          const show = page.getByRole("radiogroup", {
            name: uiText(contentEditorTmSearchMessages.scopeLabel),
            exact: true,
          });
          for (const [filter, expected] of [
            [contentEditorTmSearchMessages.filterContext, [found[2]!]],
            [contentEditorTmSearchMessages.filterTm, [found[0]!]],
            [contentEditorTmSearchMessages.filterGlossary, [found[1]!]],
            [contentEditorTmSearchMessages.filterAll, found],
          ] as const) {
            await show.getByRole("radio", { name: uiText(filter), exact: true }).click();
            await expectFound([...expected]);
          }

          // A result goes into the open string's translation.
          await group(memoryGroup)
            .getByRole("button", {
              name: uiText(contentEditorTmSearchMessages.insert),
              exact: true,
            })
            .click();
          await openTab(contentEditorWorkspaceMessages.tabEdit);
          const target = page
            .getByRole("textbox", {
              name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
            })
            .first();
          await vi.waitFor(
            async () => expect((await target.innerText()).trim()).toBe(CHECKOUT_IN_FRENCH),
            SHOWN,
          );
        } finally {
          await page.setViewportSize({ width: 1280, height: 720 });
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.parts
    it(
      "lists translations of parts of a string, and puts them in at the cursor without saving",
      async () => {
        const SENTENCE = "Your payment failed, so please check the billing address and try again";
        const { page, project, file } = await asAdmin([
          { key: "tm.parts", sourceText: SENTENCE },
          { key: "tm.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        await seedEditorMemory(project, {
          "the billing address": "l'adresse de facturation",
          // Inside the entry above, so the longer one takes its place.
          "billing address": "adresse de facturation",
          "Your payment failed": "Votre paiement a échoué",
          [GO_TO_CHECKOUT]: CHECKOUT_IN_FRENCH,
          "to checkout": "vers la caisse",
        });

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, SENTENCE);
        await openRow(row);
        await openEditorTool(page, "tm");
        const parts = page.getByRole("region", {
          name: uiText(tmMatchesMessages.tmFragmentsTitle),
          exact: true,
        });
        await parts.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const items = await parts.getByRole("listitem").allInnerTexts();
        expect(items).toHaveLength(2);
        expect(items[0]).toContain("Votre paiement a échoué");
        expect(items[1]).toContain("l'adresse de facturation");

        const insert = (part: string) =>
          parts
            .getByRole("button", {
              name: uiText(tmMatchesMessages.tmFragmentInsertAria, { part }),
              exact: true,
            })
            .click();
        const { saves, stop } = recordTranslationSaves(page);
        try {
          await targetBox(row).click();
          await insert("Your payment failed");
          await page.keyboard.type(", vérifiez ");
          await insert("the billing address");
          await vi.waitFor(
            async () =>
              expect(await targetText(row)).toBe(
                "Votre paiement a échoué, vérifiez l'adresse de facturation",
              ),
            SHOWN,
          );
          await page.waitForTimeout(SETTLE_MS);
          expect(saves, "inserting a part does not save it").toEqual([]);
        } finally {
          stop();
        }

        // Beside an exact match there is no need for parts.
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
        expect(await parts.count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.words
    it(
      "lists words while typing: Tab takes the first, Enter one picked with the arrows, Escape none",
      async () => {
        const COUPON = "Apply the coupon code";
        const { page, project, file } = await asAdmin([
          { key: "words.checkout", sourceText: GO_TO_CHECKOUT },
          {
            key: "words.coupon",
            sourceText: COUPON,
            text: "Appliquer le code panier",
            status: "needs_review",
          },
        ]);
        await seedEditorGlossary(project, [
          CHECKOUT_CONCEPT,
          // Banned: it is never offered, although it starts with the same letters.
          {
            primaryTerm: "go",
            terms: [
              { locale: "en-US", term: "go" },
              { locale: "fr-FR", term: "paiera", status: "not_recommended", forbidden: true },
            ],
          },
        ]);
        await seedEditorMemory(project, { [GO_TO_CHECKOUT]: "Passer au paiement" });

        await openContentEditor(page, project, file.sourcePath);
        const row = editorRow(page, GO_TO_CHECKOUT);
        await openRow(row);
        await openEditorTool(page, "glossary");
        await conceptCard(page, "checkout").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await openEditorTool(page, "tm");
        await waitForTmMatch(page, "Passer au paiement");

        const words = page.getByRole("listbox", { name: uiText(wordCompletionMessages.listLabel) });
        const offered = () =>
          words
            .getByRole("option")
            .evaluateAll((options) =>
              options.map((option) => option.querySelector("bdi")?.textContent),
            );
        await targetBox(row).click();
        await page.keyboard.type("pa");
        // The glossary's word, the memory's and one of the other string's translation.
        await vi.waitFor(async () => {
          expect((await offered()).toSorted()).toEqual(["paiement", "panier", "Passer"].toSorted());
        }, SHOWN);

        await page.keyboard.press("Escape");
        await words.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        expect(await targetText(row)).toBe("pa");
        await page.keyboard.type("i");
        await words.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await page.keyboard.press("Tab");
        await vi.waitFor(async () => expect(await targetText(row)).toBe("paiement"), SHOWN);

        await page.keyboard.type(" pan");
        await words.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await vi.waitFor(async () => expect(await targetText(row)).toBe("paiement panier"), SHOWN);
        expect(await readTranslations(project.projectId)).toMatchObject({
          "words.coupon": { text: "Appliquer le code panier" },
        });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.suggest.memory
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

    // @journey editor.suggest.memory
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

    // @journey term.concept.editor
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
          guidance.getByRole("button", {
            name: uiText(addToGlossaryMessages.addToGlossaryAction),
            exact: true,
          });
        await addConcept().first().click({ timeout: UI_TIMEOUT_MS });
        await guidance
          .getByLabel(uiText(addToGlossaryMessages.addToGlossaryPrimaryLabel), { exact: true })
          .fill("wishlist");
        await guidance
          .getByLabel(uiText(addToGlossaryMessages.addToGlossaryTargetLabel), { exact: true })
          .fill("liste de souhaits");
        await addConcept().first().click();
        await waitForDone(page, doneMarkMessages.added);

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

    // @journey tm.edit.editor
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
        await match
          .getByRole("button", { name: uiText(editTmSegmentMessages.editTmSegment), exact: true })
          .click();
        const dialog = page.getByRole("dialog", {
          name: uiText(editTmSegmentMessages.editTmSegment),
        });
        // By role: the label's text starts with a flag, which is not part of the field's name.
        const french = dialog.getByRole("textbox", {
          name: languageNameText("fr-FR"),
          exact: true,
        });
        await french.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await french.fill(EDITED);
        await dialog
          .getByRole("button", {
            name: uiText(editTmSegmentMessages.editTmSegmentSave),
            exact: true,
          })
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
    // @journey editor.suggest.term > editor.suggest.term.edit
    it(
      "shows a translator no pencil on the terms of a glossary that isn't their team's",
      async () => {
        const { page, identity, project, file } = await asAdmin([
          { key: "glossary.checkout", sourceText: GO_TO_CHECKOUT },
        ]);
        await seedEditorGlossary(project, [CHECKOUT_CONCEPT]);
        const { userId } = await signInMember(page, identity, "translator");
        const teamId = await seedNamedProjectTeam(project, [userId]);
        await seedEditorGlossary(
          project,
          [
            {
              primaryTerm: "go to",
              terms: [
                { locale: "en-US", term: "go to" },
                { locale: "fr-FR", term: "aller à" },
              ],
            },
          ],
          { teamId },
        );

        await openContentEditor(page, project, file.sourcePath);
        await openRow(editorRow(page, GO_TO_CHECKOUT));
        await openEditorTool(page, "glossary");
        await editTermButton(conceptCard(page, "go to"), "aller à").waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        const card = conceptCard(page, "checkout");
        await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await editTermButton(card, "paiement").count()).toBe(0);
        expect(await editTermButton(card, "checkout").count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey qa.check.terms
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
        await expectTermStatus(
          cart,
          "chariot",
          uiText(glossaryConceptCardMessages.glossaryNotRecommended),
        );
        await openEditorTool(page, "qa");
        await typeTranslation(page, cartRow, "Ajouter au chariot");
        await expectQaCheck(page, forbiddenChariot);

        // A forbidden term where its source term is not in the string.
        const basketRow = editorRow(page, OPEN_BASKET);
        await openRow(basketRow);
        await openEditorTool(page, "glossary");
        await glossaryGuidance(page)
          .getByText(uiPattern(glossaryGuidanceMessages.glossaryGuidanceEmptyTitle))
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await openEditorTool(page, "qa");
        await typeTranslation(page, basketRow, "Ouvrir le chariot");
        await expectQaCheck(page, forbiddenChariot);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey qa.check.terms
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
        await expectTermStatus(
          card,
          "caisse",
          uiText(glossaryConceptCardMessages.glossaryObsolete),
        );
        await expectTermStatus(
          card,
          "paiement",
          uiText(glossaryConceptCardMessages.glossaryPreferred),
        );
        expect(
          await conceptTermRow(card, "caisse")
            .getByText(uiText(glossaryConceptCardMessages.glossaryPreferred), { exact: true })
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
        // The obsolete term is flagged by name.
        await expectQaCheck(page, uiText(checks.forbiddenTermMessage, { term: "caisse" }));
      },
      TEST_TIMEOUT_MS,
    );

    // @journey term.access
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
        await expectTermStatus(
          card,
          "paiement",
          uiText(glossaryConceptCardMessages.glossaryPreferred),
        );
        const guidance = glossaryGuidance(page);
        expect(await guidance.getByText(OTHER_TERM, { exact: true }).count()).toBe(0);
        expect(await guidance.getByText(otherGlossary.name, { exact: true }).count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey term.concept.editor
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
          .getByRole("button", {
            name: uiText(addToGlossaryMessages.addToGlossaryAction),
            exact: true,
          })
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

    // @journey editor.suggest.down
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
          // The matches panel says the lookup failed, not that there are no matches.
          const tmPanel = toolPanel(page, "tm");
          await tmPanel
            .getByText(uiText(contentEditorSideBySidePanelMessages.tmLookupFailed), { exact: true })
            .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
          expect(
            await tmPanel
              .getByText(uiText(contentEditorSideBySidePanelMessages.noTmMatches), { exact: true })
              .count(),
          ).toBe(0);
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

          // Once the lookup is back, Try again loads the matches and clears the failure.
          await down.stop();
          await openRow(row);
          await openEditorTool(page, "tm");
          await tmPanel
            .getByRole("button", {
              name: uiText(contentEditorSideBySidePanelMessages.tmLookupRetry),
              exact: true,
            })
            .click({ timeout: UI_TIMEOUT_MS });
          await waitForTmMatch(page, CHECKOUT_IN_FRENCH);
          expect(
            await tmPanel
              .getByText(uiText(contentEditorSideBySidePanelMessages.tmLookupFailed), {
                exact: true,
              })
              .count(),
          ).toBe(0);
        } finally {
          await down.stop();
        }
      },
      TEST_TIMEOUT_MS,
    );
  });
});
