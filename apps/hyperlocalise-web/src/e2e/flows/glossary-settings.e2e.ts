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
 * What a glossary's settings change: which of two glossaries wins in a project, how new terms
 * match, which languages every concept needs, and going back to an earlier version of a concept.
 */
import { sortableListMessages } from "@/components/ui/sortable-list.messages";
import { changedTextMessages } from "@/components/ui/changed-text.messages";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { glossaryActivityMessages as activityMessages } from "@/packages/glossaries/tracking-glossary-changes/glossary-changes.messages";
import { glossaryConceptHistoryMessages as historyMessages } from "@/packages/glossaries/tracking-glossary-changes/glossary-concept-history.messages";
import { glossaryConceptEditorMessages as detailMessages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import { glossaryProjectsDialogMessages as projectsMessages } from "@/packages/glossaries/editing-glossaries/glossary-projects-dialog.messages";
import { glossarySettingsPanelMessages as messages } from "@/packages/glossaries/editing-glossaries/glossary-settings-panel.messages";
import { glossaryConceptCardMessages } from "../../packages/content-editor/using-glossaries/glossary-concept-card.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  conceptCard,
  expectTermStatus,
  glossaryGuidance,
  openEditorTool,
  seedEditorGlossary,
  type EditorConcept,
} from "../helpers/editor-glossary-tm-fixture";
import {
  addConceptInApp,
  addTermInLocale,
  conceptField,
  conceptPath,
  glossaryPath,
  localeGroup,
  readConcept,
  termText,
  waitForText,
} from "../helpers/glossary-concept-fixture";
import { downloadWith, parseCsv } from "../helpers/glossary-interchange-fixture";
import {
  glossaryApi,
  offeredTerms,
  readGlossaryOrder,
  readGlossarySettings,
  seedGlossaryOrder,
  termsSentToAi,
} from "../helpers/glossary-review-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate, chooseOption, switchTo } from "../helpers/job-template-fixture";
import { readGlossary } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { createApiKey } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
/** For the test that also waits for two AI jobs. */
const AI_TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const STORED = { timeout: 30_000, interval: 500 };

const SOURCE = "en-US";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";

type GlossaryRef = { id: string; name: string };

/** The rows of a history. */
function timelineRows(scope: Page | Locator) {
  return scope.locator('[data-slot="timeline-entry"]');
}

function languageName(locale: string) {
  return formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, locale);
}

/** A concept with one term per language. */
function concept(terms: Record<string, string>): EditorConcept {
  return {
    primaryTerm: terms[SOURCE]!,
    terms: Object.entries(terms).map(([locale, term]) => ({ locale, term })),
  };
}

/** Signs in as the admin of a new workspace, who manages its glossaries, with one project. */
async function provisionWorld(strings: readonly SeededString[] = []) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(
    identity,
    strings.length > 0 ? strings : [{ key: "home.title", sourceText: "Home" }],
  );
  return { page, identity, project, file, owner: { identity } };
}
type World = Awaited<ReturnType<typeof provisionWorld>>;

/** A project with two glossaries that hold the same word, `higher` first. */
async function seedTwoGlossaries(
  project: NativeProjectFixture,
  higher: EditorConcept,
  lower: EditorConcept,
) {
  const suffix = randomUUID().slice(0, 8);
  const brand = await seedEditorGlossary(project, [higher], { name: `Brand ${suffix}` });
  const product = await seedEditorGlossary(project, [lower], { name: `Product ${suffix}` });
  await seedGlossaryOrder(project.projectId, [brand.id, product.id]);
  return { brand, product };
}

/** Opens a string in the editor and checks the only French term its glossary guidance offers. */
async function expectEditorOffers(
  { page, project, file }: World,
  sourceText: string,
  expected: { source: string; target: string; not: string },
) {
  await openContentEditor(page, project, file.sourcePath);
  await openRow(editorRow(page, sourceText));
  await openEditorTool(page, "glossary");
  const card = conceptCard(page, expected.source).filter({
    has: page.getByText(expected.target, { exact: true }),
  });
  await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await expectTermStatus(
    card,
    expected.target,
    uiText(glossaryConceptCardMessages.glossaryPreferred),
  );
  expect(await glossaryGuidance(page).getByText(expected.not, { exact: true }).count()).toBe(0);
}

async function openSettings(page: Page, project: NativeProjectFixture, glossary: GlossaryRef) {
  await openPage(
    page,
    `${glossaryPath(project.organizationSlug, glossary.id)}?tab=settings`,
    "page-glossary",
  );
  await settingSwitch(page, "caseSensitive").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

function settingSwitch(page: Page, label: "wordForms" | "caseSensitive" | "allowProposals") {
  return page.getByRole("switch", { name: uiText(messages[label]), exact: true });
}

/** Turns a setting over, and waits until it is stored. */
async function turnOver(
  page: Page,
  glossary: GlossaryRef,
  label: "wordForms" | "caseSensitive",
  field: "defaultIncludeWordForms" | "defaultCaseSensitive",
) {
  const before = (await readGlossarySettings(glossary.id))![field];
  await settingSwitch(page, label).click();
  await vi.waitFor(async () => {
    expect((await readGlossarySettings(glossary.id))![field]).toBe(!before);
    expect(await settingSwitch(page, label).isEnabled()).toBe(true);
  }, STORED);
}

/** Opens Manage projects on the glossary's page, with the project's glossary order showing. */
async function openGlossaryOrder(page: Page, project: NativeProjectFixture) {
  const dialog = await openDialog(
    page,
    page
      .getByTestId("page-glossary")
      .getByRole("button", { name: uiText(projectsMessages.manage), exact: true })
      .first(),
    uiText(projectsMessages.manage),
  );
  await showOrderButton(dialog, project).click();
  return dialog;
}

/** The button that shows a project's glossary order. Its name ends with this glossary's place in it. */
function showOrderButton(dialog: Locator, project: NativeProjectFixture) {
  return dialog.getByRole("button", {
    name: uiText(projectsMessages.showOrder, { name: project.projectName }),
  });
}

/** Moves a glossary from the second place to the first, without saving. */
async function moveToTop(dialog: Locator, project: NativeProjectFixture, glossary: GlossaryRef) {
  const place = (rank: number) => uiText(projectsMessages.priority, { rank, total: 2 });
  expect(await showOrderButton(dialog, project).innerText()).toContain(place(2));
  await dialog
    .getByRole("button", {
      name: uiText(sortableListMessages.upNamed, { name: glossary.name }),
      exact: true,
    })
    .click();
  await vi.waitFor(
    async () => expect(await showOrderButton(dialog, project).innerText()).toContain(place(1)),
    STORED,
  );
}

/** Whether each source term of a glossary matches letter case, by its text. */
async function readCaseSensitivity(glossaryId: string) {
  const rows = await db
    .select({ term: schema.glossaryTerms.term, caseSensitive: schema.glossaryTerms.caseSensitive })
    .from(schema.glossaryTerms)
    .where(
      and(eq(schema.glossaryTerms.glossaryId, glossaryId), eq(schema.glossaryTerms.locale, SOURCE)),
    );
  return Object.fromEntries(rows.map(({ term, caseSensitive }) => [term ?? "", caseSensitive]));
}

/** How many of a glossary's stored concepts have no term in a language. */
async function countConceptsWithout(glossaryId: string, locale: string) {
  const concepts = Object.values(await readGlossary(glossaryId));
  return concepts.filter((terms) => !(locale in terms)).length;
}

async function openConcept(
  page: Page,
  project: NativeProjectFixture,
  glossary: GlossaryRef,
  conceptId: string,
) {
  await openPage(
    page,
    conceptPath(project.organizationSlug, glossary.id, conceptId),
    "page-glossary-concept",
  );
  await localeGroup(page, SOURCE).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

function saveChanges(page: Page) {
  return page
    .getByRole("button", { name: uiText(detailMessages.saveChanges), exact: true })
    .click();
}

function openHistory(
  page: Page,
  project: NativeProjectFixture,
  glossary: GlossaryRef,
  conceptId: string,
) {
  return openPage(
    page,
    `${conceptPath(project.organizationSlug, glossary.id, conceptId)}/history`,
    "page-glossary-concept-history",
  );
}

/** A concept's history events, oldest first. */
async function readConceptHistory(conceptId: string) {
  return db
    .select({
      id: schema.glossaryHistoryEvents.id,
      eventType: schema.glossaryHistoryEvents.eventType,
      termId: schema.glossaryHistoryEvents.termId,
      attributes: schema.glossaryHistoryEvents.attributes,
    })
    .from(schema.glossaryHistoryEvents)
    .where(eq(schema.glossaryHistoryEvents.conceptId, conceptId))
    .orderBy(asc(schema.glossaryHistoryEvents.occurredAt), asc(schema.glossaryHistoryEvents.id));
}

describe("glossary settings, priority and restore", () => {
  useE2eBrowser();

  // @journey term.order
  it(
    "HL-1660: uses the higher of two glossaries in the editor and in AI, and the other once their order is saved",
    async () => {
      const STRING = "Open the dashboard";
      const world = await provisionWorld([{ key: "home.open", sourceText: STRING }]);
      const { page, identity, project, owner } = world;
      const { secret } = await createApiKey(page, identity);
      const { brand, product } = await seedTwoGlossaries(
        project,
        concept({ [SOURCE]: "dashboard", [FRENCH]: "tableau de bord" }),
        concept({ [SOURCE]: "dashboard", [FRENCH]: "panneau" }),
      );
      const fromBrand = ["dashboard → tableau de bord"];
      const fromProduct = ["dashboard → panneau"];

      await expectEditorOffers(world, STRING, {
        source: "dashboard",
        target: "tableau de bord",
        not: "panneau",
      });
      expect(await offeredTerms(owner, project, STRING)).toEqual(fromBrand);
      expect(await termsSentToAi(secret, project, STRING)).toEqual(fromBrand);

      // A new order that is not saved changes nothing.
      await openPage(page, glossaryPath(project.organizationSlug, product.id), "page-glossary");
      const cancelled = await openGlossaryOrder(page, project);
      await moveToTop(cancelled, project, product);
      expect(await readGlossaryOrder(project.projectId)).toEqual([brand.id, product.id]);
      expect(await offeredTerms(owner, project, STRING)).toEqual(fromBrand);
      await cancelled
        .getByRole("button", { name: uiText(formDialogMessages.cancel), exact: true })
        .click();
      await cancelled.waitFor({ state: "hidden" });
      expect(await readGlossaryOrder(project.projectId)).toEqual([brand.id, product.id]);

      // The dialog forgot the cancelled order, so the glossary is second again.
      const dialog = await openGlossaryOrder(page, project);
      await moveToTop(dialog, project, product);
      await dialog
        .getByRole("button", { name: uiText(projectsMessages.save), exact: true })
        .click();
      await waitForDone(page, doneMarkMessages.saved);
      expect(await readGlossaryOrder(project.projectId)).toEqual([product.id, brand.id]);

      await expectEditorOffers(world, STRING, {
        source: "dashboard",
        target: "panneau",
        not: "tableau de bord",
      });
      expect(await offeredTerms(owner, project, STRING)).toEqual(fromProduct);
      expect(await termsSentToAi(secret, project, STRING)).toEqual(fromProduct);
    },
    AI_TEST_TIMEOUT_MS,
  );

  // @journey term.order
  it(
    "HL-1660: falls back to the lower glossary where a case-sensitive term of the higher one does not match",
    async () => {
      const LOWER_CASE = "Go to your home page";
      const UPPER_CASE = "Buy a Home today";
      const world = await provisionWorld([
        { key: "nav.home", sourceText: LOWER_CASE },
        { key: "shop.home", sourceText: UPPER_CASE },
      ]);
      const { project, owner } = world;
      const { brand } = await seedTwoGlossaries(
        project,
        concept({ [SOURCE]: "Home", [FRENCH]: "Domicile" }),
        concept({ [SOURCE]: "home", [FRENCH]: "accueil" }),
      );
      await db
        .update(schema.glossaryTerms)
        .set({ caseSensitive: true })
        .where(eq(schema.glossaryTerms.glossaryId, brand.id));
      expect(await readCaseSensitivity(brand.id)).toEqual({ Home: true });

      expect(await offeredTerms(owner, project, LOWER_CASE)).toEqual(["home → accueil"]);
      expect(await offeredTerms(owner, project, UPPER_CASE)).toEqual(["Home → Domicile"]);
      await expectEditorOffers(world, LOWER_CASE, {
        source: "home",
        target: "accueil",
        not: "Domicile",
      });
      await expectEditorOffers(world, UPPER_CASE, {
        source: "Home",
        target: "Domicile",
        not: "accueil",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.case
  it(
    "HL-1660: gives new terms the default matching case, and leaves existing terms as they are",
    async () => {
      const { page, project, owner } = await provisionWorld();
      const glossary = await seedEditorGlossary(project, [
        concept({ [SOURCE]: "dashboard", [FRENCH]: "tableau de bord" }),
      ]);

      await openSettings(page, project, glossary);
      expect(await settingSwitch(page, "caseSensitive").getAttribute("aria-checked")).toBe("false");
      await turnOver(page, glossary, "caseSensitive", "defaultCaseSensitive");
      await waitForDone(page, doneMarkMessages.saved);

      const conceptId = await addConceptInApp(
        page,
        project.organizationSlug,
        glossary.id,
        SOURCE,
        "Report",
      );
      expect(await readCaseSensitivity(glossary.id)).toEqual({ dashboard: false, Report: true });

      const added = await requestAs(
        owner,
        "POST",
        glossaryApi(glossary.id, `/concepts/${conceptId}/terms`),
        { locale: FRENCH, term: "Rapport" },
      );
      expect(added.status, JSON.stringify(added.body)).toBe(201);
      expect(await offeredTerms(owner, project, "Weekly Report")).toEqual(["Report → Rapport"]);
      expect(await offeredTerms(owner, project, "Weekly report")).toEqual([]);
      expect(await offeredTerms(owner, project, "Weekly DASHBOARD")).toEqual([
        "dashboard → tableau de bord",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.required
  it(
    "HL-1660: counts the concepts that miss a required language, and one less once it is added",
    async () => {
      const { page, project, owner } = await provisionWorld();
      const glossary = await seedEditorGlossary(project, [
        concept({ [SOURCE]: "checkout", [FRENCH]: "paiement", [GERMAN]: "Kasse" }),
        concept({ [SOURCE]: "cart", [FRENCH]: "panier" }),
        concept({ [SOURCE]: "invoice", [FRENCH]: "facture" }),
      ]);
      const missing = (count: number) =>
        page.getByText(uiText(messages.missing, { count }), { exact: true });
      const readMissingCount = async () =>
        (await requestAs(owner, "GET", glossaryApi(glossary.id))).body.missingRequiredLocaleCount;

      await openSettings(page, project, glossary);
      expect(await readMissingCount()).toBe(0);
      await page.getByRole("button", { name: uiText(messages.addLanguage), exact: true }).click();
      await page.getByPlaceholder(uiText(messages.searchLanguages)).fill(GERMAN);
      await page.getByRole("option").filter({ hasText: GERMAN }).click();
      await waitForDone(page, doneMarkMessages.saved);
      expect((await readGlossarySettings(glossary.id))?.requiredLocales).toEqual([GERMAN]);
      expect(await countConceptsWithout(glossary.id, GERMAN)).toBe(2);
      expect(await readMissingCount()).toBe(2);
      await missing(2).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Only a preferred term counts, and a term starts as a draft. The status names are made
      // from the stored values, so they have no message.
      const cartId = glossary.conceptIds[1]!;
      await openConcept(page, project, glossary, cartId);
      await addTermInLocale(page, GERMAN);
      await termText(page, GERMAN).fill("Warenkorb");
      await chooseOption(
        page,
        localeGroup(page, GERMAN).getByRole("combobox").filter({ hasText: "Draft" }),
        "Preferred",
      );
      await saveChanges(page);
      await waitForDone(page, doneMarkMessages.saved);
      expect((await readConcept(cartId))?.terms).toContainEqual(
        expect.objectContaining({ locale: GERMAN, term: "Warenkorb" }),
      );

      expect(await countConceptsWithout(glossary.id, GERMAN)).toBe(1);
      expect(await readMissingCount()).toBe(1);
      await openSettings(page, project, glossary);
      await missing(1).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.history.restore
  it(
    "HL-1660: compares two versions of a concept, and restores its earlier term and definition",
    async () => {
      const STRING = "Open the dashboard";
      const world = await provisionWorld([{ key: "home.open", sourceText: STRING }]);
      const { page, project, owner } = world;
      const OLD_DEFINITION = "The first page after signing in.";
      const NEW_DEFINITION = "A page of charts.";
      const glossary = await seedEditorGlossary(project, [
        concept({ [SOURCE]: "dashboard", [FRENCH]: "tableau de bord" }),
      ]);
      const conceptId = glossary.conceptIds[0]!;
      await db
        .update(schema.glossaryConcepts)
        .set({ definition: OLD_DEFINITION })
        .where(eq(schema.glossaryConcepts.id, conceptId));

      // Two saves, so the concept has two versions: the definition first, then the French term.
      const definition = conceptField(page, uiText(detailMessages.definitionLabel));
      await openConcept(page, project, glossary, conceptId);
      expect(await definition.inputValue()).toBe(OLD_DEFINITION);
      await definition.fill(NEW_DEFINITION);
      await saveChanges(page);
      // Until the page has taken the save in, it asks before leaving, which stops the next page.
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(
        async () => expect((await readConcept(conceptId))?.definition).toBe(NEW_DEFINITION),
        STORED,
      );
      await openConcept(page, project, glossary, conceptId);
      await termText(page, FRENCH).fill("panneau");
      await saveChanges(page);
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(
        async () =>
          expect(await offeredTerms(owner, project, STRING)).toEqual(["dashboard → panneau"]),
        STORED,
      );
      const edits = await readConceptHistory(conceptId);
      expect(edits.map(({ eventType, termId }) => [eventType, termId === null])).toEqual([
        ["updated", true],
        ["updated", false],
      ]);

      // Compare shows the last two versions, which differ in the French term only.
      await openHistory(page, project, glossary, conceptId);
      const compareName = uiText(historyMessages.compare);
      const compareButton = page.getByRole("button", { name: compareName, exact: true });
      await vi.waitFor(async () => expect(await compareButton.isEnabled()).toBe(true), STORED);
      const compare = await openDialog(page, compareButton, compareName);
      const changed = compare.locator("tr[data-changed]");
      await changed.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await changed.count()).toBe(1);
      expect(await changed.getByRole("rowheader").innerText()).toContain(languageName(FRENCH));
      // Screen readers hear which text went and which one came.
      expect(await changed.getByRole("cell").allInnerTexts()).toEqual([
        `${uiText(changedTextMessages.removed)}\ntableau de bord`,
        `${uiText(changedTextMessages.added)}\npanneau`,
      ]);
      await page.keyboard.press("Escape");
      await compare.waitFor({ state: "hidden" });

      const entry = (summary: string) => timelineRows(page).filter({ hasText: summary });
      // Nothing came after either change, so each has Undo.
      const restore = (summary: string) =>
        entry(summary).getByRole("button", { name: uiText(historyMessages.undo), exact: true });

      await restore(
        uiText(activityMessages.termRenamed, {
          before: "tableau de bord",
          after: "panneau",
          language: languageName(FRENCH),
        }),
      ).click();
      await entry(
        uiText(activityMessages.termRestored, {
          term: "tableau de bord",
          language: languageName(FRENCH),
        }),
      ).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await restore(
        uiText(activityMessages.conceptUpdated, {
          fields: uiText(activityMessages.fieldDefinition),
          concept: "dashboard",
        }),
      ).click();
      await entry(uiText(activityMessages.conceptRestored, { concept: "dashboard" })).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });

      const restored = await readConcept(conceptId);
      expect(restored?.definition).toBe(OLD_DEFINITION);
      expect(restored?.terms.find(({ locale }) => locale === FRENCH)?.term).toBe("tableau de bord");
      // A restore adds to the history and names the change it undid.
      const history = await readConceptHistory(conceptId);
      expect(history.slice(0, 2)).toEqual(edits);
      expect(history.slice(2).map(({ attributes }) => attributes.restoredFromEventId)).toEqual([
        edits[1]!.id,
        edits[0]!.id,
      ]);
      await expectEditorOffers(world, STRING, {
        source: "dashboard",
        target: "tableau de bord",
        not: "panneau",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.history.export
  it(
    "HL-1660: exports the filtered activity log as CSV",
    async () => {
      const { page, project, owner } = await provisionWorld();
      const glossary = await seedEditorGlossary(project, []);
      const created = await requestAs(owner, "POST", glossaryApi(glossary.id, "/concepts"), {
        primaryTerm: "invoice",
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      await openSettings(page, project, glossary);
      await turnOver(page, glossary, "caseSensitive", "defaultCaseSensitive");
      await turnOver(page, glossary, "wordForms", "defaultIncludeWordForms");

      await openPage(
        page,
        `${glossaryPath(project.organizationSlug, glossary.id)}?tab=activity`,
        "page-glossary",
      );
      const activity = page.getByTestId("glossary-activity");
      const entries = timelineRows(activity);
      const conceptAdded = entries.filter({
        hasText: uiText(activityMessages.conceptCreated, { concept: "invoice" }),
      });
      await conceptAdded.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await activity
        .getByRole("button", { name: uiText(viewToolbarMessages.filterAriaLabel) })
        .click();
      await page.getByRole("menuitem", { name: uiText(activityMessages.filterType) }).click();
      await page
        .getByRole("menuitemcheckbox", {
          name: uiText(activityMessages.filterSettings),
          exact: true,
        })
        .click();
      await page.keyboard.press("Escape");
      await conceptAdded.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => expect(await entries.count()).toBe(2), STORED);

      const file = await downloadWith(
        page,
        activity.getByRole("button", { name: uiText(activityMessages.exportLog), exact: true }),
      );
      expect(file.filename).toMatch(/-activity\.csv$/);
      const [header, ...rows] = parseCsv(file.body.toString("utf8"));
      const records = rows.map((row) =>
        Object.fromEntries(header!.map((column, index) => [column, row[index]])),
      );

      // One row per changed field, as stored, newest first. The concept is filtered out.
      const stored = await db
        .select({ changes: schema.glossaryHistoryEvents.changes })
        .from(schema.glossaryHistoryEvents)
        .where(
          and(
            eq(schema.glossaryHistoryEvents.glossaryId, glossary.id),
            eq(schema.glossaryHistoryEvents.eventType, "settings_changed"),
          ),
        );
      expect(stored).toHaveLength(2);
      expect(records).toEqual([
        expect.objectContaining({
          type: "settings",
          action: "settings_changed",
          field: "defaultIncludeWordForms",
          before: "true",
          after: "false",
        }),
        expect.objectContaining({
          type: "settings",
          action: "settings_changed",
          field: "defaultCaseSensitive",
          before: "false",
          after: "true",
        }),
      ]);
      for (const { time, person } of records) {
        expect(Number.isNaN(Date.parse(time ?? ""))).toBe(false);
        expect(person).not.toBe("");
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.access
  it(
    "HL-1660: lets a view-only member change no setting and restore nothing, in the app or through the API",
    async () => {
      const { page, identity, project, owner } = await provisionWorld();
      const { brand, product } = await seedTwoGlossaries(
        project,
        concept({ [SOURCE]: "dashboard", [FRENCH]: "tableau de bord" }),
        concept({ [SOURCE]: "dashboard", [FRENCH]: "panneau" }),
      );
      const conceptId = brand.conceptIds[0]!;
      const edited = await requestAs(
        owner,
        "PATCH",
        glossaryApi(brand.id, `/concepts/${conceptId}`),
        { definition: "A page of charts." },
      );
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      const [edit] = await readConceptHistory(conceptId);
      const settings = await readGlossarySettings(brand.id);
      const stored = await readConcept(conceptId);
      const summary = uiText(activityMessages.conceptUpdated, {
        fields: uiText(activityMessages.fieldDefinition),
        concept: "dashboard",
      });
      const restoreButton = timelineRows(page)
        .filter({ hasText: summary })
        .getByRole("button", { name: uiText(historyMessages.undo), exact: true });

      // The admin can restore the edit, so the button is missing below because of the role.
      await openHistory(page, project, brand, conceptId);
      await restoreButton.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const reader = await addTeammate(identity, project.organizationId, "member", {
        firstName: "Robin",
        lastName: "Reader",
      });
      await switchTo(page, reader);
      await openSettings(page, project, brand);
      await waitForText(page, uiText(messages.viewOnly));
      for (const label of ["wordForms", "caseSensitive", "allowProposals"] as const) {
        expect(await settingSwitch(page, label).isDisabled(), label).toBe(true);
      }
      for (const label of [messages.addLanguage, projectsMessages.manage]) {
        expect(await page.getByRole("button", { name: uiText(label), exact: true }).count()).toBe(
          0,
        );
      }

      await openHistory(page, project, brand, conceptId);
      await timelineRows(page)
        .filter({ hasText: summary })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await waitForSettledPage(page);
      expect(await restoreButton.count()).toBe(0);

      const refused = { status: 403, body: { error: "forbidden" } };
      expect(
        await requestAs(reader, "PATCH", glossaryApi(brand.id), { defaultCaseSensitive: true }),
      ).toMatchObject(refused);
      expect(
        await requestAs(reader, "PUT", glossaryApi(brand.id, "/projects"), {
          attach: [],
          detach: [],
          orders: [{ projectId: project.projectId, glossaryIds: [product.id, brand.id] }],
        }),
      ).toMatchObject(refused);
      expect(
        await requestAs(
          reader,
          "POST",
          glossaryApi(brand.id, `/concepts/${conceptId}/history/${edit!.id}/restore`),
        ),
      ).toMatchObject(refused);

      expect(await readGlossarySettings(brand.id)).toEqual(settings);
      expect(await readGlossaryOrder(project.projectId)).toEqual([brand.id, product.id]);
      expect(await readConcept(conceptId)).toEqual(stored);
      expect(await readConceptHistory(conceptId)).toHaveLength(1);
      expect(await offeredTerms(reader, project, "Open the dashboard")).toEqual([
        "dashboard → tableau de bord",
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
