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
 * A project's syncs with connected services such as Zendesk, Notion and Webflow: what people choose comes in as files, and
 * approved translations go back to the service. Each service is a mock in docker/.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { projectContentSyncPanelMessages as syncMessages } from "@/packages/projects/syncing-content/content-sync-panel.messages";

import { buildBrazeSourcePath } from "@/lib/braze/html-envelope";
import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { LOOPS_PIPES_SLUG } from "@/lib/loops/constants";
import { buildLoopsEmailSourcePath } from "@/lib/loops/html-envelope";
import { MAILCHIMP_PIPES_SLUG } from "@/lib/mailchimp/constants";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  brazeTexts,
  connectBraze,
  editBraze,
  loadBrazeAccount,
  readBrazeAccount,
} from "../helpers/braze-fixture";
import {
  chooseOption,
  openSyncSettings,
  saveSyncSettings,
  syncNowInBrowser,
} from "../helpers/content-sync-fixture";
import {
  connectCustomerIo,
  editCustomerIoMessage,
  readCustomerIo,
} from "../helpers/customer-io-fixture";
import { readSegments } from "../helpers/document-fixture";
import {
  driveFolder,
  driveJson,
  readDrive,
  readDriveContent,
  seedDriveConnection,
} from "../helpers/google-drive-fixture";
import {
  editHubspotEmail,
  hubspotEmail,
  hubspotTexts,
  loadHubspotAccount,
  readHubspotEmails,
} from "../helpers/hubspot-fixture";
import {
  connectIntercom,
  INTERCOM_HELP_CENTER,
  intercomPath,
  loadIntercomWorkspace,
  readIntercomArticles,
} from "../helpers/intercom-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  connectIterable,
  editIterableTemplate,
  loadIterableProject,
  readIterableProject,
} from "../helpers/iterable-fixture";
import {
  editLoopsEmail,
  type LoopsEmail,
  loadLoopsTeam,
  readLoopsEmails,
} from "../helpers/loops-fixture";
import {
  editMailchimpCampaign,
  loadMailchimpAccount,
  readMailchimpAccount,
} from "../helpers/mailchimp-fixture";
import { connectWithToken } from "../helpers/marketing-email-fixture";
import {
  connectNotion,
  notionFilePath,
  notionPage,
  readNotionPage,
} from "../helpers/notion-fixture";
import { toggleProperties } from "../helpers/property-menu";
import {
  createSanityToken,
  readLinkedTranslations,
  sanityPath,
  saveSanityToken,
} from "../helpers/sanity-fixture";
import { connectSpace, createSpace, readStory, storyPath } from "../helpers/storyblok-fixture";
import { uiText } from "../helpers/ui-text";
import {
  approveFileTranslations,
  connectHelpCenter,
  createHelpCenter,
  ORDERS,
  readFileStrings,
  readZendeskItem,
  ZENDESK_ACCOUNT,
  zendeskText,
} from "../helpers/zendesk-fixture";
import { connectSite, createSite, editItem, itemPath, readItem } from "../helpers/webflow-fixture";

/** Each sync waits for background work. */
const FLOW_TIMEOUT_MS = 600_000;

/** Adds a sync of a service with these things chosen, in the dialog of the Sync page. */
async function addServiceSync(
  page: Page,
  project: NativeProjectFixture,
  service: string,
  label: { defaultMessage: string; id: string },
  chosen: string[],
) {
  await openSyncSettings(page, project);
  await chooseOption(
    page.getByRole("combobox", { name: uiText(syncMessages.providerLabel), exact: true }),
    service,
  );
  await toggleProperties(page.locator("body"), uiText(label), chosen);
  await saveSyncSettings(page, uiText(syncMessages.addSync));
}

/** The email that the tests of the marketing services translate. */
const SUBJECT = "Welcome aboard";
const GREETING = "Your first crossing is free.";
const SUBJECT_FR = "Bienvenue à bord";
const GREETING_FR = "Votre première traversée est gratuite.";

/**
 * Brings the one chosen email in, and checks that its French waits until every text is approved. Then
 * somebody changes the French in the service, and that change stays.
 */
async function syncFinishedEmail(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  service: {
    readFrench: () => Promise<{ subject?: string; body: unknown } | undefined>;
    editFrench: (subject: string) => Promise<void>;
  },
) {
  expect(await syncNowInBrowser(page, project)).toMatchObject({
    status: "succeeded",
    pulled: { uploaded: 1, failed: 0 },
    written: 0,
  });
  await approveFileTranslations(project, sourcePath, "fr-FR", { [SUBJECT]: SUBJECT_FR });
  expect(await syncNowInBrowser(page, project)).toMatchObject({
    status: "succeeded",
    written: 0,
    heldBack: 1,
  });
  expect((await service.readFrench())?.subject).not.toBe(SUBJECT_FR);

  await approveFileTranslations(project, sourcePath, "fr-FR", { [GREETING]: GREETING_FR });
  expect(await syncNowInBrowser(page, project)).toMatchObject({
    status: "succeeded",
    pulled: { uploaded: 0, skipped: 1 },
    written: 1,
    heldBack: 0,
    pushError: null,
  });
  expect(await service.readFrench()).toMatchObject({
    subject: SUBJECT_FR,
    body: expect.stringContaining(GREETING_FR),
  });

  await service.editFrench("Tous à bord");
  await approveFileTranslations(project, sourcePath, "fr-FR", { [SUBJECT]: "Montez à bord" });
  expect(await syncNowInBrowser(page, project)).toMatchObject({
    status: "succeeded",
    written: 0,
    kept: 1,
  });
  expect((await service.readFrench())?.subject).toBe("Tous à bord");
}

describe("Connected services as project syncs", { timeout: FLOW_TIMEOUT_MS }, () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.sync
  it("brings in a Zendesk section, and sends approved text back as a draft", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Zendesk sync");
    const article = (id: string, title: string, parentId: string) => ({
      id,
      parentId,
      sourceLocale: "en-us",
      texts: { "en-us": zendeskText(title, "<p>Send it back.</p>") },
    });
    const helpCenter = await createHelpCenter([
      article("101", "Returns", ORDERS),
      article("102", "Passwords", "30"),
    ]);
    await connectHelpCenter(page, project.organizationSlug, helpCenter);

    await addServiceSync(page, project, "Zendesk", syncMessages.sectionsLabel, ["Orders"]);
    const first = await syncNowInBrowser(page, project);
    expect(first).toMatchObject({ status: "succeeded", pulled: { failed: 0 }, written: 0 });
    const sourcePath = `zendesk/${ZENDESK_ACCOUNT}/articles/101-returns.html`;
    expect([...(await readFileStrings(project.projectId, sourcePath)).keys()].sort()).toEqual([
      "Returns",
      "Send it back.",
    ]);
    // Nobody chose the section of the other article.
    expect(
      await readFileStrings(
        project.projectId,
        `zendesk/${ZENDESK_ACCOUNT}/articles/102-passwords.html`,
      ),
    ).toEqual(new Map());

    await approveFileTranslations(project, sourcePath, "fr-FR", {
      Returns: "Retours",
      "Send it back.": "Renvoyez-le.",
    });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 0 },
      written: 1,
      pushError: null,
    });
    expect((await readZendeskItem(helpCenter, "101")).fr).toMatchObject({
      title: "Retours",
      body: "<p>Renvoyez-le.</p>",
      draft: true,
    });
  });

  // @journey connect.cms > connect.cms.notion > connect.cms.notion.sync
  it("brings in a Notion page, and writes its translation to a page of its own", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Notion sync");
    const returns = notionPage("Returns", "Send it back.");
    const notion = {
      id: randomUUID(),
      pages: [returns, notionPage("Holidays", "Nobody chose this.")],
    };
    await connectNotion(owner, notion);

    await addServiceSync(page, project, "Notion", syncMessages.notionItemsLabel, ["Returns"]);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, failed: 0 },
      written: 0,
    });
    await approveFileTranslations(project, notionFilePath(returns), "fr-FR", {
      Returns: "Retours",
      "Send it back.": "Renvoyez-le.",
    });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 0, skipped: 1 },
      written: 1,
      pushError: null,
    });
    expect(await readNotionPage(notion, "Retours (fr-FR)")).toMatchObject({
      markdown: "Renvoyez-le.",
    });
  });

  // @journey files.drive.sync
  it("brings in a Google Drive folder, and writes translations to a folder beside", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Drive sync");
    const campaigns = driveFolder("Campaigns");
    const web = driveJson("web.json", { title: "Set sail" }, campaigns);
    const account = { id: randomUUID(), files: [campaigns, web] };
    await seedDriveConnection(project, owner, account, campaigns);

    await addServiceSync(page, project, "Google Drive", syncMessages.foldersLabel, ["Campaigns"]);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, failed: 0 },
      written: 0,
    });
    await approveFileTranslations(project, `google-drive/${campaigns.id}/web.json`, "fr-FR", {
      "Set sail": "Larguez les amarres",
    });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 1,
      pushError: null,
    });
    const translated = (await readDrive(account))["My Drive/Campaigns/fr-FR/web.json"]!;
    expect(JSON.parse((await readDriveContent(account, translated.id)).toString())).toEqual({
      title: "Larguez les amarres",
    });
  });

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.sync
  it("brings in an Intercom collection, and sends approved text back as a draft", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Intercom sync");
    const token = await connectIntercom(owner);
    const article = (id: string, title: string, collection: number) => ({
      id,
      parent_ids: [collection],
      contents: { en: { title, body_markdown: "Open daily", updated_at: 1_735_689_600 } },
    });
    await loadIntercomWorkspace(
      token,
      [article("100", "Harbour", 11), article("200", "Long boat", 12)],
      { region: "eu" },
    );

    // The only Help Center is chosen already.
    await addServiceSync(page, project, "Intercom", syncMessages.collectionsLabel, ["Visits"]);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, failed: 0 },
      written: 0,
    });
    await approveFileTranslations(project, intercomPath("harbour"), "fr-FR", {
      Harbour: "Port",
      "Open daily": "Ouvert tous les jours",
    });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 1,
      pushError: null,
    });
    const { contents } = (await readIntercomArticles(token))["100"]!;
    expect(contents.fr, INTERCOM_HELP_CENTER.name).toMatchObject({
      title: "Port",
      state: "draft",
    });
  });

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.sync
  it("brings in a Sanity document type, and writes a linked draft", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Sanity sync");
    const token = await createSanityToken([
      {
        _id: "harbour-en",
        _type: "page",
        language: "en",
        title: "Harbour",
        slug: { _type: "slug", current: "harbour" },
      },
    ]);
    expect((await saveSanityToken({ identity: owner }, token)).status).toBe(200);

    await addServiceSync(page, project, "Sanity", syncMessages.documentTypesLabel, ["Page"]);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, failed: 0 },
      written: 0,
    });
    await approveFileTranslations(project, sanityPath("page", "harbour", "harbour-en"), "fr-FR", {
      Harbour: "Port",
    });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 1,
      pushError: null,
    });
    expect(await readLinkedTranslations(token, "harbour-en")).toMatchObject({
      fr: { _id: expect.stringMatching(/^drafts\./), title: "Port" },
    });
  });

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.sync
  it("brings in a Webflow collection, and keeps text that someone wrote there", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Webflow sync");
    const site = await createSite([
      { id: "harbour", fieldData: { "en-US": { slug: "harbour", name: "Harbour" } } },
    ]);
    await connectSite(owner, site);

    await addServiceSync(page, project, "Webflow", syncMessages.collectionsLabel, ["Blog posts"]);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, failed: 0 },
      written: 0,
    });
    const approve = (text: string) =>
      approveFileTranslations(project, itemPath(site, "harbour"), "fr-FR", {
        Harbour: text,
        harbour: "port",
      });
    await approve("Port");
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 1,
      pushError: null,
    });
    expect((await readItem(site, "harbour"))["fr-FR"]).toMatchObject({
      fieldData: { name: "Port" },
      lastPublished: null,
    });

    await editItem(site, "harbour", "fr-FR", { name: "Le vieux port" });
    await approve("Le port");
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 0,
      kept: 1,
    });
    expect((await readItem(site, "harbour"))["fr-FR"]!.fieldData.name).toBe("Le vieux port");
  });

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.sync
  it("brings in a Storyblok folder, and sends approved text back to the story", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Storyblok sync");
    const key = "0c1f:page:title";
    const space = await createSpace([
      { id: "101", fullSlug: "news/harbour", texts: { default: { [key]: "Harbour" } } },
      { id: "102", fullSlug: "places/pier", texts: { default: { "7be2:page:title": "Pier" } } },
    ]);
    await connectSpace(owner, space);

    await addServiceSync(page, project, "Storyblok", syncMessages.storyblokFoldersLabel, ["news"]);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, failed: 0 },
      written: 0,
    });
    await approveFileTranslations(project, storyPath(space, "news/harbour"), "fr-FR", {
      Harbour: "Port",
    });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 1,
      pushError: null,
    });
    expect((await readStory(space, "101")).fr).toMatchObject({ [key]: "Port" });
  });

  // @journey connect.email.braze > connect.email.braze.sync
  it("brings in a Braze template, and sends its French once every text is approved", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Braze sync");
    const key = await connectBraze(owner, project);
    const template = (id: string, name: string) => ({
      id,
      name,
      subject: SUBJECT,
      body: `<p>${GREETING}</p>`,
    });
    await loadBrazeAccount(key, {
      templates: [template("ferry", "Ferry welcome"), template("storm", "Storm warning")],
      // Nobody chose the block, so it stays out.
      blocks: [{ id: "footer", name: "footer", content: "<p>Harbour Ltd</p>" }],
    });
    const french = async () => (await readBrazeAccount(key)).templates["Ferry welcome_fr-FR"];

    await addServiceSync(page, project, "Braze", syncMessages.messagesLabel, ["Ferry welcome"]);
    const sourcePath = buildBrazeSourcePath("email_template", {
      id: "ferry",
      name: "Ferry welcome",
    });
    await syncFinishedEmail(page, project, sourcePath, {
      readFrench: async () => {
        const { subject, body } = brazeTexts(await french());
        return { subject, body };
      },
      editFrench: async (subject) => editBraze(key, "templates", (await french())!.id, { subject }),
    });
  });

  // @journey connect.email.iterable > connect.email.iterable.sync
  it("brings in an Iterable template, and sends its French once every text is approved", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Iterable sync");
    const key = await connectIterable(owner, project.organizationId);
    await loadIterableProject(key, {
      locales: ["en", "fr-FR"],
      templates: [
        {
          id: 7001,
          medium: "Email",
          name: "Ferry welcome",
          editorType: "WYSIWYG",
          settings: { fromName: "Harbour Ferries", fromEmail: "hello@harbour-ferries.test" },
          content: { en: { subject: SUBJECT, html: `<p>${GREETING}</p>` } },
        },
      ],
      snippets: [{ name: "footer", content: "<p>Harbour Ltd</p>" }],
    });

    await addServiceSync(page, project, "Iterable", syncMessages.messagesLabel, ["Ferry welcome"]);
    await syncFinishedEmail(page, project, "iterable/templates/email/ferry-welcome-7001.html", {
      readFrench: async () => {
        const french = (await readIterableProject(key)).templates[0]!.content["fr-FR"];
        return french && { subject: french.subject, body: french.html };
      },
      editFrench: (subject) =>
        editIterableTemplate(key, 7001, { locale: "fr-FR", content: { subject } }),
    });
  });

  // @journey connect.email.customerio > connect.email.customerio.sync
  it("brings in a Customer.io campaign, and sends its French once every text is approved", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Customer.io sync");
    const texts = { subject: SUBJECT, body: `<p>${GREETING}</p>` };
    const resource = (name: string, id: string) => ({
      id: "1",
      name,
      messages: [
        { id, name: "Email 1", type: "email" as const, ...texts, languages: { "fr-FR": texts } },
      ],
    });
    const key = await connectCustomerIo(project, owner, {
      campaigns: [resource("Ferry welcome", "11")],
      // Customer.io numbers campaigns and broadcasts apart.
      broadcasts: [resource("Storm warning", "21")],
    });

    await addServiceSync(page, project, "Customer.io", syncMessages.messagesLabel, [
      "Ferry welcome",
    ]);
    await syncFinishedEmail(page, project, "customer-io/campaigns/1/actions/11.html", {
      readFrench: async () => {
        const { subject, body } = (await readCustomerIo(key)).messages["11"]!["fr-FR"]!;
        return { subject, body };
      },
      editFrench: (subject) => editCustomerIoMessage(key, "11", { "fr-FR": { subject } }),
    });
  });

  // @journey connect.email.loops > connect.email.loops.sync
  it("brings in every Loops email, and keeps a copy that somebody changed", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Loops sync");
    const key = await connectWithToken(owner, LOOPS_PIPES_SLUG);
    const ferry: LoopsEmail = {
      id: "100",
      name: "Ferry welcome",
      sent: true,
      subject: SUBJECT,
      fromName: "Harbour Ferries",
      fromEmail: "crew",
      lmx: `<Paragraph>${GREETING}</Paragraph>`,
    };
    await loadLoopsTeam(key, { transactional: [ferry] });
    const french = async () => (await readLoopsEmails(key))["Ferry welcome [fr-FR]"];

    await addServiceSync(page, project, "Loops", syncMessages.messagesLabel, []);
    await syncFinishedEmail(
      page,
      project,
      buildLoopsEmailSourcePath({ kind: "transactional", ...ferry }),
      {
        readFrench: async () => {
          const copy = await french();
          return copy && { subject: copy.subject, body: copy.lmx };
        },
        editFrench: async (subject) => editLoopsEmail(key, (await french())!.id, { subject }),
      },
    );
    // The copy in French is not one more email to translate.
    expect(await readSegments(project.projectId)).toHaveLength(2);
  });

  // @journey connect.email.hubspot > connect.email.hubspot.sync
  it("brings in a HubSpot email, and sends its French once every text is approved", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "HubSpot sync");
    const token = await connectWithToken(owner, HUBSPOT_PIPES_SLUG);
    const texts = { subject: SUBJECT, preview: "", greeting: `<p>${GREETING}</p>` };
    await loadHubspotAccount(token, [
      hubspotEmail("100", "Ferry welcome", texts),
      hubspotEmail("200", "Storm warning", texts),
    ]);
    const french = async () => (await readHubspotEmails(token))["Ferry welcome [fr-FR]"];

    await addServiceSync(page, project, "HubSpot", syncMessages.hubspotContentLabel, [
      "Ferry welcome",
    ]);
    await syncFinishedEmail(page, project, "hubspot/emails/100/ferry-welcome.html", {
      readFrench: async () => {
        const copy = await french();
        if (!copy) return undefined;
        const { subject, greeting } = hubspotTexts(copy) as Record<string, string>;
        return { subject, body: greeting };
      },
      editFrench: async (subject) => editHubspotEmail(token, (await french())!.id, { subject }),
    });
  });

  // @journey connect.email.mailchimp > connect.email.mailchimp.sync
  it("brings in a Mailchimp campaign, and sends its French once every text is approved", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Mailchimp sync");
    const token = await connectWithToken(owner, MAILCHIMP_PIPES_SLUG);
    const campaign = (id: string, title: string) => ({
      id,
      title,
      subject: SUBJECT,
      preview: "",
      fromName: "Harbour Ferries",
      html: `<html><body><p>${GREETING}</p></body></html>`,
    });
    await loadMailchimpAccount(token, {
      campaigns: [campaign("ferry1", "Ferry welcome"), campaign("storm1", "Storm warning")],
    });
    const french = async () =>
      (await readMailchimpAccount(token)).campaigns.find(
        ({ title }) => title === "Ferry welcome [fr-FR]",
      );

    await addServiceSync(page, project, "Mailchimp", syncMessages.mailchimpMessagesLabel, [
      "Ferry welcome",
    ]);
    await syncFinishedEmail(page, project, "mailchimp/campaigns/ferry1/ferry-welcome.html", {
      readFrench: async () => {
        const copy = await french();
        return copy && { subject: copy.subject, body: copy.html };
      },
      editFrench: async (subject) =>
        editMailchimpCampaign(token, (await french())!.id, { subject }),
    });
  });
});
