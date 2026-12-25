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

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  chooseOption,
  openSyncSettings,
  saveSyncSettings,
  syncNowInBrowser,
} from "../helpers/content-sync-fixture";
import {
  driveFolder,
  driveJson,
  readDrive,
  readDriveContent,
  seedDriveConnection,
} from "../helpers/google-drive-fixture";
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
});
