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
 * Zendesk: connect a help center, import its articles, sections and categories as files, and push approved
 * translations back. Zendesk is docker/zendesk-mock-e2e, at addresses that Zendesk's own accounts have.
 */

import { toolValuesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-tool-values.messages";
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { connectionDisconnectDialogMessages as disconnectMessages } from "@/packages/integrations/browsing-integrations/disconnect-dialog.messages";
import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { integrationRowMessages as rowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { zendeskConnectionPanelMessages as panelMessages } from "@/packages/integrations/connecting-content-systems/zendesk-connection-panel.messages";
import { zendeskPushUiMessages as pushMessages } from "@/lib/zendesk/zendesk-push-ui.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  addTool,
  changeToolSettings,
  tickToolContent,
  chooseFormMenuItem,
  formButton,
  readAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  SAVED,
  saveDraft,
} from "../helpers/content-editor-fixture";
import { showView } from "../helpers/document-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { openIntegrations, serviceRow } from "../helpers/pipes-fixture";
import { optionalName, uiText } from "../helpers/ui-text";
import {
  ACCOUNT,
  approveFileTranslations,
  changeZendeskSettings,
  connectHelpCenter,
  connectionPayload,
  connectionsUrl,
  createHelpCenter,
  deleteZendeskItem,
  editZendeskItem,
  ORDERS,
  readConnections,
  readFileStrings,
  readFileTranslations,
  readZendeskItem,
  readZendeskWrites,
  REFUNDS,
  runZendeskAutomation,
  seedZendeskAutomation,
  setZendeskMode,
  ZENDESK_ACCOUNT,
  ZENDESK_BRAND,
  ZENDESK_VACANT,
  type ZendeskSeedItem,
  zendeskText as text,
} from "../helpers/zendesk-fixture";
import { failureNotice } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

/** An article in Refunds, which is inside Orders. */
const RETURNS = "101";
const RETURNS_PATH = `zendesk/${ZENDESK_ACCOUNT}/articles/${RETURNS}-returns.html`;
const REFUNDS_PATH = `zendesk/${ZENDESK_ACCOUNT}/sections/${REFUNDS}-refunds.json`;

const returns = (
  texts: ZendeskSeedItem["texts"] = {},
  source: ReturnType<typeof text> = text("Returns", "<p>Send it back.</p>"),
): ZendeskSeedItem => ({
  id: RETURNS,
  parentId: REFUNDS,
  sourceLocale: "en-us",
  texts: { "en-us": source, ...texts },
});

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, translation]) => [
      source,
      { text: translation, status: "approved" },
    ]),
  );

/** A project with an automation that imports a new help center. */
async function provisionZendesk(
  page: Page,
  articles: ZendeskSeedItem[],
  {
    settings,
    locales,
    subdomain,
    targetLocales,
  }: {
    settings?: Parameters<typeof seedZendeskAutomation>[2];
    locales?: string[];
    subdomain?: string;
    targetLocales?: string[];
  } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Zendesk E2E", { targetLocales });
  const helpCenter = await createHelpCenter(articles, { locales, subdomain });
  const connectionId = await connectHelpCenter(page, project.organizationSlug, helpCenter);
  const automation = await seedZendeskAutomation(project, connectionId, settings);
  const run = async (push?: { sourcePaths: string[] }) =>
    runZendeskAutomation(page, project, automation.id, push);
  return { owner, project, helpCenter, connectionId, automation, run };
}

/** Opens an imported file in the editor, as a list of strings. */
async function openArticle(page: Page, project: NativeProjectFixture, sourcePath: string) {
  await openContentEditor(page, project, sourcePath);
  await showView(page, "grid");
}

/** Opens Zendesk's settings on the Integrations page. `label` is the button that opens it. */
async function openZendeskSettings(page: Page, owner: EmulatorIdentity, label: string) {
  await openIntegrations(page, owner);
  await waitForSettledPage(page);
  const { row, settings } = serviceRow(page, "Zendesk");
  await row.getByRole("button", { name: label, exact: true }).click();
  return settings;
}

describe("Zendesk", () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.connect
  it(
    "connects a help center, and saves nothing when Zendesk refuses the client or has no such account",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Zendesk E2E");
      const helpCenter = await createHelpCenter([returns()], { subdomain: ZENDESK_BRAND });

      const settings = await openZendeskSettings(page, owner, uiText(rowMessages.connect));
      const field = (label: { defaultMessage: string }) =>
        settings.getByLabel(uiText(label), { exact: true });
      const save = settings.getByRole("button", { name: uiText(panelMessages.save) });
      const refusal = (message: { defaultMessage: string }) => failureNotice(page, uiText(message));

      await field(panelMessages.subdomainLabel).fill(ZENDESK_VACANT);
      await field(panelMessages.clientIdLabel).fill(helpCenter.clientId);
      await field(panelMessages.clientSecretLabel).fill("wrong");
      await save.click();
      await refusal(panelMessages.accountNotFound).waitFor({ timeout: UI_TIMEOUT_MS });
      await field(panelMessages.subdomainLabel).fill(`https://${ZENDESK_ACCOUNT}.zendesk.com/hc`);
      await save.click();
      await refusal(panelMessages.invalidCredentials).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await readConnections(project.organizationId)).toEqual([]);

      await field(panelMessages.clientSecretLabel).fill(helpCenter.clientSecret);
      await settings
        .getByLabel(optionalName(panelMessages.brandLabel), { exact: true })
        .fill(ZENDESK_BRAND);
      await save.click();
      await vi.waitFor(async () => {
        expect(await readConnections(project.organizationId)).toMatchObject([
          { subdomain: ZENDESK_ACCOUNT, helpCenterSubdomain: ZENDESK_BRAND },
        ]);
      }, SAVED);
      const [connection] = await readConnections(project.organizationId);
      expect(JSON.stringify(connection)).not.toContain(helpCenter.clientSecret);

      // The same help center once more, an address that is not Zendesk's, and a wrong new secret.
      const url = connectionsUrl(project.organizationSlug);
      const payload = connectionPayload(helpCenter);
      const again = await page.request.post(url, { data: payload });
      expect(again.status()).toBe(409);
      const elsewhere = await page.request.post(url, {
        data: { ...payload, helpCenterSubdomain: "help.example.com" },
      });
      expect(elsewhere.status()).toBe(400);
      const replaced = await page.request.patch(
        connectionsUrl(project.organizationSlug, `/${connection!.id}`),
        { data: { credentials: { clientId: helpCenter.clientId, clientSecret: randomUUID() } } },
      );
      expect(replaced.status()).toBe(400);
      expect(await readConnections(project.organizationId)).toEqual([connection]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.publish
  it(
    "imports a section, and pushes an article back as a draft from the editor once it is approved",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Zendesk E2E");
      const body = `<p>Send it <a href="https://example.com/back">back</a>.</p>\n<h2 id="cost">Cost</h2><p>Free<br/>for you.</p>`;
      const helpCenter = await createHelpCenter([
        returns({}, text("Returns & refunds", body)),
        { ...returns({}, text("Password")), id: "102", parentId: ACCOUNT },
      ]);
      const connectionId = await connectHelpCenter(page, project.organizationSlug, helpCenter);
      const sourcePath = RETURNS_PATH.replace("returns.html", "returns-refunds.html");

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
        .fill("Import the articles.");
      await addTool(page, uiText(formMessages.syncZendeskTitle));
      await changeToolSettings(page, uiText(formMessages.syncZendeskTitle), async () => {
        await tickToolContent(page, uiText(toolValuesMessages.sections), "Orders");
      });
      await formButton(page, uiText(newPageMessages.createAutomation)).click();
      await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const automationId = new URL(page.url()).pathname.split("/").at(-1)!;
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: {
          zendesk: {
            connectionId,
            sectionIds: [ORDERS],
            existingTranslationPolicy: "seed_empty",
            publishTranslations: false,
          },
        },
      });

      // The article is in a section inside the chosen one. Its category and sections come along.
      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importZendeskArticles: { imported: 4, failed: 0 } },
      });

      // Nothing goes out before every text is approved.
      await openArticle(page, project, sourcePath);
      await saveDraft(page, editorRow(page, "Cost").first(), "Prix");
      await vi.waitFor(async () => {
        expect(await readFileTranslations(project.projectId, sourcePath)).toMatchObject({
          Cost: { text: "Prix" },
        });
      }, SAVED);
      const early = await runZendeskAutomation(page, project, automationId, {
        sourcePaths: [sourcePath],
      });
      expect(early.output).toMatchObject({
        pushZendeskTranslations: {
          pushedLocales: 0,
          outcomes: [{ locale: "fr-FR", status: "skipped", reason: "incomplete_translations" }],
        },
      });

      // The other strings hold the link and the line break as placeholders.
      const french = [
        ["Returns", "Retours"],
        ["Send it", "Renvoyez-le"],
        ["Free", "Gratuit"],
      ] as const;
      const sources = [...(await readFileStrings(project.projectId, sourcePath)).keys()];
      await approveFileTranslations(
        project,
        sourcePath,
        "fr-FR",
        Object.fromEntries(
          sources.flatMap((source) => {
            const words = french.find(([english]) => source.startsWith(english));
            return words ? [[source, source.replace(words[0], words[1])]] : [];
          }),
        ),
      );
      await openArticle(page, project, sourcePath);
      await approveTranslation(editorRow(page, "Cost").first());
      await vi.waitFor(async () => {
        const saved = Object.values(await readFileTranslations(project.projectId, sourcePath));
        expect(saved.map(({ status }) => status)).toEqual(sources.map(() => "approved"));
      }, SAVED);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      const dialog = page.getByRole("dialog", { name: uiText(pushMessages.selectDocumentsTitle) });
      await dialog
        .getByRole("button", { name: uiText(pushMessages.pushSelectedDocuments, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({ status: "succeeded" });

      const { fr, ...others } = await readZendeskItem(helpCenter, RETURNS);
      expect(Object.keys(others)).toEqual(["en-us"]);
      expect(fr).toEqual(
        text(
          "Retours & refunds",
          `<p>Renvoyez-le <a href="https://example.com/back">back</a>.</p>\n<h2 id="cost">Prix</h2><p>Gratuit<br>for you.</p>`,
          { draft: true },
        ),
      );

      // Zendesk has cleaned up the HTML. That does not make it another text.
      const again = await runZendeskAutomation(page, project, automationId, {
        sourcePaths: [sourcePath],
      });
      expect(again.output).toMatchObject({
        pushZendeskTranslations: { outcomes: [{ status: "skipped", reason: "unchanged" }] },
      });
      expect(await readZendeskWrites(helpCenter)).toEqual([
        { method: "POST", id: RETURNS, locale: "fr" },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.existing
  it(
    "takes over translations that Zendesk has, as the automation says",
    async () => {
      const page = getE2ePage();
      const french = text("Retours", "<p>Renvoyez-le.</p>");
      const outdated = text("Livraison", "<p>Vieux.</p>", { outdated: true });
      const rewritten = text("Échanges", "<p>Un.</p><p>Deux.</p>");
      const article = (id: string, title: string, fr: ZendeskSeedItem["texts"][string]) => ({
        ...returns({ fr }, text(title, `<p>About ${title}.</p>`)),
        id,
      });
      const { owner, project, helpCenter, connectionId, run } = await provisionZendesk(page, [
        returns({ fr: french }),
        article("102", "Delivery", outdated),
        article("103", "Swaps", rewritten),
      ]);
      const taken = approved({ Returns: "Retours", "Send it back.": "Renvoyez-le." });
      const first = await run();
      expect(first.output, JSON.stringify(first)).toMatchObject({
        importZendeskArticles: { translationsImported: 1, translationsNotMatched: 2, failed: 0 },
      });
      const translations = (target = project) =>
        readFileTranslations(target.projectId, RETURNS_PATH);
      expect(await translations()).toEqual(taken);
      const delivery = `zendesk/${ZENDESK_ACCOUNT}/articles/102-delivery.html`;
      expect(await readFileTranslations(project.projectId, delivery)).toEqual({});

      // Two more projects take what changes in Zendesk. Somebody works on the text in all three.
      const others = [];
      for (const existingTranslationPolicy of ["refresh_imported", "overwrite_all"] as const) {
        const owned = await provisionNativeProjectFixture(owner, existingTranslationPolicy);
        const automation = await seedZendeskAutomation(owned, connectionId, {
          existingTranslationPolicy,
        });
        const start = () => runZendeskAutomation(page, owned, automation.id);
        await start();
        others.push({ project: owned, run: start });
      }
      const [refresh, overwrite] = others;
      await openArticle(page, overwrite!.project, RETURNS_PATH);
      await saveDraft(page, editorRow(page, "Send it back.").first(), "Rendez-le.");
      await vi.waitFor(async () => {
        expect(await translations(overwrite!.project)).toMatchObject({
          "Send it back.": { text: "Rendez-le." },
        });
      }, SAVED);
      // The same text again is not a change.
      await overwrite!.run();
      expect(await translations(overwrite!.project)).toMatchObject({
        "Send it back.": { text: "Rendez-le." },
      });

      await editZendeskItem(helpCenter, RETURNS, { fr: { body: "<p>Postez-le.</p>" } });
      await run();
      await refresh!.run();
      await overwrite!.run();
      expect(await translations()).toEqual(taken);
      const changed = { "Send it back.": { text: "Postez-le." } };
      expect(await translations(refresh!.project)).toMatchObject(changed);
      expect(await translations(overwrite!.project)).toMatchObject(changed);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.again
  it(
    "imports only what changed, and keeps the file and translations of an article with a new title",
    async () => {
      const page = getE2ePage();
      const draft = { ...returns({}, text("Soon", "", { draft: true })), id: "102" };
      const { project, helpCenter, automation, run } = await provisionZendesk(page, [
        returns(),
        draft,
      ]);
      expect((await run()).output).toMatchObject({
        importZendeskArticles: { imported: 5, skipped: 0, skippedDrafts: 1 },
      });
      expect((await run()).output).toMatchObject({
        importZendeskArticles: { imported: 0, skipped: 5 },
      });
      await approveFileTranslations(project, RETURNS_PATH, "fr-FR", {
        Returns: "Retours",
        "Send it back.": "Renvoyez-le.",
      });

      await editZendeskItem(helpCenter, RETURNS, { "en-us": { title: "Send things back" } });
      const push = { sourcePaths: [RETURNS_PATH] };
      expect((await run(push)).output).toMatchObject({
        pushZendeskTranslations: { outcomes: [{ status: "skipped", reason: "source_changed" }] },
      });
      expect((await run()).output).toMatchObject({
        importZendeskArticles: { imported: 1, failed: 0 },
      });
      await openArticle(page, project, RETURNS_PATH);
      await editorRow(page, "Send things back").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await readFileTranslations(project.projectId, RETURNS_PATH)).toMatchObject(
        approved({ "Send it back.": "Renvoyez-le." }),
      );

      // Translations of a draft stay drafts, also when translations are published.
      await changeZendeskSettings(automation, { includeDrafts: true, publishTranslations: true });
      expect((await run()).output).toMatchObject({
        importZendeskArticles: { imported: 1, skippedDrafts: 0 },
      });
      const soon = `zendesk/${ZENDESK_ACCOUNT}/articles/102-soon.html`;
      await approveFileTranslations(project, soon, "fr-FR", { Soon: "Bientôt" });
      await run({ sourcePaths: [soon] });
      expect((await readZendeskItem(helpCenter, "102")).fr).toEqual(
        text("Bientôt", "", { draft: true }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.live
  it(
    "leaves published and changed translations alone until the automation may replace them",
    async () => {
      const page = getE2ePage();
      const live = text("Retours", "<p>Renvoyez-le.</p>");
      const { project, helpCenter, automation, run } = await provisionZendesk(page, [
        returns({ fr: live }),
      ]);
      await run();
      const push = { sourcePaths: [RETURNS_PATH, REFUNDS_PATH] };
      const outcomes = async () =>
        (await run(push)).output as { pushZendeskTranslations: { outcomes: unknown[] } };
      const article = (outcome: object) => ({
        pushZendeskTranslations: {
          outcomes: expect.arrayContaining([
            { itemKind: "article", itemId: RETURNS, locale: "fr-FR", ...outcome },
          ]),
        },
      });
      const better = { Returns: "Retours", "Send it back.": "Renvoyez-nous le colis." };
      await approveFileTranslations(project, RETURNS_PATH, "fr-FR", better);
      await approveFileTranslations(project, REFUNDS_PATH, "fr-FR", { Refunds: "Remboursements" });

      expect(await outcomes()).toMatchObject(
        article({ status: "skipped", reason: "translation_published" }),
      );
      expect((await readZendeskItem(helpCenter, RETURNS)).fr).toEqual(live);
      expect((await readZendeskItem(helpCenter, REFUNDS)).fr).toEqual(
        text("Remboursements", "", { draft: true }),
      );

      // Now it may publish. The article goes live with the new text, and so does the section.
      await changeZendeskSettings(automation, { publishTranslations: true });
      expect(await outcomes()).toMatchObject(article({ status: "translated" }));
      expect((await readZendeskItem(helpCenter, RETURNS)).fr).toEqual(
        text("Retours", "<p>Renvoyez-nous le colis.</p>"),
      );
      expect((await readZendeskItem(helpCenter, REFUNDS)).fr!.draft).toBe(false);

      // An editor corrects it in Zendesk, and the translation changes here too.
      await editZendeskItem(helpCenter, RETURNS, { fr: { title: "Retourner" } });
      await approveFileTranslations(project, RETURNS_PATH, "fr-FR", { Returns: "Les retours" });
      expect(await outcomes()).toMatchObject(
        article({ status: "skipped", reason: "changed_in_zendesk" }),
      );
      expect((await readZendeskItem(helpCenter, RETURNS)).fr!.title).toBe("Retourner");
      await changeZendeskSettings(automation, {
        publishTranslations: true,
        overwriteRemoteChanges: true,
      });
      expect(await outcomes()).toMatchObject(article({ status: "translated" }));
      expect((await readZendeskItem(helpCenter, RETURNS)).fr!.title).toBe("Les retours");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.languages
  it(
    "names the languages that a brand's help center lacks, fills the others, and takes in one added later",
    async () => {
      const page = getE2ePage();
      const german: ZendeskSeedItem = {
        id: "102",
        parentId: ORDERS,
        sourceLocale: "de",
        texts: { de: text("Versand") },
      };
      const { project, helpCenter, automation, run } = await provisionZendesk(
        page,
        [returns({ de: text("Rückgabe", "<p>Schicken Sie es zurück.</p>") }), german],
        {
          subdomain: ZENDESK_BRAND,
          locales: ["en-us", "fr", "pt-br", "de"],
          targetLocales: ["fr-FR", "fr-CA", "pt-PT", "pt-BR", "ja-JP"],
        },
      );
      const skippedTargets = [
        { locale: "fr-CA", reason: "target_locale_shared" },
        { locale: "pt-PT", reason: "target_locale_unmapped" },
        { locale: "ja-JP", reason: "target_locale_unmapped" },
      ];
      expect((await run()).output).toMatchObject({
        importZendeskArticles: { imported: 5, skippedOtherLanguage: 1, skippedTargets },
      });
      const path = RETURNS_PATH.replace(ZENDESK_ACCOUNT, ZENDESK_BRAND);
      for (const [locale, title] of [
        ["fr-FR", "Retours"],
        ["fr-CA", "Retours au Canada"],
        ["pt-BR", "Devoluções"],
      ] as const) {
        await approveFileTranslations(project, path, locale, {
          Returns: title,
          "Send it back.": title,
        });
      }
      const pushed = await run({ sourcePaths: [path] });
      const { outcomes } = (
        pushed.output as { pushZendeskTranslations: { outcomes: { locale: string }[] } }
      ).pushZendeskTranslations;
      expect(outcomes.map(({ locale, ...outcome }) => [locale, outcome])).toMatchObject([
        ["fr-FR", { status: "translated" }],
        ["fr-CA", { status: "skipped", reason: "target_locale_shared" }],
        ["pt-PT", { status: "skipped", reason: "target_locale_unmapped" }],
        ["pt-BR", { status: "translated" }],
        ["ja-JP", { status: "skipped", reason: "target_locale_unmapped" }],
      ]);
      expect(await readZendeskItem(helpCenter, RETURNS)).toMatchObject({
        fr: { title: "Retours" },
        "pt-br": { title: "Devoluções" },
        de: { title: "Rückgabe", draft: false },
      });

      // The automation gets German. The article has not changed, and its German text still comes in.
      await changeZendeskSettings(automation, { targetLocales: ["fr-FR", "de-DE"] });
      await run();
      expect(await readFileTranslations(project.projectId, path, "de-DE")).toEqual(
        approved({ Returns: "Rückgabe", "Send it back.": "Schicken Sie es zurück." }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.trouble
  it(
    "waits while Zendesk is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { project, helpCenter, run } = await provisionZendesk(page, [returns()], {
        targetLocales: ["fr-FR", "de-DE"],
        locales: ["en-us", "fr", "de"],
      });
      const push = { sourcePaths: [RETURNS_PATH] };
      await setZendeskMode(helpCenter, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importZendeskArticles: { imported: 5, failed: 0 },
      });
      for (const [locale, title] of [
        ["fr-FR", "Retours"],
        ["de-DE", "Rückgabe"],
      ] as const) {
        await approveFileTranslations(project, RETURNS_PATH, locale, {
          Returns: title,
          "Send it back.": title,
        });
      }

      await setZendeskMode(helpCenter, "failing", { after: 1 });
      expect((await run(push)).output).toMatchObject({
        pushZendeskTranslations: { pushedLocales: 1, failedLocales: 1 },
      });
      expect(await readZendeskItem(helpCenter, RETURNS)).not.toHaveProperty("de");

      // A token that ends during a run is replaced by a new one.
      await setZendeskMode(helpCenter, "expired");
      expect((await run(push)).output).toMatchObject({
        pushZendeskTranslations: {
          outcomes: [
            { locale: "fr-FR", status: "skipped", reason: "unchanged" },
            { locale: "de-DE", status: "translated" },
          ],
        },
      });
      expect((await readZendeskItem(helpCenter, RETURNS)).de!.title).toBe("Rückgabe");

      await setZendeskMode(helpCenter, "refused");
      const refused = await run(push);
      expect(refused).toMatchObject({ status: "failed" });
      expect(JSON.stringify(refused.error)).toContain("Client authentication failed");

      await setZendeskMode(helpCenter, "normal");
      await deleteZendeskItem(helpCenter, RETURNS);
      expect(await run(push)).toMatchObject({
        status: "failed",
        output: {
          pushZendeskTranslations: {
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

  // @journey connect.cms > connect.cms.zendesk > connect.cms.zendesk.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const french = text("Retours", "<p>Renvoyez-le.</p>");
      const { owner, project, helpCenter, connectionId, automation, run } = await provisionZendesk(
        page,
        [returns({ fr: french })],
      );
      await run();
      const before = await readFileTranslations(project.projectId, RETURNS_PATH);
      expect(before).toEqual(approved({ Returns: "Retours", "Send it back.": "Renvoyez-le." }));

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      await switchTo(page, translator);
      const url = connectionsUrl(project.organizationSlug, `/${connectionId}`);
      const refused = await Promise.all([
        page.request.get(connectionsUrl(project.organizationSlug)),
        page.request.post(connectionsUrl(project.organizationSlug), {
          data: connectionPayload(helpCenter),
        }),
        page.request.patch(url, { data: { displayName: "Mine" } }),
        page.request.delete(url),
      ]);
      expect(refused.map((response) => response.status())).toEqual([403, 403, 403, 403]);
      await openArticle(page, project, RETURNS_PATH);
      await editorRow(page, "Send it back.").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      const settings = await openZendeskSettings(page, owner, uiText(rowMessages.manage));
      await settings
        .getByRole("button", {
          name: uiText(panelMessages.disconnectLabel, { name: "Harbour Help" }),
        })
        .click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(disconnectMessages.confirm, { service: "Zendesk" }) })
        .click();
      await vi.waitFor(async () => {
        expect(await readConnections(project.organizationId)).toEqual([]);
      }, SAVED);
      expect(await readFileTranslations(project.projectId, RETURNS_PATH)).toEqual(before);
      expect((await readZendeskItem(helpCenter, RETURNS)).fr).toEqual(french);

      // A run without its connection says so.
      const orphan = await runZendeskAutomation(page, project, automation.id);
      expect(orphan).toMatchObject({ status: "failed" });
      expect(JSON.stringify(orphan.error)).toContain("zendesk_not_connected");
    },
    TEST_TIMEOUT_MS,
  );
});
