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
 * A project's sync with Contentful: published entries come in as files, and approved translations go
 * back into the entries as drafts. Contentful is docker/contentful-mock-e2e, at its real address.
 */
import { describe, expect, it } from "vite-plus/test";

import { projectContentSyncPanelMessages as syncMessages } from "@/packages/projects/syncing-content/content-sync-panel.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { seedTranslations } from "../helpers/content-editor-fixture";
import {
  chooseOption,
  newestSyncRun,
  openSyncSettings,
  readSyncRuns,
  readStrings,
  runSync,
  saveSyncSettings,
  syncNowInBrowser,
  waitForSync,
} from "../helpers/content-sync-fixture";
import {
  connectSpace,
  createSpace,
  editEntry,
  publishEntry,
  readEntryIn,
  readSpace,
} from "../helpers/contentful-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { toggleProperties } from "../helpers/property-menu";
import { uiText } from "../helpers/ui-text";

/** Each sync waits for background work. */
const FLOW_TIMEOUT_MS = 600_000;
/** The page asks for a run's result every five seconds. */
const RUN_SHOWN_TIMEOUT_MS = 30_000;
/** It looks once a minute for runs that started by themselves. */
const SELF_STARTED_RUN_TIMEOUT_MS = 90_000;

const LINK = { nodeType: "hyperlink", data: { uri: "https://example.com/guide" } };
const words = (value: string) => ({ nodeType: "text", value, marks: [], data: {} });
/** A paragraph that ends with a link. */
const body = (before: string, linked: string) => ({
  nodeType: "document",
  data: {},
  content: [
    {
      nodeType: "paragraph",
      data: {},
      content: [words(before), { ...LINK, content: [words(linked)] }, words("")],
    },
  ],
});

function approved(text: string) {
  return { text, status: "approved" as const };
}

describe("Contentful sync", { timeout: FLOW_TIMEOUT_MS }, () => {
  useE2eBrowser();

  // @journey connect.cms.contentful
  it("brings published entries in, and sends approved text back as a draft", async () => {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Contentful sync");
    const space = await createSpace([
      {
        id: "harbour",
        fields: {
          title: { "en-US": "Harbour opens" },
          summary: { "en-US": "Boats are back", "fr-FR": "Les bateaux reviennent" },
          body: { "en-US": body("Read ", "the guide") },
          slug: { "en-US": "harbour" },
        },
      },
      { id: "unpublished", fields: { title: { "en-US": "Not yet" } } },
    ]);
    await publishEntry(space, "harbour");
    await connectSpace(page, project.organizationSlug, space);

    await openSyncSettings(page, project);
    await chooseOption(
      page.getByRole("combobox", { name: uiText(syncMessages.providerLabel), exact: true }),
      "Contentful",
    );
    await toggleProperties(page.locator("body"), uiText(syncMessages.contentTypesLabel), [
      "Article",
    ]);
    await saveSyncSettings(page, uiText(syncMessages.addSync));
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, skipped: 0, failed: 0 },
      written: 0,
    });
    const strings = await readStrings(project.projectId);
    const bodyKey = Object.keys(strings).find((key) => key.startsWith("body."))!;
    expect(strings).toEqual({
      title: { text: "Harbour opens", hidden: false },
      summary: { text: "Boats are back", hidden: false },
      [bodyKey]: { text: "Read <a>the guide</a>", hidden: false },
    });

    await seedTranslations(project, "fr-FR", {
      title: approved("Le port ouvre"),
      summary: approved("Les bateaux sont de retour"),
      [bodyKey]: approved("Lisez <a>le guide</a>"),
    });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 0, skipped: 1 },
      written: 1,
      kept: 1,
      pushError: null,
    });
    // The French summary was written in Contentful, so it stays.
    expect(await readEntryIn(space, "harbour", "fr-FR")).toEqual({
      title: "Le port ouvre",
      summary: "Les bateaux reviennent",
      body: body("Lisez ", "le guide"),
    });
    const { sys } = (await readSpace(space)).entries.harbour!;
    expect(sys.version).toBeGreaterThan(sys.publishedVersion! + 1);
    await newestSyncRun(page)
      .getByText(uiText(syncMessages.runEntriesWritten, { written: 1 }))
      .waitFor({ state: "visible", timeout: RUN_SHOWN_TIMEOUT_MS });

    // A new source text comes in, and what the sync wrote itself is not taken for an edit.
    await editEntry(space, "harbour", { title: { "en-US": "Harbour is open" } });
    expect(await runSync({ page, project })).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, skipped: 0 },
      kept: 1,
    });
    expect((await readStrings(project.projectId)).title?.text).toBe("Harbour is open");

    // With Sync on publish, publishing the entry in Contentful is enough.
    await page
      .getByRole("checkbox", { name: uiText(syncMessages.syncOnPublishHelp), exact: true })
      .check();
    await saveSyncSettings(page);
    await editEntry(space, "harbour", { title: { "en-US": "Harbour is busy" } });
    const earlier = await readSyncRuns(page, project);
    expect(await publishEntry(space, "harbour")).toMatchObject([{ status: 202 }]);
    expect(await waitForSync(page, project, earlier)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, skipped: 0 },
    });
    expect((await readStrings(project.projectId)).title?.text).toBe("Harbour is busy");
    await newestSyncRun(page, syncMessages.runOnPublish).waitFor({
      state: "visible",
      timeout: SELF_STARTED_RUN_TIMEOUT_MS,
    });
  });
});
