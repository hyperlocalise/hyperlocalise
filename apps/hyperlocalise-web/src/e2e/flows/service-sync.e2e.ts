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
 * A project's syncs with Zendesk, Notion and Google Drive: what people choose comes in as files, and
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
});
