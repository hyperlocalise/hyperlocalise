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
 * Contentful: connect a space, and translate its entries when an editor publishes them. The
 * translations go back as a draft. Contentful is docker/contentful-mock-e2e, at its real address.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { contentfulConnectionPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/contentful-connection-panel.messages";
import { integrationRowMessages as rowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { integrationsPageContentMessages as pageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integrations-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { getLocaleLabel } from "@/lib/i18n/locales";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  chooseFormMenuItem,
  formButton,
  readAutomation,
  readAutomationRuns,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import { SAVED } from "../helpers/content-editor-fixture";
import {
  ARTICLE,
  BANNER,
  connectionPayload,
  connectionsUrl,
  connectSpace,
  createSpace,
  deleteEntry,
  editEntry,
  publishEntry,
  readConnections,
  readContentfulRun,
  readEntryIn,
  readSpace,
  readTranslatedFields,
  redeliver,
  seedContentfulAutomation,
  setContentfulMode,
  type SeedEntry,
} from "../helpers/contentful-fixture";
import { pngWithText, textInPng } from "../helpers/image-file";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate, chooseOption, switchTo } from "../helpers/job-template-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import { languageOptionText, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const ENTRY = "harbour";

const assetLink = (id: string) => ({ sys: { type: "Link", linkType: "Asset", id } });

/** A paragraph with a bold link in the middle, then an image. */
const richText = (before: string, linked: string, after: string, imageId: string) => ({
  nodeType: "document",
  data: {},
  content: [
    {
      nodeType: "paragraph",
      data: {},
      content: [
        { nodeType: "text", value: before, marks: [], data: {} },
        {
          nodeType: "hyperlink",
          data: { uri: "https://example.com/guide" },
          content: [{ nodeType: "text", value: linked, marks: [{ type: "bold" }], data: {} }],
        },
        { nodeType: "text", value: after, marks: [], data: {} },
      ],
    },
    { nodeType: "embedded-asset-block", data: { target: assetLink(imageId) }, content: [] },
  ],
});

const article = (fields: Record<string, unknown>, id = ENTRY): SeedEntry => ({
  id,
  fields: Object.fromEntries(
    Object.entries(fields).map(([field, value]) => [field, { "en-US": value }]),
  ),
});

/** A project with an automation that translates every article published in a new space. */
async function provisionContentful(
  page: Page,
  entries: SeedEntry[],
  settings: Parameters<typeof seedContentfulAutomation>[2] = {},
  options: Parameters<typeof createSpace>[1] = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Contentful E2E");
  const space = await createSpace(entries, options);
  const connectionId = await connectSpace(page, project.organizationSlug, space);
  const automationId = await seedContentfulAutomation(project, connectionId, settings);
  return { owner, project, space, connectionId, automationId };
}

/** Contentful's row on the Integrations page. */
const contentfulRow = (page: Page) =>
  page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(uiText(pageMessages.contentfulName), { exact: true }) });

describe("Contentful", () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.contentful > connect.cms.contentful.connect
  it(
    "connects a space, and saves nothing when Contentful refuses the token",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Contentful E2E");
      const space = await createSpace([article({ title: "Harbour" })]);

      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const row = contentfulRow(page);
      await row.getByRole("button", { name: uiText(rowMessages.connect) }).click();
      const field = (label: Parameters<typeof uiText>[0]) => row.getByLabel(uiText(label));
      const token = field(panelMessages.cmaTokenLabel);
      const save = row.getByRole("button", { name: uiText(panelMessages.saveConnection) });
      const contentType = (name: string): Locator => row.getByRole("button", { name, exact: true });
      await field(panelMessages.displayNameLabel).fill("Help articles");
      await field(panelMessages.spaceIdLabel).fill(space.spaceId);

      // The reason shows where the content types would be, and there is nothing to save.
      await token.fill(`CFPAT-${randomUUID()}`);
      await row.getByText("Contentful rejected the token.").waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await save.isDisabled()).toBe(true);
      const refused = await page.request.post(connectionsUrl(project.organizationSlug), {
        data: { ...connectionPayload(space), accessToken: `CFPAT-${randomUUID()}` },
      });
      expect(refused.status(), await refused.text()).toBe(401);
      expect(await readConnections(project.organizationId)).toEqual([]);

      await token.fill(space.token);
      await contentType("Article").click({ timeout: UI_TIMEOUT_MS });
      await save.click();
      await vi.waitFor(async () => {
        expect(await readConnections(project.organizationId)).toMatchObject([
          { displayName: "Help articles", spaceId: space.spaceId, contentTypeIds: [ARTICLE] },
        ]);
      }, SAVED);
      await row
        .getByText(uiText(panelMessages.updateConnection))
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await readSpace(space)).webhooks).toHaveLength(1);

      // A wrong token cannot take the place of one that works.
      const [connection] = await readConnections(project.organizationId);
      const replaced = await page.request.patch(
        connectionsUrl(project.organizationSlug, `/${connection!.id}`),
        { data: { accessToken: `CFPAT-${randomUUID()}` } },
      );
      expect(replaced.status(), await replaced.text()).toBe(401);
      expect(await readConnections(project.organizationId)).toEqual([connection]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.contentful > connect.cms.contentful.publish
  it(
    "translates an entry when it is published, and leaves a draft with its structure",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Contentful E2E");
      const metadata = {
        tags: [{ sys: { type: "Link", linkType: "Tag", id: "season" } }],
        concepts: [],
      };
      const space = await createSpace(
        [
          {
            ...article({
              title: "Harbour opens",
              body: richText("Read the ", "guide", " before you sail.", "map"),
              keywords: ["boats", "tides"],
              hero: assetLink("photo"),
              slug: "harbour-opens",
            }),
            metadata,
          },
          { ...article({ title: "Sale" }, "sale"), contentType: BANNER },
        ],
        { images: { photo: pngWithText("Welcome aboard"), map: pngWithText("Harbour map") } },
      );
      const connectionId = await connectSpace(page, project.organizationSlug, space);

      // Adding the tool also makes a published entry start the automation.
      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/new"),
        "page-automation-new",
      );
      await waitForSettledPage(page);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate articles");
      await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Translate the published entry.");
      await chooseFormMenuItem(
        page,
        uiText(formMessages.addTool),
        uiText(formMessages.contentfulTranslate),
      );
      await chooseOption(
        page,
        page.getByRole("combobox", { name: uiText(formMessages.connectionLabel) }),
        "Help articles",
      );
      const locales = page.getByRole("group", { name: uiText(formMessages.targetLocalesLabel) });
      await locales.getByRole("button", { name: languageOptionText("fr-FR") }).click();
      await formButton(page, uiText(newPageMessages.createAutomation)).click();
      await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const automationId = new URL(page.url()).pathname.split("/").at(-1)!;
      expect(await readAutomation(automationId)).toMatchObject({
        triggerConfig: { mode: "contentful" },
        toolConfig: {
          contentful: {
            connectionId,
            targetLocales: ["fr-FR"],
            overwriteDraftLocales: false,
            writeDrafts: true,
          },
        },
      });

      expect(await publishEntry(space, ENTRY)).toMatchObject([{ body: { dispatched: 1 } }]);
      const run = await waitForAutomationRuns(automationId, 1);
      expect(run, JSON.stringify(run)).toMatchObject({
        status: "succeeded",
        triggerSource: "contentful",
      });

      const after = await readSpace(space);
      const entry = after.entries[ENTRY]!;
      expect(await readEntryIn(space, ENTRY, "fr-FR")).toEqual({
        title: "[fr-FR] Harbour opens",
        body: richText("[fr-FR] Read the ", "[fr-FR] guide", "[fr-FR]  before you sail.", "map"),
        keywords: ["[fr-FR] boats", "[fr-FR] tides"],
        hero: assetLink("photo"),
      });
      expect(await readEntryIn(space, ENTRY, "en-US")).toMatchObject({ title: "Harbour opens" });
      expect(entry.metadata).toEqual(metadata);
      for (const [asset, words] of [
        ["photo", "Welcome aboard"],
        ["map", "Harbour map"],
      ] as const) {
        const { file } = after.assets[asset]!.fields;
        expect(textInPng(Buffer.from(file["fr-FR"]!.base64, "base64"))).toBe(`[fr-FR] ${words}`);
        expect(textInPng(Buffer.from(file["en-US"]!.base64, "base64"))).toBe(words);
      }
      // A draft: what readers see is the version the editor published.
      expect(entry.sys.publishedVersion).toBeLessThan(entry.sys.version - 1);

      // Publishing that draft is not a change to translate, and neither is another content type.
      expect(await publishEntry(space, ENTRY)).toMatchObject([
        { body: { ignored: true, reason: "hyperlocalise_writeback_loop" } },
      ]);
      expect(await publishEntry(space, "sale")).toEqual([]);
      expect(await readAutomationRuns(automationId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.contentful > connect.cms.contentful.again
  it(
    "translates only what changed, and keeps what an editor wrote unless it may overwrite",
    async () => {
      const page = getE2ePage();
      const { project, space, connectionId, automationId } = await provisionContentful(
        page,
        [article({ title: "Harbour", summary: "Open daily", keywords: ["boats"] })],
        {},
        { images: { photo: pngWithText("Welcome aboard"), map: pngWithText("Harbour map") } },
      );
      // Translated in Contentful before the first run.
      await editEntry(space, ENTRY, { keywords: { "fr-FR": ["bateaux"] } });
      await publishEntry(space, ENTRY);
      const first = await waitForAutomationRuns(automationId, 1);
      expect(await readTranslatedFields(first.id)).toEqual([
        "summary fr-FR translated",
        "title fr-FR translated",
      ]);

      // The editor corrects a translation, then changes both sources.
      await editEntry(space, ENTRY, {
        title: { "fr-FR": "Le port" },
        summary: { "en-US": "Open on weekends" },
      });
      await publishEntry(space, ENTRY);
      const second = await waitForAutomationRuns(automationId, 2);
      expect(await readTranslatedFields(second.id)).toEqual(["summary fr-FR translated"]);
      await editEntry(space, ENTRY, { title: { "en-US": "Harbour and pier" } });
      await publishEntry(space, ENTRY);
      const third = await waitForAutomationRuns(automationId, 3);
      expect(await readContentfulRun(third.id)).toMatchObject({
        status: "succeeded_with_warnings",
        writebackSummary: { staleLocalesEdited: [{ fieldId: "title", locale: "fr-FR" }] },
      });
      const kept = {
        title: "Le port",
        summary: "[fr-FR] Open on weekends",
        keywords: ["bateaux"],
      };
      expect(await readEntryIn(space, ENTRY, "fr-FR")).toEqual(kept);

      // Without Write drafts it translates and checks, and changes nothing in Contentful, images
      // included.
      await db
        .update(schema.workspaceAutomations)
        .set({ status: "paused" })
        .where(eq(schema.workspaceAutomations.id, automationId));
      const overwrite = { overwriteDraftLocales: true };
      const checking = await seedContentfulAutomation(project, connectionId, {
        ...overwrite,
        writeDrafts: false,
      });
      await editEntry(space, ENTRY, {
        hero: { "en-US": assetLink("photo") },
        body: { "en-US": richText("Read the ", "guide", " before you sail.", "map") },
      });
      const { assets } = await readSpace(space);
      await publishEntry(space, ENTRY);
      const checked = await waitForAutomationRuns(checking, 1);
      expect(await readTranslatedFields(checked.id)).toHaveLength(4);
      expect(await readEntryIn(space, ENTRY, "fr-FR")).toEqual(kept);
      expect((await readSpace(space)).assets).toEqual(assets);

      const overwriting = await seedContentfulAutomation(project, connectionId, overwrite);
      await publishEntry(space, ENTRY);
      await waitForAutomationRuns(overwriting, 1);
      expect(await readEntryIn(space, ENTRY, "fr-FR")).toMatchObject({
        title: "[fr-FR] Harbour and pier",
        summary: "[fr-FR] Open on weekends",
        keywords: ["[fr-FR] boats"],
      });
      expect(await readEntryIn(space, ENTRY, "en-US")).toMatchObject({
        title: "Harbour and pier",
        summary: "Open on weekends",
      });
      expect(await readAutomationRuns(automationId)).toHaveLength(3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.contentful > connect.cms.contentful.languages
  it(
    "fills each region of a language, and names a language the space does not have",
    async () => {
      const page = getE2ePage();
      const { space, automationId } = await provisionContentful(
        page,
        [article({ title: "Harbour" })],
        { targetLocales: ["en-GB", "fr-FR", "fr-CA", "ja-JP"] },
        { locales: ["en-US", "en-GB", "fr-FR", "fr-CA"] },
      );
      await editEntry(space, ENTRY, { title: { "fr-FR": "Le port" } });
      await publishEntry(space, ENTRY);
      const run = await waitForAutomationRuns(automationId, 1);

      expect(run, JSON.stringify(run)).toMatchObject({ status: "succeeded" });
      expect((await readSpace(space)).entries[ENTRY]!.fields.title).toEqual({
        "en-US": "Harbour",
        "en-GB": "[en-GB] Harbour",
        "fr-FR": "Le port",
        "fr-CA": "[fr-CA] Harbour",
      });
      expect(await readContentfulRun(run.id)).toMatchObject({
        status: "succeeded_with_warnings",
        writebackSummary: { skippedLocales: ["ja-JP"] },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.contentful > connect.cms.contentful.trouble
  it(
    "waits while Contentful is busy, and says why a run failed",
    async () => {
      const page = getE2ePage();
      const { space, automationId } = await provisionContentful(page, [
        article({ title: "Harbour" }),
        article({ title: "Pier" }, "pier"),
        article({ title: "Lighthouse" }, "lighthouse"),
      ]);

      await setContentfulMode(space, "busy", 2);
      await publishEntry(space, ENTRY);
      expect(await waitForAutomationRuns(automationId, 1)).toMatchObject({ status: "succeeded" });
      expect(await readEntryIn(space, ENTRY, "fr-FR")).toEqual({ title: "[fr-FR] Harbour" });

      await setContentfulMode(space, "expired");
      await publishEntry(space, "pier");
      const expired = await waitForAutomationRuns(automationId, 2);
      expect(expired).toMatchObject({ status: "failed" });
      expect(JSON.stringify(expired.error)).toMatch(/access token/i);

      // The next one works, once the token does.
      await setContentfulMode(space, "normal");
      await publishEntry(space, "pier");
      expect(await waitForAutomationRuns(automationId, 3)).toMatchObject({ status: "succeeded" });
      expect(await readEntryIn(space, "pier", "fr-FR")).toEqual({ title: "[fr-FR] Pier" });

      // Deleted while the run waits for Contentful.
      await setContentfulMode(space, "busy", 1);
      await publishEntry(space, "lighthouse");
      await deleteEntry(space, "lighthouse");
      const deleted = await waitForAutomationRuns(automationId, 4);
      expect(deleted).toMatchObject({ status: "failed" });
      expect(JSON.stringify(deleted.error)).toMatch(/could not be found/i);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.contentful > connect.cms.contentful.webhook
  it(
    "starts nothing for an event that is forged, repeated or from another environment",
    async () => {
      const page = getE2ePage();
      const { space, automationId } = await provisionContentful(page, [
        article({ title: "Harbour" }),
      ]);
      expect(await publishEntry(space, ENTRY, "staging")).toEqual([]);

      const [webhook] = (await readSpace(space)).webhooks;
      for (const secret of [undefined, randomUUID()]) {
        const forged = await fetch(e2eUrl(new URL(webhook!.url).pathname), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-contentful-topic": "ContentManagement.Entry.publish",
            ...(secret ? { "x-hyperlocalise-webhook-secret": secret } : {}),
          },
          body: JSON.stringify({ sys: { id: ENTRY, type: "Entry", revision: 9 } }),
        });
        expect(forged.status, await forged.text()).toBe(401);
      }
      expect(await readAutomationRuns(automationId)).toEqual([]);

      await publishEntry(space, ENTRY);
      expect(await redeliver(space)).toMatchObject([{ status: 202 }]);
      await waitForAutomationRuns(automationId, 1);
      expect(await redeliver(space)).toMatchObject([{ status: 202 }]);
      expect(await readAutomationRuns(automationId)).toHaveLength(1);
      expect(await readEntryIn(space, ENTRY, "fr-FR")).toEqual({ title: "[fr-FR] Harbour" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.contentful > connect.cms.contentful.disconnect
  it(
    "lets only an admin connect and disconnect, and keeps the translations after that",
    async () => {
      const page = getE2ePage();
      const { owner, project, space, connectionId, automationId } = await provisionContentful(
        page,
        [article({ title: "Harbour" })],
      );
      await publishEntry(space, ENTRY);
      await waitForAutomationRuns(automationId, 1);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      await switchTo(page, translator);
      const url = connectionsUrl(project.organizationSlug, `/${connectionId}`);
      const refused = await Promise.all([
        page.request.post(connectionsUrl(project.organizationSlug), {
          data: connectionPayload(space),
        }),
        page.request.patch(url, { data: { enabled: false } }),
        page.request.delete(url),
      ]);
      expect(refused.map((response) => response.status())).toEqual([403, 403, 403]);

      await page.context().clearCookies();
      await loginAsIdentity(page, owner);
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const row = contentfulRow(page);
      await row.getByRole("button", { name: uiText(rowMessages.manage) }).click();
      const disconnect = { name: uiText(panelMessages.disconnect), exact: true };
      await row.getByRole("button", disconnect).click({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("alertdialog").getByRole("button", disconnect).click();
      await row
        .getByRole("button", { name: uiText(rowMessages.connect), exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await readConnections(project.organizationId)).toEqual([]);
      expect((await readSpace(space)).webhooks).toEqual([]);
      expect(await readEntryIn(space, ENTRY, "fr-FR")).toEqual({ title: "[fr-FR] Harbour" });
      expect(await readAutomationRuns(automationId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
