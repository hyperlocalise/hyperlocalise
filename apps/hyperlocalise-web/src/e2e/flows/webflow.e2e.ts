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
 * Webflow: connect a site, import its CMS items as files, and push approved translations back to the
 * site's other languages. Webflow is docker/webflow-mock-e2e, at its real address.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { connectionDisconnectDialogMessages as disconnectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/connection-disconnect-dialog.messages";
import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { integrationRowMessages as rowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { webflowConnectionPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/webflow-connection-panel.messages";
import { webflowPushUiMessages as pushMessages } from "@/lib/webflow/webflow-push-ui.messages";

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
  readAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  approveAllTranslations,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  saveDraft,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";
import {
  collectionId,
  connectionPayload,
  connectSite,
  createSite,
  deleteItem,
  editItem,
  type FieldData,
  itemPath,
  POSTS,
  readConnections,
  readItem,
  runWebflowAutomation,
  seedWebflowAutomation,
  type SeedItem,
  setWebflowMode,
  TOPIC_ID,
} from "../helpers/webflow-fixture";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const POST = "harbour";

const photo = { fileId: "photo", url: "https://example.com/harbour.png", alt: "The harbour" };

/** A post in English, and in the other languages given. */
const post = (
  fieldData: FieldData,
  translations: Record<string, FieldData> = {},
  id = POST,
): SeedItem => ({ id, fieldData: { "en-US": { slug: id, ...fieldData }, ...translations } });

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([key, text]) => [key, { text, status: "approved" as const }]),
  );

/** A project with an automation that imports the posts of a new site. */
async function provisionWebflow(
  page: Page,
  items: SeedItem[],
  options: {
    targetLocales?: string[];
    siteLocales?: Parameters<typeof createSite>[1];
    settings?: Parameters<typeof seedWebflowAutomation>[3];
  } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Webflow E2E", options);
  const site = await createSite(items, options.siteLocales);
  const connectionId = await connectSite(owner, site);
  const automationId = await seedWebflowAutomation(project, site, connectionId, options.settings);
  const run = (push?: { sourcePaths: string[] }) =>
    runWebflowAutomation(page, project, automationId, push);
  return { owner, project, site, connectionId, automationId, run };
}

describe("Webflow", () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.connect
  it(
    "connects a site, and saves nothing when Webflow refuses the token",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Webflow E2E");
      const site = await createSite([post({ name: "Harbour" })]);
      const wrongToken = `ws-${randomUUID()}`;

      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const row = page
        .getByTestId("integration-row")
        .filter({ has: page.getByText("Webflow", { exact: true }) });
      await row.getByRole("button", { name: uiText(rowMessages.connect) }).click();
      const token = row.getByLabel(uiText(panelMessages.siteTokenLabel));
      const test = row.getByRole("button", { name: uiText(panelMessages.testDiscover) });
      const save = row.getByRole("button", { name: uiText(panelMessages.saveConnection) });

      await token.fill(wrongToken);
      await test.click();
      await row.getByText(uiText(panelMessages.tokenRejected)).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await save.count()).toBe(0);
      const refused = await requestAs({ identity: owner }, "POST", "/webflow-connections", {
        ...connectionPayload(site),
        siteToken: wrongToken,
      });
      expect(refused.status, JSON.stringify(refused.body)).toBe(400);
      expect(await readConnections(project.organizationId)).toEqual([]);

      // Every collection is ticked at first. Authors stay out.
      await token.fill(site.token);
      await test.click();
      await row.getByRole("checkbox", { name: "Authors" }).click({ timeout: UI_TIMEOUT_MS });
      await save.click();
      await vi.waitFor(async () => {
        expect(await readConnections(project.organizationId)).toMatchObject([
          {
            siteId: site.siteId,
            collectionIds: [collectionId(site, POSTS)],
            validationStatus: "valid",
          },
        ]);
      }, SAVED);

      // A wrong token cannot take the place of one that works.
      const [connection] = await readConnections(project.organizationId);
      const replaced = await requestAs(
        { identity: owner },
        "PATCH",
        `/webflow-connections/${connection!.id}`,
        {
          siteToken: wrongToken,
        },
      );
      expect(replaced.status, JSON.stringify(replaced.body)).toBe(400);
      expect(await readConnections(project.organizationId)).toEqual([connection]);
      const discovered = await requestAs(
        { identity: owner },
        "POST",
        "/webflow-connections/discover",
        {
          connectionId: connection!.id,
        },
      );
      expect(discovered.body).toMatchObject({
        webflowDiscovery: { site: { id: site.siteId } },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.publish
  it(
    "imports a post, and pushes it back from the editor once it is approved",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Webflow E2E");
      const english = {
        name: "Harbour opens",
        slug: "harbour-opens",
        body: '<h2>Tides</h2><p>Read the <a href="https://example.com/guide">guide</a>.</p>',
        topic: TOPIC_ID,
        photo,
      };
      const site = await createSite([post(english)]);
      const connectionId = await connectSite(owner, site);
      const sourcePath = itemPath(site, "harbour-opens");

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/new"),
        "page-automation-new",
      );
      await waitForSettledPage(page);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate posts");
      await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Import the posts.");
      await chooseFormMenuItem(
        page,
        uiText(formMessages.addTool),
        uiText(formMessages.syncWebflowTitle),
      );
      // The form ticks every collection of the site.
      await page
        .getByRole("checkbox", { name: "Blog posts", checked: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("checkbox", { name: "Authors", checked: true }).click();
      await formButton(page, uiText(newPageMessages.createAutomation)).click();
      await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const automationId = new URL(page.url()).pathname.split("/").at(-1)!;
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: {
          webflow: {
            connectionId,
            siteId: site.siteId,
            collectionIds: [collectionId(site, POSTS)],
            sourceLocale: "en-US",
            existingTranslationPolicy: "seed_empty",
            publishOnPush: false,
          },
        },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importWebflowItems: { imported: 1, failed: 0 } },
      });
      expect(await readItem(site, POST)).toEqual({ "en-US": expect.anything() });

      // Nothing goes out before every text is approved.
      await openContentEditor(page, project, sourcePath);
      const french: [string, string][] = [
        [english.name, "Le port ouvre"],
        ["Tides", english.body.replace("Tides", "Marées").replace("Read the", "Lisez le")],
        [english.slug, "Le port ouvre : été"],
      ];
      for (const [source, translation] of french) {
        await saveDraft(page, editorRow(page, source).first(), translation);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(3);
      }, SAVED);
      const early = await runWebflowAutomation(page, project, automationId, {
        sourcePaths: [sourcePath],
      });
      expect(early.output).toMatchObject({
        pushWebflowTranslations: {
          pushedLocales: 0,
          outcomes: [{ locale: "fr-FR", status: "skipped", reason: "incomplete_translations" }],
        },
      });
      expect(await readItem(site, POST)).toEqual({ "en-US": expect.anything() });

      await openContentEditor(page, project, sourcePath);
      await approveAllTranslations(page, project.projectId, 3);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      const dialog = page.getByRole("dialog", { name: uiText(pushMessages.selectDocumentsTitle) });
      await dialog
        .getByRole("button", { name: uiText(pushMessages.pushSelectedDocuments, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({ status: "succeeded" });

      const item = await readItem(site, POST);
      expect(item["fr-FR"]).toMatchObject({
        fieldData: {
          name: "Le port ouvre",
          slug: "le-port-ouvre-ete",
          body: '<h2>Marées</h2><p>Lisez le <a href="https://example.com/guide">guide</a>.</p>',
        },
        lastPublished: null,
      });
      expect(item["en-US"]!.fieldData).toEqual(english);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.existing
  it(
    "takes over translations that Webflow has, as the automation says",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const site = await createSite([
        post({ name: "Harbour" }, { "fr-FR": { name: "Le port", slug: "port" } }),
      ]);
      const connectionId = await connectSite(owner, site);
      const sourcePath = itemPath(site, POST);
      const start = async (existingTranslationPolicy: string) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy);
        const automationId = await seedWebflowAutomation(project, site, connectionId, {
          existingTranslationPolicy: existingTranslationPolicy as "seed_empty",
        });
        const run = () => runWebflowAutomation(page, project, automationId);
        await run();
        return { project, run };
      };
      const names = async (projects: Awaited<ReturnType<typeof start>>[]) =>
        Promise.all(
          projects.map(
            async ({ project }) => (await readTranslations(project.projectId)).name?.text,
          ),
        );

      const empty = await start("seed_empty");
      const refresh = await start("refresh_imported");
      const edited = await start("refresh_imported");
      const overwrite = await start("overwrite_all");
      const all = [empty, refresh, edited, overwrite];
      expect(await names(all)).toEqual(["Le port", "Le port", "Le port", "Le port"]);
      expect((await readTranslations(empty.project.projectId)).name!.status).toBe("approved");

      // Somebody works on two of them here, then an editor changes the French text in Webflow.
      for (const { project } of [edited, overwrite]) {
        await openContentEditor(page, project, sourcePath);
        await saveDraft(page, editorRow(page, "Harbour").first(), "Le havre");
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId)).name!.text).toBe("Le havre");
        }, SAVED);
      }
      // The same text again is not a change.
      await overwrite.run();
      expect(await names([overwrite])).toEqual(["Le havre"]);

      await editItem(site, POST, "fr-FR", { name: "Le vieux port" });
      for (const { run } of all) {
        await run();
      }
      expect(await names(all)).toEqual(["Le port", "Le vieux port", "Le havre", "Le vieux port"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.again
  it(
    "imports only what changed, and keeps the translations of the rest",
    async () => {
      const page = getE2ePage();
      const { project, site, run } = await provisionWebflow(page, [
        post({ name: "Harbour", summary: "Open daily" }),
        post({ name: "Pier" }, {}, "pier"),
      ]);
      const sourcePath = itemPath(site, POST);
      expect((await run()).output).toMatchObject({ importWebflowItems: { imported: 2 } });
      expect((await run()).output).toMatchObject({ importWebflowItems: { imported: 0 } });

      // The post moves to another address in English. It stays the same file.
      await openContentEditor(page, project, sourcePath);
      for (const [source, translation] of [
        ["Harbour", "Le port"],
        ["Open daily", "Ouvert tous les jours"],
      ] as const) {
        await saveDraft(page, editorRow(page, source).first(), translation);
      }
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toMatchObject({
          name: { text: "Le port" },
          summary: { text: "Ouvert tous les jours" },
        });
      }, SAVED);
      await editItem(site, POST, "en-US", { summary: "Open on weekends", slug: "old-harbour" });
      expect((await run()).output).toMatchObject({
        importWebflowItems: { imported: 1, failed: 0 },
      });

      await openContentEditor(page, project, sourcePath);
      await editorRow(page, "Open on weekends").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await readTranslations(project.projectId)).name!.text).toBe("Le port");

      // Translations of text that Webflow has changed since are not pushed.
      await editItem(site, POST, "en-US", { summary: "Closed" });
      const pushed = await run({ sourcePaths: [sourcePath] });
      expect(pushed.output).toMatchObject({
        pushWebflowTranslations: { outcomes: [{ status: "skipped", reason: "source_changed" }] },
      });
      expect(await readItem(site, POST)).not.toHaveProperty("fr-FR");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.languages
  it(
    "names the languages that the site lacks or has turned off, and fills the others",
    async () => {
      const page = getE2ePage();
      const { project, site, run } = await provisionWebflow(page, [post({ name: "Harbour" })], {
        targetLocales: ["fr-FR", "ja-JP", "de-DE", "es-ES"],
        siteLocales: [
          { tag: "en-US" },
          { tag: "fr" },
          { tag: "ja-JP" },
          { tag: "de-DE", enabled: false },
        ],
        settings: { publishOnPush: true },
      });
      const missing = [
        { locale: "de-DE", reason: "target_locale_disabled" },
        { locale: "es-ES", reason: "target_locale_unmapped" },
      ];
      expect((await run()).output).toMatchObject({
        importWebflowItems: { skippedTargets: missing },
      });
      await seedTranslations(project, "fr-FR", approved({ name: "Le port", slug: "port" }));
      await seedTranslations(project, "ja-JP", approved({ name: "港", slug: "港" }));

      const pushed = await run({ sourcePaths: [itemPath(site, POST)] });
      const { outcomes } = (pushed.output as { pushWebflowTranslations: { outcomes: unknown[] } })
        .pushWebflowTranslations;
      expect(outcomes).toEqual([
        { itemId: POST, locale: "fr-FR", status: "translated" },
        { itemId: POST, locale: "ja-JP", status: "translated" },
        ...missing.map((skipped) => ({ itemId: POST, status: "skipped", ...skipped })),
      ]);
      const item = await readItem(site, POST);
      // A slug takes Latin letters only, so the Japanese post keeps the English one.
      expect(item).toMatchObject({
        fr: { fieldData: { name: "Le port", slug: "port" }, isDraft: false },
        "ja-JP": { fieldData: { name: "港", slug: POST }, isDraft: false },
      });
      // The automation publishes what it pushes, and only that.
      expect(item.fr!.lastPublished).not.toBeNull();
      expect(item["en-US"]!.lastPublished).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.trouble
  it(
    "waits while Webflow is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { project, site, run } = await provisionWebflow(page, [post({ name: "Harbour" })], {
        targetLocales: ["fr-FR", "de-DE"],
        siteLocales: [{ tag: "en-US" }, { tag: "fr-FR" }, { tag: "de-DE" }],
      });
      const push = { sourcePaths: [itemPath(site, POST)] };
      await setWebflowMode(site, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importWebflowItems: { imported: 1, failed: 0 },
      });
      await seedTranslations(project, "fr-FR", approved({ name: "Le port", slug: "port" }));
      await seedTranslations(project, "de-DE", approved({ name: "Der Hafen", slug: "hafen" }));

      await setWebflowMode(site, "failing", { after: 1 });
      expect((await run(push)).output).toMatchObject({
        pushWebflowTranslations: { pushedLocales: 1, failedLocales: 1 },
      });
      expect(await readItem(site, POST)).not.toHaveProperty("de-DE");
      const { "fr-FR": first } = await readItem(site, POST);

      expect((await run(push)).output).toMatchObject({
        pushWebflowTranslations: {
          outcomes: [
            { locale: "fr-FR", status: "skipped", reason: "unchanged" },
            { locale: "de-DE", status: "translated" },
          ],
        },
      });
      expect(await readItem(site, POST)).toMatchObject({
        "fr-FR": first,
        "de-DE": { fieldData: { name: "Der Hafen" } },
      });

      await setWebflowMode(site, "expired");
      const expired = await run(push);
      expect(expired).toMatchObject({ status: "failed" });
      expect(JSON.stringify(expired.error)).toContain("Request not authorized");

      await setWebflowMode(site, "normal");
      await deleteItem(site, POST);
      expect(await run(push)).toMatchObject({
        status: "failed",
        output: {
          pushWebflowTranslations: {
            outcomes: [
              { locale: "fr-FR", status: "failed", reason: "item_deleted" },
              { locale: "de-DE", status: "failed", reason: "item_deleted" },
            ],
          },
        },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.webflow > connect.cms.webflow.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, site, connectionId, automationId, run } = await provisionWebflow(
        page,
        [post({ name: "Harbour" }, { "fr-FR": { name: "Le port", slug: "port" } })],
      );
      await run();
      const before = await readTranslations(project.projectId);
      expect(before.name).toEqual({ text: "Le port", status: "approved" });

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const path = `/webflow-connections/${connectionId}`;
      const refused = await Promise.all([
        requestAs(translator, "POST", "/webflow-connections", connectionPayload(site)),
        requestAs(translator, "PATCH", path, { enabled: false }),
        requestAs(translator, "DELETE", path),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403, 403]);
      await switchTo(page, translator);
      await openContentEditor(page, project, itemPath(site, POST));
      await editorRow(page, "Harbour").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const row = page
        .getByTestId("integration-row")
        .filter({ has: page.getByText("Webflow", { exact: true }) });
      await row.getByRole("button", { name: uiText(rowMessages.manage) }).click();
      await row.getByRole("button", { name: uiText(panelMessages.disconnect) }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(disconnectMessages.confirm, { service: "Webflow" }) })
        .click();
      await vi.waitFor(async () => {
        expect(await readConnections(project.organizationId)).toEqual([]);
      }, SAVED);
      expect(await readTranslations(project.projectId)).toEqual(before);
      expect((await readItem(site, POST))["fr-FR"]!.fieldData).toMatchObject({ name: "Le port" });
    },
    TEST_TIMEOUT_MS,
  );
});
