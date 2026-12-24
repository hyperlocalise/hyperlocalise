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
 * HL-2022: marketing emails from Mailchimp. An automation imports campaigns and templates as files, and
 * people push the approved translations back from the editor as draft copies. Mailchimp is
 * docker/mailchimp-mock-e2e, at its real addresses.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { mailchimpConnectionPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/mailchimp-connection-panel.messages";
import { MAILCHIMP_PIPES_SLUG } from "@/lib/mailchimp/constants";
import { mailchimpPushUiMessages as pushMessages } from "@/lib/mailchimp/mailchimp-push-ui.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { formButton, waitForAutomationRuns } from "../helpers/automation-fixture";
import {
  approveTranslation,
  editorRow,
  readTranslations,
  SAVED,
  saveDraft,
} from "../helpers/content-editor-fixture";
import { readSegments } from "../helpers/document-fixture";
import { createEmulatorWorkosClient } from "../helpers/emulator-client";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
  deleteMailchimpCampaign,
  editMailchimpCampaign,
  loadMailchimpAccount,
  type MailchimpAccount,
  type MailchimpCampaign,
  type MailchimpSettings,
  readMailchimpAccount,
  requestMailchimpLibrary,
  seedMailchimpAutomation,
  setMailchimpMode,
} from "../helpers/mailchimp-fixture";
import {
  connectWithToken,
  createServiceAutomation,
  expectLostTagIsFlagged,
  openEmail,
  readTranslationsBySource,
  runServiceAutomation,
  writeApprovedTranslations,
} from "../helpers/marketing-email-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { allowInSignInWindow, integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const FERRY = "ferry1";
const FERRY_PATH = "mailchimp/campaigns/ferry1/ferry-welcome.html";
const FERRY_FR = "Ferry welcome [fr-FR]";
const push = { sourcePaths: [FERRY_PATH] };

/** The page around the text of a campaign, with the merge tags that Mailchimp's own designs have. */
const emailPage = (blocks: string) =>
  `<!doctype html><html><head><title>*|MC:SUBJECT|*</title></head><body><!--*|IF:MC_PREVIEW_TEXT|*--><span style="display:none">*|MC_PREVIEW_TEXT|*</span><!--*|END:IF|*--><table><tr><td>${blocks}</td></tr></table><p>*|LIST:ADDRESS|*</p></body></html>`;
const bookLink = (text: string) =>
  `<a href="https://harbour-ferries.test/book?u=*|UNIQID|*">${text}</a>`;

const ENGLISH = {
  subject: "Welcome aboard, *|FNAME|*",
  preview: "Your ticket is inside",
  fromName: "Harbour Ferries",
  html: emailPage(
    `<p>Hello *|FNAME|*, your first crossing is free.</p><p>${bookLink("Book now")}</p>`,
  ),
};
const FRENCH = {
  subject: "Bienvenue à bord, *|FNAME|*",
  preview: "Votre billet est ici",
  // The name of the sender is the same in every language.
  fromName: ENGLISH.fromName,
  html: emailPage(
    `<p>Votre première traversée est gratuite, *|FNAME|*.</p><p>${bookLink("Réservez")}</p>`,
  ),
};

/** What the project holds: each source text, with its translation. */
const FRENCH_TEXTS = {
  [ENGLISH.subject]: FRENCH.subject,
  [ENGLISH.preview]: FRENCH.preview,
  "Hello *|FNAME|*, your first crossing is free.":
    "Votre première traversée est gratuite, *|FNAME|*.",
};

const ferryCampaign = (fields: Partial<MailchimpCampaign> = {}): MailchimpCampaign => ({
  id: FERRY,
  title: "Ferry welcome",
  ...ENGLISH,
  ...fields,
});
const frenchCopy = (fields: Partial<MailchimpCampaign> = {}) =>
  ferryCampaign({ id: "ferry2", title: FERRY_FR, ...FRENCH, ...fields });

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, text]) => [source, { text, status: "approved" }]),
  );

/** What a reader gets of a campaign. */
const texts = ({ subject, preview, fromName, html }: MailchimpCampaign) => ({
  subject,
  preview,
  fromName,
  html,
});
const campaignsByTitle = async (token: string) =>
  Object.fromEntries(
    (await readMailchimpAccount(token)).campaigns.map((campaign) => [campaign.title, campaign]),
  );

/** The translations by source text, without the link, whose text holds the editor's own tags. */
async function readTexts(projectId: string, targetLocale?: string) {
  const translations = await readTranslationsBySource(projectId, targetLocale);
  return Object.fromEntries(
    Object.entries(translations).filter(([source]) => !source.includes("Book now")),
  );
}

/** Approves the French texts. The link keeps its tags around the translated words. */
async function approveFrench(
  project: NativeProjectFixture,
  targetLocale = "fr-FR",
  changes: Record<string, string> = {},
) {
  const link = (await readSegments(project.projectId))
    .map(({ sourceText }) => sourceText)
    .find((text) => text.includes("Book now"))!;
  await writeApprovedTranslations(project, targetLocale, {
    ...FRENCH_TEXTS,
    [link]: link.replace("Book now", "Réservez"),
    ...changes,
  });
}

/** Approves the drafts of these texts in the open editor. */
async function approveRows(page: Page, project: NativeProjectFixture, sources: string[]) {
  for (const source of sources) {
    await approveTranslation(editorRow(page, source));
    await vi.waitFor(async () => {
      const saved = await readTranslationsBySource(project.projectId);
      expect(saved[source]?.status).toBe("approved");
    }, SAVED);
  }
}

/** A project with an automation that imports the ferry campaign with the owner's connection. */
async function provisionMailchimp(
  page: Page,
  account: Partial<MailchimpAccount>,
  { targetLocales, ...settings }: MailchimpSettings & { targetLocales?: string[] } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Mailchimp E2E", {
    sourceLocale: "en",
    targetLocales,
  });
  const token = await connectWithToken(owner, MAILCHIMP_PIPES_SLUG);
  await loadMailchimpAccount(token, account);
  const automationId = await seedMailchimpAutomation(project, owner, {
    campaignIds: [FERRY],
    ...settings,
  });
  const run = (pushed?: { sourcePaths: string[] }) =>
    runServiceAutomation(page, project, automationId, pushed);
  return { owner, project, token, automationId, run };
}

describe("Mailchimp emails", () => {
  useE2eBrowser();

  // @journey connect.email.mailchimp > connect.email.mailchimp.publish
  it(
    "connects Mailchimp, imports a chosen campaign, and pushes its approved translation as a draft",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Mailchimp E2E", {
        sourceLocale: "en",
      });
      await openIntegrations(page, owner);
      const { connect, manage } = integrationRow(page, MAILCHIMP_PIPES_SLUG);
      await allowInSignInWindow(page, connect);
      await manage.waitFor({ timeout: UI_TIMEOUT_MS });
      const connection = await createEmulatorWorkosClient().pipes.getAccessToken({
        provider: MAILCHIMP_PIPES_SLUG,
        userId: owner.workosUserId,
        organizationId: owner.workosOrganizationId,
      });
      if (!connection.active) {
        throw new Error(`Mailchimp is not connected: ${connection.error}`);
      }
      const token = connection.accessToken.accessToken;
      await loadMailchimpAccount(token, {
        campaigns: [
          // Two pages of the list. A name with a month in brackets is not a copy in another language.
          ...Array.from({ length: 100 }, (_, index) =>
            ferryCampaign({ id: `old${index}`, title: `Old news ${index}` }),
          ),
          ferryCampaign({ id: "march", title: "Newsletter [March]" }),
          ferryCampaign({ id: "copy", title: "Newsletter [de-DE]" }),
          ferryCampaign(),
        ],
      });
      const library = (await requestMailchimpLibrary({ identity: owner })).body as {
        library: { campaigns: { name: string }[] };
      };
      const names = library.library.campaigns.map(({ name }) => name);
      expect(names).toHaveLength(102);
      expect(names).toContain("Newsletter [March]");

      const automationId = await createServiceAutomation(page, project, {
        tool: uiText(formMessages.syncMailchimpTitle),
        item: "Ferry welcome",
      });
      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importMailchimpContent: { imported: 1, failed: 0 } },
      });

      // Merge tags stay in their sentence. Those with no words around them are not work for people.
      const before = await readMailchimpAccount(token);
      const sources = (await readSegments(project.projectId)).map(({ sourceText }) => sourceText);
      expect(sources).toHaveLength(4);
      expect(sources).toEqual(expect.arrayContaining(Object.keys(FRENCH_TEXTS)));

      await openEmail(page, project, FERRY_PATH);
      const greeting = "Hello *|FNAME|*, your first crossing is free.";
      await expectLostTagIsFlagged(
        page,
        editorRow(page, greeting),
        "Votre première traversée est gratuite.",
        "*|FNAME|*",
      );
      for (const [source, text] of Object.entries(FRENCH_TEXTS)) {
        await saveDraft(page, editorRow(page, source), text);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(3);
      }, SAVED);
      // Nothing goes out before it is approved.
      expect((await runServiceAutomation(page, project, automationId, push)).output).toMatchObject({
        pushMailchimpContent: { pushedLocales: 0 },
      });
      expect(await readMailchimpAccount(token)).toEqual(before);

      await openEmail(page, project, FERRY_PATH);
      await approveRows(page, project, Object.keys(FRENCH_TEXTS));
      await formButton(page, uiText(pushMessages.pushButton)).click();
      await page
        .getByRole("dialog", { name: uiText(pushMessages.selectItemsTitle) })
        .getByRole("button", { name: uiText(pushMessages.pushSelectedItems, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({
        status: "succeeded",
        output: { pushMailchimpContent: { pushedLocales: 1, failedLocales: 0 } },
      });

      const { campaigns } = await readMailchimpAccount(token);
      expect(campaigns.slice(0, -1)).toEqual(before.campaigns);
      // The link is not translated yet, so it stays in English.
      expect(campaigns.at(-1)).toMatchObject({
        title: FERRY_FR,
        ...FRENCH,
        html: FRENCH.html.replace("Réservez", "Book now"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.mailchimp > connect.email.mailchimp.templates
  it(
    "translates an HTML template into two kinds of French, and updates the copies it made",
    async () => {
      const page = getE2ePage();
      const html = (greeting: string) => emailPage(`<h1>Harbour Ferries</h1><p>${greeting}</p>`);
      const greeting = "See you on board, *|FNAME|*.";
      const { project, token, run } = await provisionMailchimp(
        page,
        {
          // Mailchimp gives only this part of a template, and the whole page through a campaign.
          templates: [
            {
              id: "501",
              name: "Boarding pass",
              html: html(greeting),
              sections: { greeting: `<p>${greeting}</p>` },
            },
          ],
        },
        { targetLocales: ["fr-FR", "fr-CA"], campaignIds: [], templateIds: ["501"] },
      );
      const templatePush = { sourcePaths: ["mailchimp/templates/501/boarding-pass.html"] };
      const imported = await run();
      expect(imported.output, JSON.stringify(imported)).toMatchObject({
        importMailchimpContent: { imported: 1, failed: 0 },
      });
      // The name of a template is not part of the email.
      expect((await readSegments(project.projectId)).map(({ sourceText }) => sourceText)).toEqual(
        expect.arrayContaining(["Harbour Ferries", greeting]),
      );

      const approveGreetings = async (french: string, canadian: string) => {
        await writeApprovedTranslations(project, "fr-FR", { [greeting]: french });
        await writeApprovedTranslations(project, "fr-CA", { [greeting]: canadian });
      };
      await approveGreetings("À bientôt à bord, *|FNAME|*.", "À tantôt à bord, *|FNAME|*.");
      expect((await run(templatePush)).output).toMatchObject({
        pushMailchimpContent: { pushedLocales: 2, failedLocales: 0 },
      });
      const first = await readMailchimpAccount(token);
      expect(first.templates).toMatchObject([
        { name: "Boarding pass" },
        { name: "Boarding pass [fr-FR]", html: html("À bientôt à bord, *|FNAME|*.") },
        { name: "Boarding pass [fr-CA]", html: html("À tantôt à bord, *|FNAME|*.") },
      ]);

      await writeApprovedTranslations(project, "fr-FR", {
        [greeting]: "Rendez-vous à bord, *|FNAME|*.",
      });
      expect((await run(templatePush)).output).toMatchObject({
        pushMailchimpContent: { pushedLocales: 1, failedLocales: 0 },
      });
      const second = await readMailchimpAccount(token);
      expect(second.templates.map(({ id }) => id)).toEqual(first.templates.map(({ id }) => id));
      expect(second.templates[1]!.html).toBe(html("Rendez-vous à bord, *|FNAME|*."));
      // The drafts that show a template's HTML are gone again.
      expect(second.campaigns).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.mailchimp > connect.email.mailchimp.existing
  it(
    "takes over translations that Mailchimp has, as the automation says",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const token = await connectWithToken(owner, MAILCHIMP_PIPES_SLUG);
      await loadMailchimpAccount(token, { campaigns: [ferryCampaign(), frenchCopy()] });
      const start = async (
        existingTranslationPolicy: MailchimpSettings["existingTranslationPolicy"],
      ) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy!, {
          sourceLocale: "en",
        });
        const automationId = await seedMailchimpAutomation(project, owner, {
          campaignIds: [FERRY],
          existingTranslationPolicy,
        });
        const run = () => runServiceAutomation(page, project, automationId);
        await run();
        return { project, run };
      };
      const empty = await start("seed_empty");
      const refresh = await start("refresh_imported");
      const edited = await start("refresh_imported");
      const overwrite = await start("overwrite_all");
      const all = [empty, refresh, edited, overwrite];
      const previews = async (automations: typeof all) =>
        Promise.all(
          automations.map(
            async ({ project }) => (await readTexts(project.projectId))[ENGLISH.preview]?.text,
          ),
        );
      expect(await readTexts(empty.project.projectId)).toEqual(approved(FRENCH_TEXTS));
      expect(await previews(all)).toEqual(Array.from({ length: 4 }, () => FRENCH.preview));

      // Somebody works on two of them here. The same text from Mailchimp again is not a change.
      for (const { project } of [edited, overwrite]) {
        await writeApprovedTranslations(project, "fr-FR", { [ENGLISH.preview]: "Billet inclus" });
      }
      await overwrite.run();
      expect(await previews([overwrite])).toEqual(["Billet inclus"]);

      // A marketer changes the copy, and puts a block on top that the English campaign does not have.
      await editMailchimpCampaign(token, "ferry2", {
        preview: "Votre billet vous attend",
        html: emailPage("<p>Promotion</p><p>Bonjour</p><p>Réservez</p>"),
      });
      for (const { run } of all) {
        await run();
      }
      expect(await previews(all)).toEqual([
        FRENCH.preview,
        "Votre billet vous attend",
        "Billet inclus",
        "Votre billet vous attend",
      ]);
      // No text of the copy lands on another English text.
      expect(await readTexts(refresh.project.projectId)).toEqual(
        approved({ ...FRENCH_TEXTS, [ENGLISH.preview]: "Votre billet vous attend" }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.mailchimp > connect.email.mailchimp.again
  it(
    "asks only for the text that changed, and updates the draft it made before",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionMailchimp(page, {
        campaigns: [ferryCampaign()],
      });
      await run();
      await approveFrench(project);
      expect((await run(push)).output).toMatchObject({
        pushMailchimpContent: { pushedLocales: 1 },
      });
      const first = (await campaignsByTitle(token))[FERRY_FR]!;
      expect(texts(first)).toEqual(FRENCH);
      // Nothing changed, so there is nothing to push.
      expect((await run(push)).output).toMatchObject({
        pushMailchimpContent: { pushedLocales: 0 },
      });
      expect((await campaignsByTitle(token))[FERRY_FR]).toEqual(first);

      // A marketer rewrites the greeting, adds a block above it and renames the campaign.
      const page2 = (news: string, greeting: string, link: string) =>
        emailPage(`<h1>${news}</h1><p>${greeting}</p><p>${bookLink(link)}</p>`);
      await editMailchimpCampaign(token, FERRY, {
        title: "Ferry hello",
        html: page2("News", "Children sail free, *|FNAME|*.", "Book now"),
      });
      expect((await run()).output).toMatchObject({
        importMailchimpContent: { imported: 1, failed: 0 },
      });
      const kept = await readTranslationsBySource(project.projectId);
      const open = (await readSegments(project.projectId))
        .map(({ sourceText }) => sourceText)
        .filter((source) => kept[source]?.status !== "approved");
      expect(open.toSorted()).toEqual(["Children sail free, *|FNAME|*.", "News"]);

      await openEmail(page, project, FERRY_PATH);
      await saveDraft(page, editorRow(page, "News"), "Nouvelles");
      await saveDraft(
        page,
        editorRow(page, "Children sail free, *|FNAME|*."),
        "Gratuit pour les enfants, *|FNAME|*.",
      );
      await approveRows(page, project, ["News", "Children sail free, *|FNAME|*."]);
      const pushed = await run(push);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject({
        pushMailchimpContent: { pushedLocales: 1, failedLocales: 0 },
      });
      const { campaigns } = await readMailchimpAccount(token);
      expect(campaigns.map(({ id }) => id)).toEqual([FERRY, first.id]);
      expect(texts(campaigns[1]!)).toEqual({
        ...FRENCH,
        html: page2("Nouvelles", "Gratuit pour les enfants, *|FNAME|*.", "Réservez"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.mailchimp > connect.email.mailchimp.trouble
  it(
    "waits while Mailchimp is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { owner, project, token, run } = await provisionMailchimp(
        page,
        { campaigns: [ferryCampaign()] },
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      await setMailchimpMode(token, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importMailchimpContent: { imported: 1, failed: 0 },
      });
      await approveFrench(project);
      await approveFrench(project, "de-DE", { [ENGLISH.preview]: "Ihr Ticket ist dabei" });

      // A draft takes two saves: the campaign, and its text. The German text fails, and a call is
      // tried three times.
      await setMailchimpMode(token, "failing", { after: 3, times: 3 });
      const failed = await run(push);
      expect(failed.output, JSON.stringify(failed)).toMatchObject({
        pushMailchimpContent: {
          pushedLocales: 1,
          failedLocales: 1,
          warnings: [expect.stringContaining("de-DE")],
        },
      });
      const half = await campaignsByTitle(token);
      expect(texts(half[FERRY_FR]!)).toEqual(FRENCH);

      // The second push fills the German draft that it already made, and leaves the French one.
      expect((await run(push)).output).toMatchObject({
        pushMailchimpContent: { pushedLocales: 1, failedLocales: 0 },
      });
      const whole = await campaignsByTitle(token);
      expect((await readMailchimpAccount(token)).campaigns).toHaveLength(3);
      expect(whole[FERRY_FR]).toEqual(half[FERRY_FR]);
      expect(texts(whole["Ferry welcome [de-DE]"]!)).toEqual({
        ...FRENCH,
        preview: "Ihr Ticket ist dabei",
      });

      // Somebody deletes the French draft in Mailchimp. The next push makes it again.
      await deleteMailchimpCampaign(token, whole[FERRY_FR]!.id);
      expect((await run(push)).output).toMatchObject({
        pushMailchimpContent: { pushedLocales: 1, failedLocales: 0 },
      });
      expect(texts((await campaignsByTitle(token))[FERRY_FR]!)).toEqual(FRENCH);

      await setMailchimpMode(token, "expired");
      const expired = await run(push);
      expect(expired).toMatchObject({ status: "failed" });
      expect(JSON.stringify(expired)).toContain("Reconnect in Integrations");
      expect((await requestMailchimpLibrary({ identity: owner })).body).toMatchObject({
        message: expect.stringContaining("Reconnect in Integrations"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.mailchimp > connect.email.mailchimp.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, token, automationId, run } = await provisionMailchimp(page, {
        campaigns: [ferryCampaign(), frenchCopy()],
      });
      await run();
      const before = await readTranslationsBySource(project.projectId);
      expect(Object.keys(before)).toHaveLength(4);
      const account = await readMailchimpAccount(token);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        requestAs(translator, "GET", `/pipes/${MAILCHIMP_PIPES_SLUG}/authorize-url`),
        requestMailchimpLibrary(translator),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
      await switchTo(page, translator);
      await openEmail(page, project, FERRY_PATH);
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { row, connect, manage } = integrationRow(page, MAILCHIMP_PIPES_SLUG);
      await manage.click();
      await row
        .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await connect.waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await requestMailchimpLibrary({ identity: owner })).status).not.toBe(200);
      expect(await run()).toMatchObject({ status: "failed" });
      expect(await run(push)).toMatchObject({ status: "failed" });
      expect(await readTranslationsBySource(project.projectId)).toEqual(before);
      expect(await readMailchimpAccount(token)).toEqual(account);
    },
    TEST_TIMEOUT_MS,
  );
});
