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
 * Glossary proposals: a contributor proposes a term, a manager approves or rejects it, and only an
 * approved term reaches the editor, its QA check and AI translation.
 */
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { glossaryProposalsMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-proposals.messages";
import { glossarySettingsPanelMessages as settingsMessages } from "@/packages/glossaries/editing-glossaries/glossary-settings-panel.messages";
import { inboxNotificationsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-notifications.messages";
import { contentEditorGlossaryChecksMessages as checks } from "../../packages/content-editor/using-glossaries/glossary-checks.messages";
import { glossaryConceptCardMessages } from "../../packages/content-editor/using-glossaries/glossary-concept-card.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { e2eUrl, organizationPath } from "../constants";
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
  typeTranslation,
} from "../helpers/content-editor-fixture";
import {
  conceptCard,
  countQaChecks,
  expectQaCheck,
  expectTermStatus,
  openEditorTool,
  seedEditorGlossary,
} from "../helpers/editor-glossary-tm-fixture";
import { signInSeparately } from "../helpers/glossary-access-fixture";
import {
  countGlossaryTermRows,
  glossaryPath,
  liveConceptIds,
  waitForText,
} from "../helpers/glossary-concept-fixture";
import {
  glossaryApi,
  offeredTerms,
  readGlossarySettings,
  readReview,
  termsSentToAi,
} from "../helpers/glossary-review-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { createApiKey } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
/** For the test that also waits for two AI jobs. */
const AI_TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;

const SOURCE = "en-US";
const FRENCH = "fr-FR";

/** Holds an approved term, `checkout`, and the word most tests propose, `dashboard`. */
const STRING = "Open the dashboard before checkout";
const APPROVED = "checkout → paiement";
const PROPOSED = "dashboard → tableau de bord";

// Messages from go-svc, which the app shows as they are.
const ALREADY_REVIEWED = "These proposals have already been reviewed";
const DUPLICATE_TERM = "A term with the same locale and text already exists in this glossary";

/**
 * Signs in as the admin of a new workspace whose project has one string and a glossary with
 * `checkout → paiement`. The workspace has a glossary manager and a contributor, a translator,
 * who may not edit the workspace's glossary.
 */
async function provisionWorld() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, [
    { key: "home.dashboard", sourceText: STRING },
  ]);
  const glossary = await seedEditorGlossary(project, [
    {
      primaryTerm: "checkout",
      terms: [
        { locale: SOURCE, term: "checkout" },
        { locale: FRENCH, term: "paiement" },
      ],
    },
  ]);
  const manager = await addTeammate(owner, project.organizationId, "localization_manager", {
    firstName: "Mona",
    lastName: "Manager",
  });
  const contributor = await addTeammate(owner, project.organizationId, "translator", {
    firstName: "Camille",
    lastName: "Contributor",
  });
  return { page, owner, project, file, glossary, manager, contributor };
}
type World = Awaited<ReturnType<typeof provisionWorld>>;

function openProposals(page: Page, { project, glossary }: World) {
  return openPage(
    page,
    `${glossaryPath(project.organizationSlug, glossary.id)}?tab=proposals`,
    "page-glossary",
  );
}

/** A proposal's row on the Proposals tab, by its translation. */
function proposalRow(page: Page, translation: string) {
  return page.getByRole("row").filter({ has: page.getByText(translation, { exact: true }) });
}

function proposeButton(page: Page) {
  return page
    .getByTestId("page-glossary")
    .getByRole("button", { name: uiText(messages.proposeTerm), exact: true });
}

function approveButton(page: Page, term: string) {
  return page.getByRole("button", { name: uiText(messages.approveTerm, { term }), exact: true });
}

function rejectButton(page: Page, term: string) {
  return page.getByRole("button", { name: uiText(messages.rejectTerm, { term }), exact: true });
}

/** Fills in the Propose term form for French, and sends it. */
async function sendProposal(
  page: Page,
  input: { source: string; translation: string; reason?: string },
) {
  const form = await openDialog(page, proposeButton(page), uiText(messages.proposeTerm));
  const language = formatLocaleDisplayName({ formatMessage: (m) => uiText(m) }, SOURCE);
  await form
    .getByLabel(uiText(messages.sourceTerm, { language }), { exact: true })
    .fill(input.source);
  // The glossary's only target language, French, is picked already.
  await form.getByLabel(uiText(messages.translation), { exact: true }).fill(input.translation);
  await form.getByLabel(uiText(messages.why), { exact: true }).fill(input.reason ?? "");
  await form.getByRole("button", { name: uiText(messages.submit), exact: true }).click();
  return form;
}

type Proposal = { termId: string; conceptId: string };

/** Proposes a French term through the API, and returns its response. */
function requestProposal({ glossary }: World, person: Teammate, source: string, target: string) {
  return requestAs(person, "POST", glossaryApi(glossary.id, "/proposals"), {
    sourceTerm: source,
    locale: FRENCH,
    translation: target,
  });
}

/** Has the contributor propose a French term through the API. */
async function seedProposal(world: World, source: string, target: string) {
  const { status, body } = await requestProposal(world, world.contributor, source, target);
  expect(status, JSON.stringify(body)).toBe(201);
  return body.proposal as Proposal;
}

function requestReview(
  { glossary }: World,
  person: Teammate,
  termIds: string[],
  decision: "approve" | "reject",
) {
  return requestAs(person, "POST", glossaryApi(glossary.id, "/proposals/review"), {
    termIds,
    decision,
  });
}

/** The review of a proposal nobody has decided on yet. */
const WAITING = { status: "proposed", reviewedBy: null, reason: null, archived: false };

/** Opens the world's string in the editor as the signed-in person. */
async function openString(page: Page, { project, file }: World) {
  await openContentEditor(page, project, file.sourcePath);
  const row = editorRow(page, STRING);
  await openRow(row);
  await openEditorTool(page, "glossary");
  // The approved term shows once the editor has looked the string up.
  await conceptCard(page, "checkout").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return row;
}

describe("glossary proposals", () => {
  useE2eBrowser();

  // @journey term.propose
  it(
    "HL-1659: uses a proposed term in the editor, QA and AI only after a manager approves it",
    async () => {
      const world = await provisionWorld();
      const { page, owner, project, glossary, manager, contributor } = world;
      const { secret } = await createApiKey(page, owner);
      const reason = "The product team calls this page the dashboard.";

      const session = await signInSeparately(contributor.identity);
      let conceptId = "";
      try {
        await openProposals(session.page, world);
        const form = await sendProposal(session.page, {
          source: "dashboard",
          translation: "tableau de bord",
          reason,
        });
        await waitForDone(session.page, doneMarkMessages.sent);
        await form.waitFor({ state: "hidden" });
        const ids = await liveConceptIds(glossary.id, "dashboard");
        expect(ids).toHaveLength(1);
        conceptId = ids[0]!;

        const row = proposalRow(session.page, "tableau de bord");
        await row.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        const text = await row.innerText();
        expect(text).toContain(contributor.displayName);
        expect(text).toContain(reason);
        expect(text).toContain(uiText(messages.addsConcept, { concept: "dashboard" }));
      } finally {
        await session.context.close();
      }
      expect(await readReview(conceptId)).toEqual({
        concept: { status: "proposed", archived: false },
        terms: { dashboard: WAITING, "tableau de bord": WAITING },
      });

      // Before the review nothing uses it. The approved term shows that the lookups ran.
      const withoutTerm = "Ouvrir le panneau avant le paiement";
      const missing = uiText(checks.missingTermMessage, {
        sourceTerm: "dashboard",
        targetTerm: "tableau de bord",
      });
      await switchTo(page, manager);
      const before = await openString(page, world);
      expect(await conceptCard(page, "dashboard").count()).toBe(0);
      await openEditorTool(page, "qa");
      await typeTranslation(page, before, withoutTerm);
      await expectQaCheck(page, uiText(checks.compliancePassMessage));
      expect(await countQaChecks(page, missing)).toBe(0);
      expect(await offeredTerms(manager, project, STRING)).toEqual([APPROVED]);
      expect(await termsSentToAi(secret, project, STRING)).toEqual([APPROVED]);

      await openProposals(page, world);
      await approveButton(page, "tableau de bord").click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, messages.approvedMark);
      // Approving the translation approves the new concept and its source term too.
      const approved = {
        status: "approved",
        reviewedBy: manager.userId,
        reason: null,
        archived: false,
      };
      expect(await readReview(conceptId)).toEqual({
        concept: { status: "approved", archived: false },
        terms: { dashboard: approved, "tableau de bord": approved },
      });

      const after = await openString(page, world);
      const card = conceptCard(page, "dashboard");
      await card.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Only the first card is open, but a closed one lists its terms too.
      await expectTermStatus(
        card,
        "tableau de bord",
        uiText(glossaryConceptCardMessages.glossaryPreferred),
      );
      await openEditorTool(page, "qa");
      await typeTranslation(page, after, withoutTerm);
      await expectQaCheck(page, missing);
      expect(await offeredTerms(manager, project, STRING)).toEqual([APPROVED, PROPOSED]);
      expect(await termsSentToAi(secret, project, STRING)).toEqual([APPROVED, PROPOSED]);
    },
    AI_TEST_TIMEOUT_MS,
  );

  // @journey term.propose.reject
  it(
    "HL-1659: keeps a rejected term out of the editor, and tells its proposer why in the inbox",
    async () => {
      const world = await provisionWorld();
      const { page, project, glossary, manager, contributor } = world;
      const { conceptId } = await seedProposal(world, "dashboard", "planche de bord");
      const note = "This is the part of a car.";

      await switchTo(page, manager);
      await openProposals(page, world);
      const dialog = await openDialog(
        page,
        rejectButton(page, "planche de bord"),
        uiText(messages.rejectTitle, { count: 1 }),
      );
      await dialog
        .getByRole("button", { name: uiText(messages.reasonMeaning), exact: true })
        .click();
      await dialog.getByLabel(uiText(messages.rejectNote), { exact: true }).fill(note);
      await dialog.getByRole("button", { name: uiText(messages.reject), exact: true }).click();
      await waitForDone(page, messages.rejectedMark);

      const rejected = {
        status: "rejected",
        reviewedBy: manager.userId,
        // Written by go-svc, so it has no message.
        reason: `Wrong meaning: ${note}`,
        archived: true,
      };
      expect(await readReview(conceptId)).toEqual({
        concept: { status: "rejected", archived: true },
        terms: { dashboard: rejected, "planche de bord": rejected },
      });
      expect(await offeredTerms(manager, project, STRING)).toEqual([APPROVED]);
      await openString(page, world);
      expect(await conceptCard(page, "dashboard").count()).toBe(0);

      await switchTo(page, contributor);
      // The Inbox has no test ID: its row below is what to wait for.
      await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/inbox")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByRole("link")
        .filter({ hasText: "planche de bord" })
        .click({ timeout: UI_TIMEOUT_MS });
      const notice = page.getByRole("region", {
        name: uiText(inboxNotificationsMessages.glossaryPanelLabel),
        exact: true,
      });
      for (const text of [
        uiText(inboxNotificationsMessages.glossaryProposalRejected, {
          count: 1,
          glossary: glossary.name,
        }),
        uiText(inboxNotificationsMessages.glossaryReasonWrongMeaning),
        note,
      ]) {
        await notice
          .getByText(text, { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.propose.many
  it(
    "HL-1659: approves several selected proposals at once, and leaves the others waiting",
    async () => {
      const world = await provisionWorld();
      const { page, project, manager } = world;
      const dashboard = await seedProposal(world, "dashboard", "tableau de bord");
      const report = await seedProposal(world, "report", "rapport");
      const invoice = await seedProposal(world, "invoice", "facture");
      const text = "Open the report and the invoice on the dashboard";

      await switchTo(page, manager);
      expect(await offeredTerms(manager, project, text)).toEqual([]);
      await openProposals(page, world);
      for (const term of ["tableau de bord", "rapport"]) {
        await page
          .getByRole("checkbox", { name: uiText(messages.selectTerm, { term }), exact: true })
          .click({ timeout: UI_TIMEOUT_MS });
      }
      await page
        .getByRole("button", { name: uiText(messages.approveSelected), exact: true })
        .click();
      await waitForText(page, uiText(messages.approved, { count: 2 }));
      await proposalRow(page, "rapport").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await proposalRow(page, "facture").count()).toBe(1);

      for (const [{ conceptId }, term] of [
        [dashboard, "tableau de bord"],
        [report, "rapport"],
      ] as const) {
        const review = await readReview(conceptId);
        expect(review.concept?.status).toBe("approved");
        expect(review.terms[term]).toMatchObject({
          status: "approved",
          reviewedBy: manager.userId,
        });
      }
      expect((await readReview(invoice.conceptId)).terms["facture"]).toEqual(WAITING);
      expect(await offeredTerms(manager, project, text)).toEqual([PROPOSED, "report → rapport"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.propose.many
  it(
    "HL-1659: tells the second of two managers that a proposal was already reviewed",
    async () => {
      const world = await provisionWorld();
      const { page, owner, project, manager } = world;
      const { conceptId, termId } = await seedProposal(world, "dashboard", "tableau de bord");
      const second = await addTeammate(owner, project.organizationId, "localization_manager", {
        firstName: "Sam",
        lastName: "Second",
      });

      const session = await signInSeparately(second.identity);
      try {
        // Both have the proposal open before either decides.
        await openProposals(session.page, world);
        const dialog = await openDialog(
          session.page,
          rejectButton(session.page, "tableau de bord"),
          uiText(messages.rejectTitle, { count: 1 }),
        );
        await switchTo(page, manager);
        await openProposals(page, world);
        await approveButton(page, "tableau de bord").click({ timeout: UI_TIMEOUT_MS });
        await waitForDone(page, messages.approvedMark);
        const reviewed = await readReview(conceptId);
        expect(reviewed.terms["tableau de bord"]).toMatchObject({
          status: "approved",
          reviewedBy: manager.userId,
        });

        await dialog.getByRole("button", { name: uiText(messages.reject), exact: true }).click();
        await waitForText(session.page, ALREADY_REVIEWED);
        // The list catches up with the first manager's decision.
        await waitForText(session.page, uiText(messages.emptyTitle));
        expect(await requestReview(world, second, [termId], "reject")).toMatchObject({
          status: 409,
          body: { error: "glossary_proposals_already_reviewed" },
        });
        expect(await readReview(conceptId)).toEqual(reviewed);
      } finally {
        await session.context.close();
      }

      // One decision in the history, and one notice for the proposer.
      const reviews = await db
        .select({ actorUserId: schema.glossaryHistoryEvents.actorUserId })
        .from(schema.glossaryHistoryEvents)
        .where(
          and(
            eq(schema.glossaryHistoryEvents.termId, termId),
            eq(schema.glossaryHistoryEvents.eventType, "reviewed"),
          ),
        );
      expect(reviews).toEqual([{ actorUserId: manager.userId }]);
      const notices = await db
        .select({ type: schema.issueNotifications.type })
        .from(schema.issueNotifications)
        .where(eq(schema.issueNotifications.recipientUserId, world.contributor.userId));
      expect(notices).toEqual([{ type: "glossary_proposal_approved" }]);
      expect(await offeredTerms(manager, project, STRING)).toEqual([APPROVED, PROPOSED]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.propose.refused
  it(
    "HL-1659: refuses a proposal for a term the glossary already has in that language",
    async () => {
      const world = await provisionWorld();
      const { page, project, glossary, contributor } = world;
      const termRows = await countGlossaryTermRows(glossary.id);

      await switchTo(page, contributor);
      await openProposals(page, world);
      // The same term in other letter case is the same term.
      const form = await sendProposal(page, { source: "Checkout", translation: "Paiement" });
      await waitForText(page, DUPLICATE_TERM);
      expect(await form.isVisible()).toBe(true);
      expect(await requestProposal(world, contributor, "checkout", "paiement")).toMatchObject({
        status: 409,
        body: { error: "duplicate_glossary_concept_term" },
      });

      expect(await countGlossaryTermRows(glossary.id)).toBe(termRows);
      expect((await readReview(glossary.conceptIds[0]!)).terms["paiement"]).toMatchObject({
        status: "approved",
        reviewedBy: null,
      });
      expect(await offeredTerms(contributor, project, STRING)).toEqual([APPROVED]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.propose.refused
  it(
    "HL-1659: takes no proposals once Let contributors propose terms is off",
    async () => {
      const world = await provisionWorld();
      const { page, project, glossary, manager, contributor } = world;
      const termRows = await countGlossaryTermRows(glossary.id);
      const path = glossaryPath(project.organizationSlug, glossary.id);

      await switchTo(page, contributor);
      await openPage(page, path, "page-glossary");
      await proposeButton(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await switchTo(page, manager);
      await openPage(page, `${path}?tab=settings`, "page-glossary");
      const allow = page.getByRole("switch", {
        name: uiText(settingsMessages.allowProposals),
        exact: true,
      });
      await allow.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await allow.getAttribute("aria-checked")).toBe("true");
      await allow.click();
      await waitForDone(page, doneMarkMessages.saved);
      expect((await readGlossarySettings(glossary.id))?.allowProposals).toBe(false);

      await switchTo(page, contributor);
      await openPage(page, path, "page-glossary");
      await waitForSettledPage(page);
      expect(await proposeButton(page).count()).toBe(0);
      expect(
        await requestProposal(world, contributor, "dashboard", "tableau de bord"),
      ).toMatchObject({ status: 403, body: { error: "glossary_proposals_disabled" } });
      expect(await countGlossaryTermRows(glossary.id)).toBe(termRows);
      expect(await offeredTerms(contributor, project, STRING)).toEqual([APPROVED]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.propose.roles
  it(
    "HL-1659: does not let a contributor review a proposal, in the app or through the API",
    async () => {
      const world = await provisionWorld();
      const { page, project, contributor } = world;
      const { conceptId, termId } = await seedProposal(world, "dashboard", "tableau de bord");

      await switchTo(page, contributor);
      await openProposals(page, world);
      const row = proposalRow(page, "tableau de bord");
      await row.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await row.getByRole("button").count()).toBe(0);
      expect(await page.getByRole("checkbox").count()).toBe(0);

      for (const decision of ["approve", "reject"] as const) {
        expect(await requestReview(world, contributor, [termId], decision)).toMatchObject({
          status: 403,
          body: { error: "forbidden" },
        });
      }
      expect(await readReview(conceptId)).toEqual({
        concept: { status: "proposed", archived: false },
        terms: { dashboard: WAITING, "tableau de bord": WAITING },
      });
      expect(await offeredTerms(contributor, project, STRING)).toEqual([APPROVED]);
    },
    TEST_TIMEOUT_MS,
  );
});
