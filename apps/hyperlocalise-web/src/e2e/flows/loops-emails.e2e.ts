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
 * HL-2022: marketing emails from Loops. An automation imports them as files, and people push the approved
 * translations back from the editor as unpublished copies. Loops is docker/loops-mock-e2e, at its real
 * address.
 */
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { loopsConnectionPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/loops-connection-panel.messages";
import { LOOPS_PIPES_SLUG } from "@/lib/loops/constants";
import { loopsPushUiMessages as pushMessages } from "@/lib/loops/loops-push-ui.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  chooseFormMenuItem,
  formButton,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  approveAllTranslations,
  editorRow,
  readTranslations,
  SAVED,
  saveDraft,
} from "../helpers/content-editor-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
  deleteLoopsEmail,
  editLoopsEmail,
  type LoopsEmail,
  type LoopsTeam,
  loopsTexts,
  loadLoopsTeam,
  readLoopsEmails,
  readLoopsFiles,
  seedLoopsAutomation,
  setLoopsMode,
} from "../helpers/loops-fixture";
import {
  connectWithToken,
  expectLostTagIsFlagged,
  openEmail,
  readTranslationsBySource,
  runServiceAutomation,
  writeApprovedTranslations,
} from "../helpers/marketing-email-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const FERRY = "100";
const FERRY_FR = "Ferry welcome [fr-FR]";

const ferryEmail = (changes: Partial<LoopsEmail> = {}): LoopsEmail => ({
  id: FERRY,
  name: "Ferry welcome",
  sent: true,
  subject: "Welcome aboard, {contact.firstName}",
  previewText: "Your ticket is inside",
  fromName: "Harbour Ferries",
  fromEmail: "crew",
  contactPropertiesFallbacks: { firstName: "sailor" },
  lmx: ferryLmx("Your first crossing is free.", "Tea &amp; cake on board.", "Book now"),
  ...changes,
});
const ferryLmx = (greeting: string, tea: string, button: string) =>
  [
    '<Style bodyColor="#ffffff" />',
    `<H1>${greeting}</H1>`,
    `<Paragraph>${tea}</Paragraph>`,
    `<Button href="https://ferry.example/book">${button}</Button>`,
    '<Component componentId="footer" />',
  ].join("");

/** What the project holds: each source text, with its translation. */
const FRENCH_TEXTS = {
  "Welcome aboard, {contact.firstName}": "Bienvenue à bord, {contact.firstName}",
  "Your ticket is inside": "Votre billet est ici",
  "Your first crossing is free.": "Votre première traversée est gratuite.",
  "Tea &amp; cake on board.": "Thé & gâteaux à bord.",
  "Book now": "Réserver",
};
/** What Loops holds. */
const FRENCH = {
  subject: "Bienvenue à bord, {contact.firstName}",
  previewText: "Votre billet est ici",
  lmx: ferryLmx("Votre première traversée est gratuite.", "Thé &amp; gâteaux à bord.", "Réserver"),
};

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, text]) => [source, { text, status: "approved" }]),
  );

/** A project with an automation that imports the team's emails with the owner's key. */
async function provisionLoops(
  page: Page,
  team: LoopsTeam,
  {
    targetLocales,
    transactionalIds,
  }: { targetLocales?: string[]; transactionalIds?: string[] } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Loops E2E", {
    sourceLocale: "en",
    targetLocales,
  });
  const key = await connectWithToken(owner, LOOPS_PIPES_SLUG);
  await loadLoopsTeam(key, team);
  const automationId = await seedLoopsAutomation(project, owner, { transactionalIds });
  const run = (pushed?: { sourcePaths: string[] }) =>
    runServiceAutomation(page, project, automationId, pushed);
  /** Pushes every email that was imported. */
  const push = async () => run({ sourcePaths: Object.values(await readLoopsFiles(automationId)) });
  return { owner, project, key, automationId, run, push };
}

async function openFerryEmail(page: Page, project: NativeProjectFixture, automationId: string) {
  await openEmail(page, project, (await readLoopsFiles(automationId))[FERRY]!);
}

const pushed = (pushedLocales: number, failedLocales = 0) => ({
  output: { pushLoopsEmails: { pushedLocales, failedLocales } },
});

describe("Loops emails", () => {
  useE2eBrowser();

  // @journey connect.email.loops > connect.email.loops.publish
  it(
    "imports the emails, and pushes an approved translation back as an unpublished copy",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Loops E2E", {
        sourceLocale: "en",
      });
      const key = await connectWithToken(owner, LOOPS_PIPES_SLUG);
      await loadLoopsTeam(key, {
        components: [{ id: "footer", name: "Footer", lmx: "<Paragraph>Harbour Ltd</Paragraph>" }],
        // Loops lists ten at a time. Copies in other languages are not emails to translate.
        transactional: [
          ...Array.from({ length: 10 }, (_, index) =>
            ferryEmail({ id: `${index + 1}`, name: `Old copy ${index} [de-DE]` }),
          ),
          ferryEmail(),
        ],
      });

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/new"),
        "page-automation-new",
      );
      await waitForSettledPage(page);
      await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate emails");
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Import the emails.");
      await chooseFormMenuItem(
        page,
        uiText(formMessages.addTool),
        uiText(formMessages.syncLoopsTitle),
      );
      await formButton(page, uiText(newPageMessages.createAutomation)).click();
      await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const automationId = new URL(page.url()).pathname.split("/").at(-1)!;
      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importLoopsEmails: { imported: 1, skipped: 10, failed: 0 } },
      });

      const before = await readLoopsEmails(key);
      await openFerryEmail(page, project, automationId);
      // The footer belongs to all emails, so it is not here to translate.
      expect(await page.locator("[data-segment-row]").count()).toBe(5);
      await expectLostTagIsFlagged(
        page,
        editorRow(page, "Welcome aboard, {contact.firstName}"),
        "Bienvenue à bord",
        "contact.firstName",
      );
      for (const [source, text] of Object.entries(FRENCH_TEXTS)) {
        await saveDraft(page, editorRow(page, source), text);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(5);
      }, SAVED);
      // Nothing goes out before it is approved.
      const push = { sourcePaths: Object.values(await readLoopsFiles(automationId)) };
      expect(await runServiceAutomation(page, project, automationId, push)).toMatchObject(
        pushed(0),
      );
      expect(await readLoopsEmails(key)).toEqual(before);

      await openFerryEmail(page, project, automationId);
      await approveAllTranslations(page, project.projectId, 5);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      await page
        .getByRole("dialog", { name: uiText(pushMessages.selectItemsTitle) })
        .getByRole("button", { name: uiText(pushMessages.pushSelectedItems, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const result = await waitForAutomationRuns(automationId, 3);
      expect(result, JSON.stringify(result)).toMatchObject({ status: "succeeded", ...pushed(1) });

      const { [FERRY_FR]: copy, ...rest } = await readLoopsEmails(key);
      expect(copy).toMatchObject({
        ...FRENCH,
        kind: "transactional",
        sent: false,
        languageCode: "fr",
        fromName: "Harbour Ferries",
        contactPropertiesFallbacks: { firstName: "sailor" },
      });
      expect(rest).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.loops > connect.email.loops.kinds
  it(
    "translates campaigns and workflow emails, also into Japanese, and imports only what was chosen",
    async () => {
      const page = getE2ePage();
      const paragraph = (text: string) => `<Paragraph>${text}</Paragraph>`;
      const team = {
        transactional: [ferryEmail()],
        campaigns: [
          { id: "200", name: "Promo [Q4]", subject: "Sale", lmx: paragraph("Half price") },
        ],
        workflows: [
          {
            id: "300",
            name: "Onboarding",
            emails: {
              n1: { id: "301", name: "Day one", subject: "Day one", lmx: paragraph("Hello") },
            },
          },
        ],
      };
      const { owner, project, key, run, push } = await provisionLoops(page, team, {
        targetLocales: ["ja-JP"],
      });
      const chosen = await seedLoopsAutomation(project, owner, { campaignIds: ["200"] });
      expect(await runServiceAutomation(page, project, chosen)).toMatchObject({
        output: { importLoopsEmails: { imported: 1, failed: 0 } },
      });
      expect(Object.keys(await readLoopsFiles(chosen))).toEqual(["200"]);

      expect(await run()).toMatchObject({
        output: { importLoopsEmails: { imported: 3, failed: 0 } },
      });
      await writeApprovedTranslations(project, "ja-JP", {
        Sale: "セール",
        "Half price": "半額",
        "Day one": "一日目",
        Hello: "こんにちは",
      });
      const first = await push();
      expect(first.output, JSON.stringify(first)).toMatchObject(pushed(2).output);
      expect(await readLoopsEmails(key)).toMatchObject({
        "Promo [Q4] [ja-JP]": {
          kind: "campaign",
          sent: false,
          subject: "セール",
          lmx: paragraph("半額"),
          languageCode: "ja",
        },
        // Loops cannot copy a workflow.
        "Onboarding / n1 [ja-JP]": {
          kind: "transactional",
          sent: false,
          subject: "一日目",
          lmx: paragraph("こんにちは"),
        },
      });

      // The copies are read again to update them.
      await writeApprovedTranslations(project, "ja-JP", { "Half price": "全品半額" });
      expect((await push()).output).toMatchObject(pushed(1).output);
      const emails = await readLoopsEmails(key);
      expect(Object.keys(emails)).toHaveLength(5);
      expect(emails["Promo [Q4] [ja-JP]"]).toMatchObject({
        subject: "セール",
        lmx: paragraph("全品半額"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.loops > connect.email.loops.languages
  it(
    "keeps French and Canadian French apart, and says when Loops cannot name the language",
    async () => {
      const page = getE2ePage();
      const { project, key, run, push } = await provisionLoops(
        page,
        { transactional: [ferryEmail()] },
        { targetLocales: ["fr-FR", "fr-CA", "fil-PH"] },
      );
      await run();
      for (const [locale, preview] of [
        ["fr-FR", "Votre billet est ici"],
        ["fr-CA", "Votre billet est ci-joint"],
        ["fil-PH", "Nasa loob ang tiket"],
      ] as const) {
        await writeApprovedTranslations(project, locale, {
          ...FRENCH_TEXTS,
          "Your ticket is inside": preview,
        });
      }
      const labelled = await push();
      expect(labelled.output, JSON.stringify(labelled)).toMatchObject({
        pushLoopsEmails: { pushedLocales: 3, warnings: [expect.stringContaining("fil-PH")] },
      });
      const emails = await readLoopsEmails(key);
      expect(loopsTexts(emails[FERRY_FR]!)).toEqual(FRENCH);
      expect(emails).toMatchObject({
        [FERRY_FR]: { languageCode: "fr" },
        "Ferry welcome [fr-CA]": { languageCode: "fr", previewText: "Votre billet est ci-joint" },
        "Ferry welcome [fil-PH]": { previewText: "Nasa loob ang tiket" },
      });
      // Filipino must not become Finnish.
      expect(emails["Ferry welcome [fil-PH]"]!.languageCode).toBeUndefined();

      // Loops takes languages only once the team turned translations on.
      await loadLoopsTeam(key, { translations: false, transactional: [ferryEmail()] });
      expect((await push()).output).toMatchObject({
        pushLoopsEmails: {
          pushedLocales: 3,
          failedLocales: 0,
          warnings: expect.arrayContaining([expect.stringContaining("Enable LLM translation")]),
        },
      });
      expect(loopsTexts((await readLoopsEmails(key))[FERRY_FR]!)).toEqual(FRENCH);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.loops > connect.email.loops.again
  it(
    "asks only for the text that changed, and updates the copy it made before",
    async () => {
      const page = getE2ePage();
      const { project, key, automationId, run, push } = await provisionLoops(page, {
        transactional: [ferryEmail()],
      });
      await run();
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      expect((await push()).output).toMatchObject(pushed(1).output);
      const first = (await readLoopsEmails(key))[FERRY_FR]!;
      // Nothing changed, so there is nothing to push.
      expect((await push()).output).toMatchObject(pushed(0).output);
      const files = await readLoopsFiles(automationId);

      // A marketer changes the preview text only.
      await editLoopsEmail(key, FERRY, { previewText: "Your ticket is attached" });
      await run();
      const { "Your ticket is attached": preview, ...kept } = await readTranslationsBySource(
        project.projectId,
      );
      expect(preview?.status ?? "missing").not.toBe("approved");
      const { "Your ticket is inside": _old, ...unchanged } = FRENCH_TEXTS;
      expect(kept).toEqual(approved(unchanged));

      // Then a new paragraph, and another name.
      const lmx = `<Paragraph>Children sail free.</Paragraph>${ferryEmail().lmx}`;
      await editLoopsEmail(key, FERRY, { name: "Ferry hello", lmx });
      await run();
      expect(await readLoopsFiles(automationId)).toEqual(files);

      await openFerryEmail(page, project, automationId);
      await saveDraft(page, editorRow(page, "Children sail free."), "Gratuit pour les enfants.");
      await vi.waitFor(async () => {
        expect(await readTranslationsBySource(project.projectId)).toHaveProperty([
          "Children sail free.",
        ]);
      }, SAVED);
      // The copy has no place for the new paragraph, so it waits until all is approved.
      const early = await push();
      expect(early.output, JSON.stringify(early)).toMatchObject({
        pushLoopsEmails: { pushedLocales: 0, warnings: [expect.stringContaining("Approve")] },
      });
      expect((await readLoopsEmails(key))[FERRY_FR]).toEqual(first);

      await writeApprovedTranslations(project, "fr-FR", {
        ...unchanged,
        "Your ticket is attached": "Votre billet est ci-joint",
        "Children sail free.": "Gratuit pour les enfants.",
      });
      expect((await push()).output).toMatchObject(pushed(1).output);
      const emails = Object.values(await readLoopsEmails(key));
      expect(emails.map(({ id }) => id)).toEqual([FERRY, first.id]);
      expect(loopsTexts(emails[1]!)).toEqual({
        subject: FRENCH.subject,
        previewText: "Votre billet est ci-joint",
        lmx: `<Paragraph>Gratuit pour les enfants.</Paragraph>${FRENCH.lmx}`,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.loops > connect.email.loops.trouble
  it(
    "waits while Loops is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { project, key, run, push } = await provisionLoops(
        page,
        { transactional: [ferryEmail()] },
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      await setLoopsMode(key, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importLoopsEmails: { imported: 1, failed: 0 },
      });
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      await writeApprovedTranslations(project, "de-DE", {
        ...FRENCH_TEXTS,
        "Your ticket is inside": "Ihr Ticket ist dabei",
      });

      // A copy takes two saves: the email, and its text. The German text fails, and is tried three times.
      await setLoopsMode(key, "failing", { after: 3, times: 3 });
      const failed = await push();
      expect(failed.output, JSON.stringify(failed)).toMatchObject({
        pushLoopsEmails: {
          pushedLocales: 1,
          failedLocales: 1,
          warnings: [expect.stringContaining("de-DE")],
        },
      });
      const half = await readLoopsEmails(key);
      expect(loopsTexts(half[FERRY_FR]!)).toEqual(FRENCH);

      // The second push fills the German copy that it already made, and leaves the French one.
      expect((await push()).output).toMatchObject(pushed(1).output);
      const whole = await readLoopsEmails(key);
      expect(Object.keys(whole)).toEqual(Object.keys(half));
      expect(whole[FERRY_FR]).toEqual(half[FERRY_FR]);
      expect(whole["Ferry welcome [de-DE]"]).toMatchObject({
        previewText: "Ihr Ticket ist dabei",
        contactPropertiesFallbacks: { firstName: "sailor" },
      });

      // Somebody deletes the French copy in Loops. The next push makes it again.
      await deleteLoopsEmail(key, whole[FERRY_FR]!.id);
      expect((await push()).output).toMatchObject(pushed(1).output);
      expect(loopsTexts((await readLoopsEmails(key))[FERRY_FR]!)).toEqual(FRENCH);

      await setLoopsMode(key, "expired");
      for (const refused of [await run(), await push()]) {
        expect(refused).toMatchObject({ status: "failed" });
        expect(JSON.stringify(refused)).toContain("Reconnect Loops");
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.loops > connect.email.loops.connect
  it(
    "refuses a wrong key, keeps translators out, and keeps the translations once disconnected",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Loops E2E", {
        sourceLocale: "en",
      });
      const [wrong, key] = [`wrong${project.projectId}`, `right${project.projectId}`].map((text) =>
        text.replaceAll(/\W/g, ""),
      ) as [string, string];
      await loadLoopsTeam(wrong, {});
      await setLoopsMode(wrong, "expired");
      await loadLoopsTeam(key, { transactional: [ferryEmail()] });

      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { row, connect, manage } = integrationRow(page, LOOPS_PIPES_SLUG);
      const saveKey = async (value: string) => {
        await row.getByLabel(uiText(panelMessages.apiKeyLabel), { exact: true }).fill(value);
        await row.getByRole("button", { name: uiText(panelMessages.save), exact: true }).click();
      };
      await connect.click();
      await saveKey(wrong);
      await page.getByText("Loops rejected this API key.").waitFor({ timeout: UI_TIMEOUT_MS });
      await saveKey(key);
      await waitForDone(page, doneMarkMessages.saved);

      const automationId = await seedLoopsAutomation(project, owner);
      const run = (pushedPaths?: { sourcePaths: string[] }) =>
        runServiceAutomation(page, project, automationId, pushedPaths);
      expect(await run()).toMatchObject({ output: { importLoopsEmails: { imported: 1 } } });
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      const push = { sourcePaths: Object.values(await readLoopsFiles(automationId)) };
      expect(await run(push)).toMatchObject(pushed(1));
      const emails = await readLoopsEmails(key);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        requestAs(translator, "PUT", `/pipes/${LOOPS_PIPES_SLUG}/settings`, { secret: key }),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403]);
      await switchTo(page, translator);
      await openFerryEmail(page, project, automationId);
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      await manage.click();
      await row
        .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await connect.waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await run()).toMatchObject({ status: "failed" });
      expect(await run(push)).toMatchObject({ status: "failed" });
      expect(await readTranslationsBySource(project.projectId)).toEqual(approved(FRENCH_TEXTS));
      expect(await readLoopsEmails(key)).toEqual(emails);
    },
    TEST_TIMEOUT_MS,
  );
});
