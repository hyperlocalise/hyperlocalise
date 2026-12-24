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
 * HL-2022: messages from Customer.io. An automation imports them as files, and people push the approved
 * translations back from the editor into the languages of the same message. Customer.io is
 * docker/customer-io-mock-e2e, at its real addresses.
 */
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { connectorSettingsMessages as treeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-connector-settings.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { customerIoConnectionPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/customer-io-connection-panel.messages";
import { CUSTOMER_IO_PIPES_SLUG, customerIoRegionOptionLabel } from "@/lib/customer-io/constants";
import { customerIoPushUiMessages as pushMessages } from "@/lib/customer-io/customer-io-push-ui.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import {
  chooseFormMenuItem,
  createAutomation,
  formButton,
  startNewAutomation,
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
  connectCustomerIo,
  type CustomerIoSettings,
  type CustomerIoWorkspace,
  editCustomerIoMessage,
  loadCustomerIo,
  readCustomerIo,
  seedCustomerIoAutomation,
  setCustomerIoMode,
} from "../helpers/customer-io-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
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

const FERRY = "11";
const FERRY_PATH = `customer-io/campaigns/1/actions/${FERRY}.html`;

const ferryBody = (greeting: string, tea: string, button: string) =>
  `<table><tr><td><h1>${greeting}</h1><p>${tea}</p><h2>${button}</h2></td></tr></table>`;
const ENGLISH = {
  subject: "Welcome aboard, {{customer.first_name}}",
  preheader_text: "Your ticket is inside",
  body: ferryBody("Your first crossing is free.", "Tea &amp; cake on board.", "Book now"),
};
/** What Customer.io holds after a push. */
const FRENCH = {
  subject: "Bienvenue à bord, {{customer.first_name}}",
  preheader_text: "Votre billet est ici",
  body: ferryBody(
    "Votre première traversée est gratuite.",
    "Thé &amp; gâteaux à bord.",
    "Réserver",
  ),
};
/** What the project holds: each source text, with its translation. */
const FRENCH_TEXTS = {
  [ENGLISH.subject]: FRENCH.subject,
  [ENGLISH.preheader_text]: FRENCH.preheader_text,
  "Your first crossing is free.": "Votre première traversée est gratuite.",
  "Tea &amp; cake on board.": "Thé &amp; gâteaux à bord.",
  "Book now": "Réserver",
};

type Languages = Record<string, object>;
/** A campaign with one email, which starts in these languages with these texts. */
const ferryCampaign = (languages: Languages = { "fr-FR": ENGLISH }) => ({
  id: "1",
  name: "Ferry welcome",
  messages: [{ id: FERRY, name: "Email 1", type: "email" as const, ...ENGLISH, languages }],
});

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, text]) => [source, { text, status: "approved" }]),
  );

const imported = (count: number, failed = 0) => ({
  output: { importCustomerIoCampaigns: { imported: count, failed } },
});
const pushed = (pushedLocales: number, failedLocales = 0) => ({
  output: { pushCustomerIoCampaigns: { pushedLocales, failedLocales } },
});
const warned = (...texts: string[]) => ({
  warnings: expect.arrayContaining(texts.map((text) => expect.stringContaining(text))),
});

/** A project with an automation that imports the workspace's messages with the owner's key. */
async function provisionCustomerIo(
  page: Page,
  workspace: CustomerIoWorkspace,
  {
    targetLocales,
    jobs,
    ...settings
  }: CustomerIoSettings & { targetLocales?: string[]; jobs?: boolean } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Customer.io E2E", {
    sourceLocale: "en",
    targetLocales,
  });
  const key = await connectCustomerIo(project, owner, workspace);
  const automationId = await seedCustomerIoAutomation(project, owner, settings, jobs);
  const run = (inputs?: { sourcePaths: string[] }) =>
    runServiceAutomation(page, project, automationId, inputs);
  const push = (...sourcePaths: string[]) =>
    run({ sourcePaths: sourcePaths.length > 0 ? sourcePaths : [FERRY_PATH] });
  return { owner, project, key, automationId, run, push };
}

describe("Customer.io messages", () => {
  useE2eBrowser();

  // @journey connect.email.customerio > connect.email.customerio.publish
  it(
    "imports a chosen campaign, and pushes its approved translation into the same message",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Customer.io E2E", {
        sourceLocale: "en",
      });
      const other = { type: "email", subject: "Other", body: "<p>Other</p>" } as const;
      const key = await connectCustomerIo(project, owner, {
        campaigns: [
          ferryCampaign(),
          { id: "2", name: "Goodbye", messages: [{ id: "21", ...other }] },
        ],
        broadcasts: [{ id: "3", name: "Sale", messages: [{ id: "31", ...other }] }],
        // Customer.io sends newsletters in pages.
        newsletters: ["4", "5", "6"].map((id) => ({
          id,
          name: `News ${id}`,
          messages: [{ id: `${id}1`, ...other }],
        })),
      });

      await startNewAutomation(page, project, "Translate messages");
      await chooseFormMenuItem(
        page,
        uiText(formMessages.addTool),
        uiText(formMessages.syncCustomerIoTitle),
      );
      const expand = (name: string) =>
        formButton(page, uiText(treeMessages.expandItem, { name })).click({
          timeout: UI_TIMEOUT_MS,
        });
      const box = (name: string) =>
        page.getByRole("checkbox", { name: uiText(treeMessages.selectItem, { name }) });
      await expand(uiText(treeMessages.groupNewsletters));
      await box("News 6").waitFor({ timeout: UI_TIMEOUT_MS });
      await expand(uiText(treeMessages.groupCampaigns));
      await box("Ferry welcome").click({ timeout: UI_TIMEOUT_MS });
      const automationId = await createAutomation(page);
      await formButton(page, uiText(detailMessages.runNow)).click();
      // Only what was chosen.
      const first = await waitForAutomationRuns(automationId, 1);
      expect(first, JSON.stringify(first)).toMatchObject({ status: "succeeded", ...imported(1) });

      const before = await readCustomerIo(key);
      await openEmail(page, project, FERRY_PATH);
      expect(await page.locator("[data-segment-row]").count()).toBe(5);
      // The French in Customer.io is still a copy of the English, so nothing is translated.
      expect(await readTranslations(project.projectId)).toEqual({});
      await expectLostTagIsFlagged(
        page,
        editorRow(page, ENGLISH.subject),
        "Bienvenue à bord",
        "customer.first_name",
      );
      for (const [source, text] of Object.entries(FRENCH_TEXTS)) {
        await saveDraft(page, editorRow(page, source), text);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(5);
      }, SAVED);
      // Nothing goes out before it is approved.
      const push = { sourcePaths: [FERRY_PATH] };
      expect(await runServiceAutomation(page, project, automationId, push)).toMatchObject(
        pushed(0),
      );
      expect(await readCustomerIo(key)).toEqual(before);

      await openEmail(page, project, FERRY_PATH);
      await approveAllTranslations(page, project.projectId, 5);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      await page
        .getByRole("dialog", { name: uiText(pushMessages.selectItemsTitle) })
        .getByRole("button", { name: uiText(pushMessages.pushSelectedItems, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const result = await waitForAutomationRuns(automationId, 3);
      expect(result, JSON.stringify(result)).toMatchObject({ status: "succeeded", ...pushed(1) });
      const { messages } = await readCustomerIo(key);
      expect(messages).toEqual({
        ...before.messages,
        [FERRY]: { "": ENGLISH, "fr-FR": FRENCH },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.customerio > connect.email.customerio.kinds
  it(
    "translates push notifications, text messages, newsletters and receipts, but no A/B test",
    async () => {
      const page = getE2ePage();
      const email = (id: string, subject: string) => ({
        id,
        type: "email" as const,
        subject,
        body: `<p>${subject} text</p>`,
        languages: { "ja-JP": {} },
      });
      const { project, key, run, push } = await provisionCustomerIo(
        page,
        {
          region: "eu",
          broadcasts: [
            {
              id: "3",
              name: "Sale",
              messages: [
                {
                  id: "31",
                  type: "push",
                  title: "Half price",
                  body: "Today only",
                  languages: { "ja-JP": {} },
                },
                { id: "32", type: "twilio", body: "Come today", languages: { "ja-JP": {} } },
                { id: "33", type: "webhook", body: "{}" },
              ],
            },
          ],
          newsletters: [
            { id: "4", name: "News", messages: [email("41", "News")] },
            { id: "5", name: "Test", messages: [email("51", "Red"), email("52", "Blue")] },
          ],
          transactional: [{ id: "6", name: "Receipt", messages: [email("61", "Receipt")] }],
        },
        { targetLocales: ["ja-JP"] },
      );
      const first = await run();
      expect(first, JSON.stringify(first)).toMatchObject(imported(6));
      await writeApprovedTranslations(project, "ja-JP", {
        "Half price": "半額",
        "Today only": "本日限り",
        "Come today": "今日来てください",
        News: "ニュース",
        "News text": "ニュースの本文",
        Red: "赤",
        "Red text": "赤の本文",
        Receipt: "領収書",
        "Receipt text": "領収書の本文",
      });

      const before = (await readCustomerIo(key)).messages;
      const result = await push(
        "customer-io/broadcasts/3/actions/31.json",
        "customer-io/broadcasts/3/actions/32.json",
        "customer-io/newsletters/4/contents/41.html",
        "customer-io/newsletters/5/contents/51.html",
        "customer-io/transactional/6/contents/61.html",
      );
      expect(result, JSON.stringify(result)).toMatchObject(pushed(4));
      expect(result.output).toMatchObject({ pushCustomerIoCampaigns: warned("A/B test") });
      const japanese = (text: object) => ({ "ja-JP": text });
      expect((await readCustomerIo(key)).messages).toMatchObject({
        ...before,
        31: japanese({ title: "半額", body: "本日限り" }),
        32: japanese({ body: "今日来てください" }),
        41: japanese({ subject: "ニュース", body: "<p>ニュースの本文</p>" }),
        61: japanese({ subject: "領収書", body: "<p>領収書の本文</p>" }),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.customerio > connect.email.customerio.languages
  it(
    "keeps French and Canadian French apart, and waits for a language that the message lacks",
    async () => {
      const page = getE2ePage();
      const { project, key, run, push } = await provisionCustomerIo(
        page,
        { campaigns: [ferryCampaign()] },
        { targetLocales: ["fr-FR", "fr-CA"] },
      );
      await run();
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      const canadian = "Votre billet est ci-joint";
      await writeApprovedTranslations(project, "fr-CA", {
        ...FRENCH_TEXTS,
        [ENGLISH.preheader_text]: canadian,
      });

      const missing = await push();
      expect(missing, JSON.stringify(missing)).toMatchObject(pushed(1));
      expect(missing.output).toMatchObject({
        pushCustomerIoCampaigns: warned("enable language fr-CA"),
      });
      expect((await readCustomerIo(key)).messages[FERRY]).toEqual({ "": ENGLISH, "fr-FR": FRENCH });

      // The marketer adds the language, empty.
      await editCustomerIoMessage(key, FERRY, { "fr-CA": { subject: "", body: "" } });
      expect(await push()).toMatchObject(pushed(1));
      expect((await readCustomerIo(key)).messages[FERRY]).toEqual({
        "": ENGLISH,
        "fr-FR": FRENCH,
        "fr-CA": { ...FRENCH, preheader_text: canadian },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.customerio > connect.email.customerio.studio
  it(
    "saves drag-and-drop emails in Design Studio, and tells emails with the same name apart",
    async () => {
      const page = getE2ePage();
      const markup = (text: string) => `<x-base><x-paragraph>${text}</x-paragraph></x-base>`;
      const message = (id: string, subject: string) => ({
        id,
        name: "Email 1",
        type: "email" as const,
        managed: true,
        subject,
        body: `<p>${subject} text</p>`,
      });
      const studioEmail = (id: string, subject: string) => ({
        id,
        name: "Ferry welcome: Email 1",
        subject,
        body: markup(`${subject} text`),
      });
      const { project, key, run, push } = await provisionCustomerIo(page, {
        campaigns: [
          {
            id: "1",
            name: "Ferry welcome",
            messages: [message("11", "Day one"), message("12", "Day two")],
          },
        ],
        studio: [studioEmail("studio-1", "Day one"), studioEmail("studio-2", "Day two")],
      });
      const first = await run();
      expect(first, JSON.stringify(first)).toMatchObject(imported(2));
      await writeApprovedTranslations(project, "fr-FR", {
        "Day one": "Premier jour",
        "Day one text": "Texte du premier jour",
        "Day two": "Deuxième jour",
        "Day two text": "Texte du deuxième jour",
      });
      const before = await readCustomerIo(key);
      const result = await push(FERRY_PATH, "customer-io/campaigns/1/actions/12.html");
      expect(result, JSON.stringify(result)).toMatchObject(pushed(2));
      expect(result.output).toMatchObject({
        pushCustomerIoCampaigns: warned("saved as draft in Design Studio"),
      });
      const after = await readCustomerIo(key);
      expect(after.messages).toEqual(before.messages);
      expect(after.studio).toMatchObject({
        "studio-1": {
          "": before.studio["studio-1"]![""],
          "fr-fr": { subject: "Premier jour", body: markup("Texte du premier jour") },
        },
        "studio-2": {
          "": before.studio["studio-2"]![""],
          "fr-fr": { subject: "Deuxième jour", body: markup("Texte du deuxième jour") },
        },
      });
      // Nothing changed, so there is nothing to push.
      expect(await push()).toMatchObject(pushed(0));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.customerio > connect.email.customerio.existing
  it(
    "takes over translations from Customer.io, and keeps corrections made here and there",
    async () => {
      const page = getE2ePage();
      const french = { title: "Moitié prix", body: "Aujourd'hui" };
      const notification = {
        id: "31",
        type: "push" as const,
        title: "Half price",
        body: "Today only",
        languages: { "fr-FR": french },
      };
      const { project, key, run, push } = await provisionCustomerIo(
        page,
        { broadcasts: [{ id: "3", name: "Sale", messages: [notification] }] },
        { existingTranslationPolicy: "overwrite_all", overwriteWhenRemoteNewer: false, jobs: true },
      );
      const path = "customer-io/broadcasts/3/actions/31.json";
      // Both texts are translated in Customer.io, so there is no work left.
      const first = await run();
      expect(first, JSON.stringify(first)).toMatchObject({
        output: { importCustomerIoCampaigns: { imported: 1, jobsCreated: 0 } },
      });
      expect(await readTranslationsBySource(project.projectId)).toEqual(
        approved({ "Half price": french.title, "Today only": french.body }),
      );

      // A correction here survives the next import, and goes out.
      await writeApprovedTranslations(project, "fr-FR", { "Half price": "À moitié prix" });
      expect(await run()).toMatchObject({
        output: { importCustomerIoCampaigns: { imported: 1, jobsCreated: 0 } },
      });
      expect(await push(path)).toMatchObject(pushed(1));
      expect((await readCustomerIo(key)).messages[31]!["fr-FR"]).toEqual({
        ...french,
        title: "À moitié prix",
      });

      // A teammate's later edit in Customer.io is not overwritten, and comes in.
      await new Promise((resolve) => setTimeout(resolve, 1_100));
      const edited = { ...french, title: "Tout à moitié prix" };
      await editCustomerIoMessage(key, "31", { "fr-FR": edited });
      const kept = await push(path);
      expect(kept, JSON.stringify(kept)).toMatchObject(pushed(0));
      expect(kept.output).toMatchObject({ pushCustomerIoCampaigns: warned("remote is newer") });
      expect((await readCustomerIo(key)).messages[31]!["fr-FR"]).toEqual(edited);
      await run();
      expect(await readTranslationsBySource(project.projectId)).toEqual(
        approved({ "Half price": edited.title, "Today only": french.body }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.customerio > connect.email.customerio.again
  it(
    "asks only for the text that changed, and updates the same message",
    async () => {
      const page = getE2ePage();
      const { project, key, run, push } = await provisionCustomerIo(
        page,
        { campaigns: [ferryCampaign()] },
        { jobs: true },
      );
      const jobsCreated = async () =>
        (await run()).output?.importCustomerIoCampaigns as { jobsCreated: number };
      expect(await jobsCreated()).toMatchObject({ jobsCreated: 1 });
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      expect(await push()).toMatchObject(pushed(1));
      expect(await push()).toMatchObject(pushed(0));
      // The same message again is no new work.
      expect(await jobsCreated()).toMatchObject({ jobsCreated: 0 });

      // A marketer adds a paragraph, and changes the preheader.
      const body = (first: string, rest: string) => rest.replace("<td>", `<td><p>${first}</p>`);
      const changed = {
        ...ENGLISH,
        preheader_text: "Your ticket is attached",
        body: body("Children sail free.", ENGLISH.body),
      };
      await editCustomerIoMessage(key, FERRY, { "": changed });
      expect(await jobsCreated()).toMatchObject({ jobsCreated: 1 });
      const { [ENGLISH.preheader_text]: _old, ...unchanged } = FRENCH_TEXTS;
      const kept = await readTranslationsBySource(project.projectId);
      expect(kept["Children sail free."]?.status ?? "missing").not.toBe("approved");
      expect(kept["Your ticket is attached"]?.status ?? "missing").not.toBe("approved");

      // The French message has no place for the new paragraph, so it waits until all is approved.
      await writeApprovedTranslations(project, "fr-FR", {
        ...unchanged,
        "Your ticket is attached": "Votre billet est ci-joint",
      });
      const early = await push();
      expect(early, JSON.stringify(early)).toMatchObject(pushed(0));
      expect(early.output).toMatchObject({
        pushCustomerIoCampaigns: warned("approve 1 more text"),
      });
      expect((await readCustomerIo(key)).messages[FERRY]!["fr-FR"]).toEqual(FRENCH);

      await writeApprovedTranslations(project, "fr-FR", {
        "Children sail free.": "Gratuit pour les enfants.",
      });
      expect(await push()).toMatchObject(pushed(1));
      expect((await readCustomerIo(key)).messages[FERRY]).toEqual({
        "": changed,
        "fr-FR": {
          subject: FRENCH.subject,
          preheader_text: "Votre billet est ci-joint",
          body: body("Gratuit pour les enfants.", FRENCH.body),
        },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.customerio > connect.email.customerio.trouble
  it(
    "waits while Customer.io is busy, and finishes a run that failed half way",
    async () => {
      const page = getE2ePage();
      const { project, key, run, push } = await provisionCustomerIo(
        page,
        {
          campaigns: [
            ferryCampaign({ "fr-FR": {}, "de-DE": {} }),
            {
              id: "2",
              name: "Goodbye",
              messages: [
                { id: "21", type: "push", title: "Bye", body: "Bye", languages: { "fr-FR": {} } },
              ],
            },
          ],
        },
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      await setCustomerIoMode(key, "busy", { times: 2 });
      expect(await run()).toMatchObject(imported(2));

      // One campaign can't be read. The other one still comes in.
      await setCustomerIoMode(key, "failing", { path: "/v1/campaigns/2", times: 3 });
      const partly = await run();
      expect(partly, JSON.stringify(partly)).toMatchObject(imported(1, 1));

      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      const german = { ...FRENCH_TEXTS, [ENGLISH.preheader_text]: "Ihr Ticket ist dabei" };
      await writeApprovedTranslations(project, "de-DE", german);
      // The German text fails, and is tried three times.
      await setCustomerIoMode(key, "failing", { after: 1, times: 3 });
      expect(await push()).toMatchObject(pushed(1, 1));
      const half = (await readCustomerIo(key)).messages[FERRY]!;
      expect(half).toMatchObject({ "fr-FR": FRENCH, "de-DE": {} });
      expect(await push()).toMatchObject(pushed(1));
      expect((await readCustomerIo(key)).messages[FERRY]).toEqual({
        ...half,
        "de-DE": { ...FRENCH, preheader_text: "Ihr Ticket ist dabei" },
      });

      await setCustomerIoMode(key, "expired");
      for (const refused of [await run(), await push()]) {
        expect(refused).toMatchObject({ status: "failed" });
        expect(JSON.stringify(refused)).toContain("Reconnect Customer.io");
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.customerio > connect.email.customerio.connect
  it(
    "refuses a key from another region, keeps translators out, and keeps the translations once disconnected",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Customer.io E2E", {
        sourceLocale: "en",
      });
      const key = `key${project.projectId}`.replaceAll(/\W/g, "");
      await loadCustomerIo(key, { region: "eu", campaigns: [ferryCampaign()] });

      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { row, connect, manage } = integrationRow(page, CUSTOMER_IO_PIPES_SLUG);
      const region = (value: "us" | "eu") =>
        row.getByText(customerIoRegionOptionLabel(value), { exact: true });
      const save = row.getByRole("button", { name: uiText(panelMessages.save), exact: true });
      await connect.click();
      await row.getByLabel(uiText(panelMessages.apiKeyLabel), { exact: true }).fill(key);
      await region("us").click();
      await save.click();
      await page
        .getByText("Customer.io rejected this API key", { exact: false })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await region("eu").click();
      await save.click();
      await waitForDone(page, doneMarkMessages.saved);

      const automationId = await seedCustomerIoAutomation(project, owner);
      const run = (inputs?: { sourcePaths: string[] }) =>
        runServiceAutomation(page, project, automationId, inputs);
      expect(await run()).toMatchObject(imported(1));
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      const push = { sourcePaths: [FERRY_PATH] };
      expect(await run(push)).toMatchObject(pushed(1));
      const messages = await readCustomerIo(key);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        requestAs(translator, "PUT", `/pipes/${CUSTOMER_IO_PIPES_SLUG}/settings`, {
          secret: key,
          region: "eu",
        }),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403]);
      await switchTo(page, translator);
      await openEmail(page, project, FERRY_PATH);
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
      expect(await readCustomerIo(key)).toEqual(messages);
    },
    TEST_TIMEOUT_MS,
  );
});
